import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { run, findTool, findSevenZip } from './processRunner';
import { listWithSevenZip } from './sevenZipHandler';
import type { ArchiveItem, ExtractOptions, CreateArchiveOptions } from './types';
import { resolveArchiveSourceContext, escapeGlobPattern } from './archiveSourceContext';
import { formatProcessFailure } from './processError';

type RarTool = 'bsdtar' | 'unrar';

interface ToolInfo {
  path: string;
  type: RarTool;
}

function getExtractionTool(): ToolInfo | null {
  if (process.platform === 'darwin') {
    // bsdtar on macOS has libarchive RAR support
    const bsdtar = '/usr/bin/tar';
    try {
      fs.accessSync(bsdtar, fs.constants.X_OK);
      return { path: bsdtar, type: 'bsdtar' };
    } catch { /* not found */ }
  }

  const unrar = findTool('unrar');
  if (unrar) return { path: unrar, type: 'unrar' };

  return null;
}

function getRarToolPath(): string | null {
  return findTool('rar');
}

/**
 * RAR archive handler.
 * Uses bsdtar (macOS) or unrar for extraction/listing, and proprietary `rar` for creation.
 * Equivalent of Swift RarHandler.
 */
export const RarHandler = {

  get isRarCreationAvailable(): boolean {
    return getRarToolPath() !== null;
  },

  // ──────────────────────────────────────────────────────────
  //  List contents
  // ──────────────────────────────────────────────────────────

  async listContents(archivePath: string, password?: string): Promise<ArchiveItem[]> {
    // 7-Zip reads RAR4/RAR5 (including encrypted headers) and reports exact names.
    if (findSevenZip()) {
      return listWithSevenZip(archivePath, { password });
    }

    const tool = getExtractionTool();
    if (!tool) throw new Error('unrar not found. Install it via Homebrew: brew install unrar');

    if (tool.type === 'bsdtar') {
      return listWithBsdtar(archivePath, tool.path, password);
    }
    return listWithUnrar(archivePath, tool.path, password);
  },

  // ──────────────────────────────────────────────────────────
  //  Extract
  // ──────────────────────────────────────────────────────────

  async extract(archivePath: string, options: ExtractOptions): Promise<void> {
    const tool = getExtractionTool();
    if (!tool) throw new Error('unrar not found. Install it via Homebrew: brew install unrar');

    fs.mkdirSync(options.destination, { recursive: true });

    if (tool.type === 'bsdtar') {
      const args = ['-x', '-f', archivePath, '-C', options.destination];
      if (!options.overwriteExisting) args.push('-k');
      if (options.selectedPaths?.length) args.push('--', ...options.selectedPaths.map(escapeGlobPattern));
      const result = await run(tool.path, args);

      if (!result.succeeded) {
        // Fall back to unrar
        const unrar = findTool('unrar');
        if (unrar) {
          await extractWithUnrar(archivePath, options, unrar);
          return;
        }
        throw new Error(`Extraction failed: ${result.stderr}`);
      }
    } else {
      await extractWithUnrar(archivePath, options, tool.path);
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Create
  // ──────────────────────────────────────────────────────────

  async create(
    outputPath: string,
    sources: string[],
    options: CreateArchiveOptions
  ): Promise<void> {
    const rarPath = getRarToolPath();
    if (!rarPath) {
      throw new Error('RAR creation requires the proprietary \'rar\' tool. Install via: brew install rar');
    }

    // Update mode determines the RAR command
    let args: string[];
    switch (options.updateMode) {
      case 'update':      args = ['u']; break;
      case 'freshen':     args = ['f']; break;
      case 'synchronize': args = ['a', '-as']; break;
      case 'add':
      default:
        args = ['a'];
    }

    // Compression level: rar uses -m0 (store) through -m5 (best)
    const rarLevel = Math.min(5, Math.max(0, Math.round(options.compressionLevel * 5 / 9)));
    args.push(`-m${rarLevel}`);

    // Password + encryption
    if (options.password) {
      args.push(`-hp${options.password}`);
    }

    // Recovery records
    if (options.recoveryRecordPercent !== undefined) {
      args.push(`-rr${options.recoveryRecordPercent}p`);
    }

    // Solid archive
    if (options.solidArchive) {
      args.push('-s');
    }

    // Archive comment
    let commentFile: string | undefined;
    if (options.archiveComment) {
      commentFile = path.join(os.tmpdir(), `ziporzoom_comment_${Date.now()}.txt`);
      fs.writeFileSync(commentFile, options.archiveComment, 'utf-8');
      args.push(`-z${commentFile}`);
    }

    // Recurse into directories
    args.push('-r');
    // Overwrite existing
    args.push('-o+');

    args.push('--', outputPath);

    // Add sources relative to parent
    const sourceContext = resolveArchiveSourceContext(sources);
    args.push(...sourceContext.inputs);

    try {
      const result = await run(rarPath, args, { cwd: sourceContext.cwd });
      if (!result.succeeded) {
        throw new Error(formatProcessFailure('Archive creation failed', result));
      }

      // Lock archive if requested (irreversible, applied as second pass)
      if (options.lockArchive) {
        await lockArchiveWithRar(outputPath, rarPath);
      }
    } finally {
      // Clean up temporary comment file
      if (commentFile) {
        try { fs.unlinkSync(commentFile); } catch { /* ignore */ }
      }
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Test
  // ──────────────────────────────────────────────────────────

  async test(archivePath: string, password?: string): Promise<{ success: boolean; output: string }> {
    const tool = getExtractionTool();
    if (!tool) throw new Error('unrar not found. Install it via Homebrew: brew install unrar');

    if (tool.type === 'bsdtar') {
      const result = await run(tool.path, ['-t', '-f', archivePath]);
      return { success: result.succeeded, output: result.stdout + result.stderr };
    }

    const args: string[] = ['t'];
    if (password) args.push(`-p${password}`);
    args.push('--', archivePath);

    const result = await run(tool.path, args);
    return { success: result.succeeded, output: result.stdout + result.stderr };
  },

  // ──────────────────────────────────────────────────────────
  //  Read comment
  // ──────────────────────────────────────────────────────────

  async readComment(archivePath: string): Promise<string | null> {
    const rarPath = getRarToolPath();
    if (!rarPath) return null;
    try {
      const result = await run(rarPath, ['c', '-z-', '--', archivePath]);
      const comment = result.stdout.trim();
      return comment || null;
    } catch {
      return null;
    }
  },

  async lockArchive(archivePath: string): Promise<void> {
    const rarPath = getRarToolPath();
    if (!rarPath) {
      throw new Error('RAR locking requires the proprietary \'rar\' tool. Install via: brew install rar');
    }
    await lockArchiveWithRar(archivePath, rarPath);
  },
};

// ──────────────────────────────────────────────────────────
//  Internal helpers
// ──────────────────────────────────────────────────────────

async function lockArchiveWithRar(archivePath: string, rarPath: string): Promise<void> {
  const result = await run(rarPath, ['k', '--', archivePath]);
  if (!result.succeeded) {
    throw new Error(formatProcessFailure('Failed to lock archive', result));
  }
}

async function extractWithUnrar(
  archivePath: string,
  options: ExtractOptions,
  unrarPath: string
): Promise<void> {
  const args: string[] = ['x'];
  args.push(options.overwriteExisting ? '-o+' : '-o-');
  if (options.password) args.push(`-p${options.password}`);
  args.push('--', archivePath);
  if (options.selectedPaths?.length) args.push(...options.selectedPaths);
  args.push(options.destination + '/');

  const result = await run(unrarPath, args);
  if (result.stderr.includes('incorrect password') || result.stdout.includes('incorrect password')) {
    throw new Error('Incorrect password');
  }
  if (!result.succeeded) {
    throw new Error(`Extraction failed: ${result.stderr}${result.stdout}`);
  }
}

async function listWithBsdtar(
  archivePath: string,
  bsdtarPath: string,
  password?: string
): Promise<ArchiveItem[]> {
  // bsdtar does not support password-protected RARs; fall back to unrar
  if (password) {
    const unrar = findTool('unrar');
    if (unrar) return listWithUnrar(archivePath, unrar, password);
  }

  const result = await run(bsdtarPath, ['-t', '-v', '-f', archivePath]);
  if (!result.succeeded) {
    const unrar = findTool('unrar');
    if (unrar) return listWithUnrar(archivePath, unrar, password);
    throw new Error(`Failed to list archive contents: ${result.stderr}`);
  }

  return parseBsdtarOutput(result.stdout);
}

async function listWithUnrar(
  archivePath: string,
  unrarPath: string,
  password?: string
): Promise<ArchiveItem[]> {
  const args: string[] = ['v'];
  if (password) {
    args.push(`-p${password}`);
  } else {
    args.push('-p-'); // Assume no password (don't prompt)
  }
  args.push('--', archivePath);

  const result = await run(unrarPath, args);
  if (!result.succeeded) {
    if (result.stderr.includes('password') || result.stdout.includes('password')) {
      throw new Error('This archive is password protected');
    }
    throw new Error(`Failed to list archive contents: ${result.stderr}`);
  }

  return parseUnrarVerbose(result.stdout);
}

function parseBsdtarOutput(output: string): ArchiveItem[] {
  const items: ArchiveItem[] = [];

  for (const line of output.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const parts = trimmed.split(/\s+/);
    if (parts.length < 9) continue;

    const permissions = parts[0];
    const isDir = permissions.startsWith('d');
    const size = parseInt(parts[4], 10) || 0;
    const rawPath = parts.slice(8).join(' ');
    const cleanPath = rawPath.startsWith('./') ? rawPath.slice(2) : rawPath;
    if (!cleanPath) continue;

    let name: string;
    if (cleanPath.endsWith('/')) {
      name = cleanPath.slice(0, -1).split('/').pop() ?? cleanPath;
    } else {
      name = cleanPath.split('/').pop() ?? cleanPath;
    }

    items.push({
      path: cleanPath,
      name,
      isDirectory: isDir || cleanPath.endsWith('/'),
      size,
      compressedSize: 0,
      modificationDate: undefined,
      permissions: permissions.slice(1),
      crc: undefined,
      compressionMethod: 'RAR',
    });
  }

  return items;
}

function parseUnrarVerbose(output: string): ArchiveItem[] {
  // unrar v output has pairs of lines between separator lines:
  // Line 1: " filename"
  // Line 2: " size  packed  ratio  date  time  attr  crc  method  ver"
  const lines = output.split('\n');
  const items: ArchiveItem[] = [];
  let separatorCount = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.startsWith('-------')) {
      separatorCount++;
      if (separatorCount >= 2) break;
      i++;
      continue;
    }
    if (separatorCount !== 1) { i++; continue; }

    // File name line
    const itemPath = lines[i].trim();
    if (!itemPath) { i++; continue; }

    // Attributes line
    i++;
    if (i >= lines.length) break;
    const attrLine = lines[i].trim();
    const parts = attrLine.split(/\s+/);

    const size = parts.length > 0 ? (parseInt(parts[0], 10) || 0) : 0;
    const compressedSize = parts.length > 1 ? (parseInt(parts[1], 10) || 0) : 0;
    const crc = parts.length > 6 ? parts[6] : undefined;
    const isDir = itemPath.endsWith('/') || (parts.length > 5 && parts[5].includes('D'));

    let name: string;
    if (itemPath.endsWith('/')) {
      name = itemPath.slice(0, -1).split('/').pop() ?? itemPath;
    } else {
      name = itemPath.split('/').pop() ?? itemPath;
    }

    items.push({
      path: itemPath,
      name,
      isDirectory: isDir,
      size,
      compressedSize,
      modificationDate: undefined,
      permissions: undefined,
      crc,
      compressionMethod: 'RAR',
    });

    i++;
  }

  return items;
}
