import * as fs from 'fs';
import * as path from 'path';
import { findSevenZip, findTool, run } from './processRunner';
import { SevenZipHandler, listWithSevenZip } from './sevenZipHandler';
import type { ArchiveItem, ExtractOptions, CreateArchiveOptions } from './types';
import { resolveArchiveSourceContext, safePathOperand, escapeGlobPattern } from './archiveSourceContext';
import { formatProcessFailure, SkippedExistingFilesError } from './processError';

function getUnzipPath(): string | null {
  return process.platform === 'win32' ? findTool('unzip') : '/usr/bin/unzip';
}

function getZipPath(): string | null {
  return process.platform === 'win32' ? findTool('zip') : '/usr/bin/zip';
}

function getSevenZipEncryptionPath(): string | null {
  return findSevenZip();
}

function getSevenZipFallbackPath(): string | null {
  return process.platform === 'win32' ? findSevenZip() : null;
}

/**
 * ZIP archive handler — uses zip/unzip CLI tools.
 * Equivalent of Swift ZipHandler.
 */
export const ZipHandler = {

  // ──────────────────────────────────────────────────────────
  //  List contents
  // ──────────────────────────────────────────────────────────

  async listContents(archivePath: string, password?: string): Promise<ArchiveItem[]> {
    // 7-Zip reports exact names; unzip's listing mangles non-ASCII to `?` and
    // collapses runs of spaces, so it is only the fallback.
    if (findSevenZip()) {
      return listWithSevenZip(archivePath, { password, type: 'zip' });
    }

    const unzipPath = getUnzipPath();
    if (!unzipPath) {
      if (getSevenZipFallbackPath()) {
        return SevenZipHandler.listContents(archivePath, password);
      }
      throw new Error('ZIP listing requires unzip or 7-Zip to be installed.');
    }

    // Try zipinfo-style first for error detection
    const detectArgs: string[] = ['-ZTs'];
    if (password) detectArgs.push(`-P${password}`);
    detectArgs.push(safePathOperand(archivePath));

    const detectResult = await run(unzipPath, detectArgs);

    if (detectResult.stderr.includes('incorrect password') || detectResult.stderr.includes('bad password')) {
      throw new Error('Incorrect password');
    }
    if (detectResult.stderr.includes('password') && !detectResult.succeeded) {
      throw new Error('This archive is password protected');
    }

    // Fall back to verbose listing for reliable parsing
    return ZipHandler.listContentsVerbose(archivePath, password);
  },

  async listContentsVerbose(archivePath: string, password?: string): Promise<ArchiveItem[]> {
    const unzipPath = getUnzipPath();
    if (!unzipPath) {
      if (getSevenZipFallbackPath()) {
        return SevenZipHandler.listContents(archivePath, password);
      }
      throw new Error('ZIP listing requires unzip or 7-Zip to be installed.');
    }

    const args: string[] = ['-v'];
    if (password) args.push(`-P${password}`);
    args.push(safePathOperand(archivePath));

    const result = await run(unzipPath, args);

    if (result.stderr.includes('incorrect password') || result.stderr.includes('bad password')) {
      throw new Error('Incorrect password');
    }
    if (result.stderr.includes('password') && !result.succeeded) {
      throw new Error('This archive is password protected');
    }
    if (!result.succeeded && result.exitCode !== 1) {
      throw new Error(`Failed to list archive contents: ${result.stderr}`);
    }

    return parseUnzipVerbose(result.stdout);
  },

  // ──────────────────────────────────────────────────────────
  //  Extract
  // ──────────────────────────────────────────────────────────

  async extract(archivePath: string, options: ExtractOptions): Promise<void> {
    // unzip cannot decrypt AES; 7-Zip handles both AES and ZipCrypto
    if (options.password && getSevenZipEncryptionPath()) {
      return SevenZipHandler.extract(archivePath, options);
    }

    const unzipPath = getUnzipPath();
    if (!unzipPath) {
      if (getSevenZipFallbackPath()) {
        return SevenZipHandler.extract(archivePath, options);
      }
      throw new Error('ZIP extraction requires unzip or 7-Zip to be installed.');
    }

    const args: string[] = [];
    // -n: never overwrite (without it unzip prompts, stdin is closed, and it silently skips)
    args.push(options.overwriteExisting ? '-o' : '-n');
    if (options.password) args.push(`-P${options.password}`);
    args.push(safePathOperand(archivePath));
    const patterns = options.selectedPaths?.length ? expandSelectedZipPaths(options.selectedPaths) : [];
    args.push(...patterns);
    args.push('-d', options.destination);

    const skipped = options.overwriteExisting
      ? []
      : await findExistingZipEntries(unzipPath, archivePath, patterns, options.destination);

    fs.mkdirSync(options.destination, { recursive: true });

    const result = await run(unzipPath, args);
    if (result.stderr.includes('incorrect password')) {
      throw new Error('Incorrect password');
    }
    if (!result.succeeded && result.exitCode !== 1) {
      throw new Error(`Extraction failed: ${result.stderr}`);
    }
    if (skipped.length > 0) {
      throw new SkippedExistingFilesError(skipped);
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
    const zipPath = getZipPath();

    // Encrypted ZIP is always AES-256 via 7-Zip; never fall back to ZipCrypto.
    if (options.password) {
      const sevenZipPath = getSevenZipEncryptionPath();
      if (!sevenZipPath) {
        throw new Error(
          'Password-protected ZIP needs 7-Zip for AES-256 encryption. Install 7-Zip (brew install 7zip) or choose the 7z format.'
        );
      }
      if (options.archiveComment && !zipPath) {
        throw new Error('ZIP archive comments require the zip/unzip tools on this platform.');
      }
      await createWithSevenZip(outputPath, sources, { ...options, archiveComment: undefined }, sevenZipPath);
      if (options.archiveComment && zipPath) {
        const stdinData = Buffer.from(options.archiveComment + '\n', 'utf-8');
        const result = await run(zipPath, ['-z', safePathOperand(outputPath)], { stdinData });
        if (!result.succeeded) {
          throw new Error(formatProcessFailure('Adding archive comment failed', result));
        }
      }
      return;
    }

    if (!zipPath) {
      const sevenZipFallbackPath = getSevenZipFallbackPath();
      if (sevenZipFallbackPath) {
        return createWithSevenZip(outputPath, sources, options, sevenZipFallbackPath);
      }
      throw new Error('ZIP creation requires zip or 7-Zip to be installed.');
    }

    const args: string[] = ['-r'];
    args.push(`-${options.compressionLevel}`);

    if (options.storeSymlinks) {
      args.push('-y');
    }

    // Update mode
    switch (options.updateMode) {
      case 'update':      args.push('-u'); break;
      case 'freshen':     args.push('-f'); break;
      case 'synchronize': args.push('-FS'); break;
      case 'add':
      default:
        break;
    }

    // Archive comment (zip reads from stdin via -z)
    const hasComment = !!options.archiveComment;
    if (hasComment) {
      args.push('-z');
    }

    // zip only accepts `--` after the archive name
    args.push(safePathOperand(outputPath), '--');

    const sourceContext = resolveArchiveSourceContext(sources);
    args.push(...sourceContext.inputs);

    if (hasComment && options.archiveComment) {
      const stdinData = Buffer.from(options.archiveComment + '\n', 'utf-8');
      const result = await run(zipPath, args, { cwd: sourceContext.cwd, stdinData });
      if (!result.succeeded) {
        throw new Error(formatProcessFailure('Archive creation failed', result));
      }
    } else {
      const result = await run(zipPath, args, { cwd: sourceContext.cwd });
      if (!result.succeeded) {
        throw new Error(formatProcessFailure('Archive creation failed', result));
      }
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Test
  // ──────────────────────────────────────────────────────────

  async test(archivePath: string, password?: string): Promise<{ success: boolean; output: string }> {
    if (password && getSevenZipEncryptionPath()) {
      return SevenZipHandler.test(archivePath, password);
    }

    const unzipPath = getUnzipPath();
    if (!unzipPath) {
      if (getSevenZipFallbackPath()) {
        return SevenZipHandler.test(archivePath, password);
      }
      throw new Error('ZIP testing requires unzip or 7-Zip to be installed.');
    }

    const args: string[] = ['-t'];
    if (password) args.push(`-P${password}`);
    args.push(safePathOperand(archivePath));

    const result = await run(unzipPath, args);
    const success = result.succeeded && result.stdout.includes('No errors detected');
    return { success, output: result.stdout + result.stderr };
  },

  // ──────────────────────────────────────────────────────────
  //  Read comment
  // ──────────────────────────────────────────────────────────

  async readComment(archivePath: string): Promise<string | null> {
    const unzipPath = getUnzipPath();
    if (!unzipPath) {
      return null;
    }

    try {
      const result = await run(unzipPath, ['-z', safePathOperand(archivePath)]);
      if (!result.stdout) return null;
      const lines = result.stdout.split('\n').slice(1);
      const comment = lines.join('\n').trim();
      return comment || null;
    } catch {
      return null;
    }
  },
};

/** File entries (matching the unzip patterns) that already exist in the destination. */
async function findExistingZipEntries(
  unzipPath: string,
  archivePath: string,
  patterns: string[],
  destination: string
): Promise<string[]> {
  const result = await run(unzipPath, ['-Z1', safePathOperand(archivePath), ...patterns]);
  if (!result.succeeded) return [];
  return result.stdout
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((name) => name && !name.endsWith('/'))
    .filter((name) => fs.existsSync(path.join(destination, name)));
}

function expandSelectedZipPaths(selectedPaths: string[]): string[] {
  const expanded = new Set<string>();
  for (const selectedPath of selectedPaths) {
    const literal = escapeGlobPattern(selectedPath);
    expanded.add(literal);
    if (selectedPath.endsWith('/')) {
      expanded.add(`${literal}*`);
    }
  }
  return [...expanded];
}

async function createWithSevenZip(
  outputPath: string,
  sources: string[],
  options: CreateArchiveOptions,
  sevenZipPath: string
): Promise<void> {
  if (options.archiveComment) {
    throw new Error('ZIP archive comments require the zip/unzip tools on this platform.');
  }

  let args: string[];
  switch (options.updateMode) {
    case 'update':      args = ['u']; break;
    case 'freshen':     args = ['u', '-uf']; break;
    case 'synchronize': args = ['u', '-us']; break;
    case 'add':
    default:
      args = ['a'];
  }

  args.push('-tzip');
  args.push(`-mx=${options.compressionLevel}`);

  if (options.password) {
    args.push(`-p${options.password}`);
    args.push('-mem=AES256');
  }
  if (options.storeSymlinks) {
    args.push('-snl');
  }

  args.push('--', outputPath);

  const sourceContext = resolveArchiveSourceContext(sources);
  args.push(...sourceContext.inputs);

  const result = await run(sevenZipPath, args, { cwd: sourceContext.cwd });
  if (!result.succeeded) {
    throw new Error(formatProcessFailure('Archive creation failed', result));
  }
}

// ──────────────────────────────────────────────────────────
//  Parsing helpers
// ──────────────────────────────────────────────────────────

function parseUnzipVerbose(output: string): ArchiveItem[] {
  const lines = output.split('\n');
  const items: ArchiveItem[] = [];
  let separatorCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed.startsWith('-------') || trimmed.startsWith('--------')) {
      separatorCount++;
      if (separatorCount >= 2) break;
      continue;
    }
    if (separatorCount !== 1) continue;
    if (!trimmed) continue;

    // Format: Length  Method  Size  Cmpr  Date  Time  CRC-32  Name
    const parts = trimmed.split(/\s+/);
    if (parts.length < 8) continue;

    const size = parseInt(parts[0], 10) || 0;
    const method = parts[1];
    const compressedSize = parseInt(parts[2], 10) || 0;
    const dateStr = parts[4];
    const timeStr = parts[5];
    const crc = parts[6];
    // Name is everything from parts[7] onward (may contain spaces)
    const itemPath = parts.slice(7).join(' ');

    const isDirectory = itemPath.endsWith('/');
    const cleanPath = isDirectory ? itemPath.slice(0, -1) : itemPath;
    const name = cleanPath.split('/').pop() ?? cleanPath;

    items.push({
      path: itemPath,
      name,
      isDirectory,
      size,
      compressedSize,
      modificationDate: parseZipDate(dateStr, timeStr),
      permissions: undefined,
      crc,
      compressionMethod: method,
    });
  }

  return items;
}

function parseZipDate(dateStr: string, timeStr: string): string | undefined {
  // Try MM-dd-yyyy HH:mm or yyyy-MM-dd HH:mm
  const combined = `${dateStr} ${timeStr}`;

  // MM-dd-yyyy HH:mm
  const mmddyyyy = /^(\d{2})-(\d{2})-(\d{4})\s(\d{2}):(\d{2})$/.exec(combined);
  if (mmddyyyy) {
    const [, mm, dd, yyyy, hh, min] = mmddyyyy;
    return new Date(
      parseInt(yyyy), parseInt(mm) - 1, parseInt(dd),
      parseInt(hh), parseInt(min)
    ).toISOString();
  }

  // yyyy-MM-dd HH:mm
  const yyyymmdd = /^(\d{4})-(\d{2})-(\d{2})\s(\d{2}):(\d{2})$/.exec(combined);
  if (yyyymmdd) {
    const [, yyyy, mm, dd, hh, min] = yyyymmdd;
    return new Date(
      parseInt(yyyy), parseInt(mm) - 1, parseInt(dd),
      parseInt(hh), parseInt(min)
    ).toISOString();
  }

  return undefined;
}
