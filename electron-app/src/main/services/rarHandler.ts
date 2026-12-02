import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { run, runToFile, findTool, findSevenZip, parseableEnv } from './processRunner';
import { SevenZipHandler, listWithSevenZip } from './sevenZipHandler';
import { PasswordRequiredError, IncorrectPasswordError } from './processError';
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

    // Next best: `unrar lt`. bsdtar's verbose listing is split on whitespace.
    const unrar = findTool('unrar');
    if (unrar) {
      return listRarWithUnrar(archivePath, unrar, password);
    }

    const tool = getExtractionTool();
    if (!tool) throw new Error('unrar not found. Install it via Homebrew: brew install unrar');
    return listWithBsdtar(archivePath, tool.path);
  },

  // ──────────────────────────────────────────────────────────
  //  Extract
  // ──────────────────────────────────────────────────────────

  async extract(archivePath: string, options: ExtractOptions): Promise<void> {
    // 7-Zip honours the password and matches selected names literally (-spd);
    // unrar would treat `*` and `?` in names as wildcards.
    if (findSevenZip()) {
      return SevenZipHandler.extract(archivePath, options);
    }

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
    // Private temp folder: a predictable name in the shared temp dir could be
    // pre-created or symlinked by another user.
    let commentDir: string | undefined;
    if (options.archiveComment) {
      commentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ziporzoom-comment-'));
      const commentFile = path.join(commentDir, 'comment.txt');
      fs.writeFileSync(commentFile, options.archiveComment, { encoding: 'utf-8', flag: 'wx' });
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
      if (commentDir) {
        try { fs.rmSync(commentDir, { recursive: true, force: true }); } catch { /* ignore */ }
      }
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Test
  // ──────────────────────────────────────────────────────────

  async test(archivePath: string, password?: string): Promise<{ success: boolean; output: string }> {
    // Prefer tools that decode every entry and use the password. `bsdtar -t`
    // only walks headers, so truncated or corrupted data would pass.
    if (findSevenZip()) {
      return SevenZipHandler.test(archivePath, password);
    }

    const unrar = findTool('unrar');
    if (unrar) {
      const args = ['t', password ? `-p${password}` : '-p-', '--', archivePath];
      const result = await run(unrar, args, { env: parseableEnv() });
      return { success: result.succeeded, output: result.stdout + result.stderr };
    }

    const tool = getExtractionTool();
    if (!tool) throw new Error('unrar not found. Install it via Homebrew: brew install unrar');
    // bsdtar cannot decrypt; decode everything to /dev/null to check the data.
    const result = await runToFile(tool.path, ['-x', '-O', '-f', archivePath], os.devNull);
    return { success: result.succeeded, output: result.stderr };
  },

  // ──────────────────────────────────────────────────────────
  //  Read comment
  // ──────────────────────────────────────────────────────────

  async readComment(archivePath: string): Promise<string | null> {
    // `rar c` is the *add comment* command; read with 7-Zip's header listing
    // or `rar cw` (write comment to a file) instead.
    try {
      const sevenZip = findSevenZip();
      if (sevenZip) {
        const result = await run(sevenZip, ['l', '-slt', '-p', '--', archivePath], { env: parseableEnv() });
        const header = result.stdout.replace(/\r\n/g, '\n').split(/^-{10}$/m)[0];
        // One-line comments print inline; multi-line ones inside `{` ... `}`.
        const match = /^Comment = (?:\n\{\n([\s\S]*?)\n\}|(.*))$/m.exec(header);
        return (match?.[1] ?? match?.[2] ?? '').trim() || null;
      }

      const rarPath = getRarToolPath();
      if (!rarPath) return null;
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ziporzoom-comment-'));
      try {
        const file = path.join(dir, 'comment.txt');
        const result = await run(rarPath, ['cw', '-idq', '-y', '--', archivePath, file]);
        if (!result.succeeded || !fs.existsSync(file)) return null;
        return fs.readFileSync(file, 'utf-8').trim() || null;
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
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
  args.push(options.password ? `-p${options.password}` : '-p-');
  args.push('--', archivePath);
  // Note: unrar treats `*` and `?` in member names as wildcards and has no
  // literal mode; 7-Zip (preferred above) does not have this problem.
  if (options.selectedPaths?.length) args.push(...options.selectedPaths);
  args.push(options.destination + '/');

  const result = await run(unrarPath, args, { env: parseableEnv() });
  throwIfUnrarPasswordProblem(result.exitCode, options.password);
  if (!result.succeeded) {
    throw new Error(`Extraction failed: ${result.stderr}${result.stdout}`);
  }
}

async function listWithBsdtar(archivePath: string, bsdtarPath: string): Promise<ArchiveItem[]> {
  // Only used when neither 7-Zip nor unrar is installed (bsdtar cannot decrypt).
  const result = await run(bsdtarPath, ['-t', '-v', '-f', archivePath], { env: parseableEnv() });
  if (!result.succeeded) {
    throw new Error(`Failed to list archive contents: ${result.stderr}`);
  }

  return parseBsdtarOutput(result.stdout);
}

/** unrar exit code for a missing or wrong password (RARX_BADPWD). */
const UNRAR_BAD_PASSWORD = 11;

function throwIfUnrarPasswordProblem(exitCode: number, password?: string): void {
  if (exitCode === UNRAR_BAD_PASSWORD) {
    throw password ? new IncorrectPasswordError() : new PasswordRequiredError();
  }
}

export async function listRarWithUnrar(
  archivePath: string,
  unrarPath: string,
  password?: string
): Promise<ArchiveItem[]> {
  // `lt` (technical listing) prints one `Key: value` block per entry, so
  // names keep their spaces; `-p-` stops unrar from prompting.
  const args = ['lt', password ? `-p${password}` : '-p-', '--', archivePath];
  const result = await run(unrarPath, args, { env: parseableEnv() });
  throwIfUnrarPasswordProblem(result.exitCode, password);
  if (!result.succeeded) {
    throw new Error(formatProcessFailure('Failed to list archive contents', result));
  }

  return parseUnrarTechnical(result.stdout);
}

function parseUnrarTechnical(output: string): ArchiveItem[] {
  const items: ArchiveItem[] = [];

  for (const block of output.replace(/\r\n/g, '\n').split('\n\n')) {
    const fields = new Map<string, string>();
    for (const line of block.split('\n')) {
      const match = /^ *([A-Za-z0-9 ]+?): (.*)$/.exec(line);
      if (match && !fields.has(match[1])) fields.set(match[1], match[2]);
    }

    const itemPath = fields.get('Name');
    if (!itemPath) continue;

    const type = fields.get('Type') ?? '';
    const attributes = fields.get('Attributes') ?? '';
    const isDir = type === 'Directory' || attributes.startsWith('d') || /^[^-]*D/.test(attributes);
    const trimmedPath = itemPath.replace(/\/+$/, '');

    let date: string | undefined;
    const mtime = fields.get('mtime');
    if (mtime) {
      // yyyy-MM-dd HH:mm:ss,nanoseconds
      const parsed = Date.parse(mtime.replace(' ', 'T').replace(/,(\d{3})\d*$/, '.$1'));
      if (!isNaN(parsed)) date = new Date(parsed).toISOString();
    }

    items.push({
      path: isDir ? `${trimmedPath}/` : itemPath,
      name: trimmedPath.split('/').pop() || trimmedPath,
      isDirectory: isDir,
      size: parseInt(fields.get('Size') ?? '', 10) || 0,
      compressedSize: parseInt(fields.get('Packed size') ?? '', 10) || 0,
      modificationDate: date,
      permissions: /^[-dl][-rwxsStT]{9}$/.test(attributes) ? attributes.slice(1) : undefined,
      crc: fields.get('CRC32') || undefined,
      compressionMethod: 'RAR',
    });
  }

  return items;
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

