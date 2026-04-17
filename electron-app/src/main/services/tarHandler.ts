import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { randomUUID } from 'crypto';
import { run, runRaw, findTool } from './processRunner';
import type { ArchiveItem, ArchiveFormat, ExtractOptions, CreateArchiveOptions } from './types';
import { resolveArchiveSourceContext } from './archiveSourceContext';
import { formatProcessFailure } from './processError';

const TAR_PATH = process.platform === 'win32' ? 'tar' : '/usr/bin/tar';

function compressionFlag(format: ArchiveFormat): string | null {
  switch (format) {
    case 'tarGz': return '-z';
    case 'tarBz2': return '-j';
    case 'tarXz': return '-J';
    case 'tar': return null;
    default: return null;
  }
}

function externalCompressor(format: ArchiveFormat): string | null {
  switch (format) {
    case 'tarZst': return findTool('zstd');
    case 'tarBr': return findTool('brotli');
    case 'tarLz4': return findTool('lz4');
    default: return null;
  }
}

function needsExternalCompressor(format: ArchiveFormat): boolean {
  return format === 'tarZst' || format === 'tarBr' || format === 'tarLz4';
}

function toolNameForFormat(format: ArchiveFormat): string | null {
  switch (format) {
    case 'tarZst': case 'zst': return 'zstd';
    case 'tarBr': case 'br': return 'brotli';
    case 'tarLz4': case 'lz4': return 'lz4';
    default: return null;
  }
}

/**
 * TAR archive handler — supports tar, tar.gz, tar.bz2, tar.xz, tar.zst, tar.br, tar.lz4.
 * Equivalent of Swift TarHandler.
 */
export const TarHandler = {

  // ──────────────────────────────────────────────────────────
  //  List contents
  // ──────────────────────────────────────────────────────────

  async listContents(archivePath: string, format: ArchiveFormat): Promise<ArchiveItem[]> {
    let args: string[];

    if (needsExternalCompressor(format)) {
      const compressor = externalCompressor(format);
      if (!compressor) {
        const name = toolNameForFormat(format) ?? 'compressor';
        throw new Error(`${name} not found. Install it via Homebrew: brew install ${name}`);
      }
      args = ['--use-compress-program', compressor, '-t', '-v', '-f', archivePath];
    } else {
      args = ['-t', '-v', '-f', archivePath];
      const flag = compressionFlag(format);
      if (flag) args.unshift(flag);
    }

    const result = await run(TAR_PATH, args);
    if (!result.succeeded) {
      throw new Error(`Failed to list archive contents: ${result.stderr}`);
    }

    return parseTarVerbose(result.stdout);
  },

  // ──────────────────────────────────────────────────────────
  //  Extract
  // ──────────────────────────────────────────────────────────

  async extract(archivePath: string, format: ArchiveFormat, options: ExtractOptions): Promise<void> {
    fs.mkdirSync(options.destination, { recursive: true });

    let args: string[];

    if (needsExternalCompressor(format)) {
      const compressor = externalCompressor(format);
      if (!compressor) {
        const name = toolNameForFormat(format) ?? 'compressor';
        throw new Error(`${name} not found. Install it via Homebrew: brew install ${name}`);
      }
      args = ['--use-compress-program', compressor, '-x', '-f', archivePath, '-C', options.destination];
    } else {
      args = ['-x', '-f', archivePath, '-C', options.destination];
      const flag = compressionFlag(format);
      if (flag) args.unshift(flag);
    }

    if (options.preservePermissions) args.push('-p');
    if (options.selectedPaths?.length) {
      args.push(...options.selectedPaths);
    }

    const result = await run(TAR_PATH, args);
    if (!result.succeeded) {
      throw new Error(`Extraction failed: ${result.stderr}`);
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Create
  // ──────────────────────────────────────────────────────────

  async create(
    outputPath: string,
    sources: string[],
    format: ArchiveFormat,
    options: CreateArchiveOptions
  ): Promise<void> {
    const sourceContext = resolveArchiveSourceContext(sources);
    const level = options.compressionLevel;

    // For external compressors or custom compression levels, create a plain tar then compress
    if (needsExternalCompressor(format) || (format !== 'tar' && level !== 6)) {
      const tempTar = path.join(os.tmpdir(), `${randomUUID()}.tar`);
      try {
        const tarArgs = ['-c', '-f', tempTar, '-C', sourceContext.cwd, ...sourceContext.inputs];
        const tarResult = await run(TAR_PATH, tarArgs);
        if (!tarResult.succeeded) {
          throw new Error(formatProcessFailure('Archive creation failed', tarResult));
        }
        await compressTarFile(tempTar, outputPath, format, level);
      } finally {
        try { fs.unlinkSync(tempTar); } catch { /* ignore */ }
      }
    } else {
      const args = ['-c', '-f', outputPath];
      const flag = compressionFlag(format);
      if (flag) args.unshift(flag);
      args.push('-C', sourceContext.cwd, ...sourceContext.inputs);

      const result = await run(TAR_PATH, args);
      if (!result.succeeded) {
        throw new Error(formatProcessFailure('Archive creation failed', result));
      }
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Test
  // ──────────────────────────────────────────────────────────

  async test(archivePath: string, format: ArchiveFormat): Promise<{ success: boolean; output: string }> {
    let args: string[];

    if (needsExternalCompressor(format)) {
      const compressor = externalCompressor(format);
      if (!compressor) {
        const name = toolNameForFormat(format) ?? 'compressor';
        throw new Error(`${name} not found. Install it via Homebrew: brew install ${name}`);
      }
      args = ['--use-compress-program', compressor, '-t', '-f', archivePath];
    } else {
      args = ['-t', '-f', archivePath];
      const flag = compressionFlag(format);
      if (flag) args.unshift(flag);
    }

    const result = await run(TAR_PATH, args);
    return { success: result.succeeded, output: result.stdout + result.stderr };
  },
};

// ──────────────────────────────────────────────────────────
//  Compression helper
// ──────────────────────────────────────────────────────────

async function compressTarFile(
  tarFile: string,
  outputPath: string,
  format: ArchiveFormat,
  level: number
): Promise<void> {
  const externalName = toolNameForFormat(format);

  if (!externalName) {
    // Built-in compressors (gz, bz2, xz)
    let builtinName: string;
    switch (format) {
      case 'tarGz': builtinName = 'gzip'; break;
      case 'tarBz2': builtinName = 'bzip2'; break;
      case 'tarXz': builtinName = 'xz'; break;
      default: return;
    }
    const toolPath = findTool(builtinName);
    if (!toolPath) {
      throw new Error(`${builtinName} not found. Install it via Homebrew: brew install ${builtinName}`);
    }
    const result = await runRaw(toolPath, [`-${level}`, '-c', tarFile]);
    if (!result.succeeded) {
      throw new Error(formatProcessFailure('Archive creation failed', result));
    }
    fs.writeFileSync(outputPath, result.stdoutBuffer);
    return;
  }

  const toolPath = findTool(externalName);
  if (!toolPath) {
    throw new Error(`${externalName} not found. Install it via Homebrew: brew install ${externalName}`);
  }

  let args: string[];
  switch (format) {
    case 'tarBr': {
      const brotliLevel = Math.min(11, level);
      args = ['-q', String(brotliLevel), '-c', tarFile];
      break;
    }
    case 'tarLz4': {
      const lz4Level = Math.max(1, Math.min(12, level));
      args = [`-${lz4Level}`, '-c', tarFile];
      break;
    }
    default:
      args = [`-${level}`, '-c', tarFile];
  }

  const result = await runRaw(toolPath, args);
  if (!result.succeeded) {
    throw new Error(formatProcessFailure('Archive creation failed', result));
  }
  fs.writeFileSync(outputPath, result.stdoutBuffer);
}

// ──────────────────────────────────────────────────────────
//  Parsing helpers
// ──────────────────────────────────────────────────────────

function parseTarVerbose(output: string): ArchiveItem[] {
  const items: ArchiveItem[] = [];

  for (const line of output.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Format: permissions owner/group size date time path
    // Example: drwxr-xr-x  0 user   group   0 Jan 15 10:30 folder/
    const parts = trimmed.split(/\s+/);
    if (parts.length < 9) continue;

    const permissions = parts[0];
    const isDir = permissions.startsWith('d');
    const size = parseInt(parts[4], 10) || 0;
    const monthStr = parts[5];
    const dayStr = parts[6];
    const timeOrYear = parts[7];
    // Path is everything from parts[8] onward (may contain spaces)
    const rawPath = parts.slice(8).join(' ');

    const cleanPath = rawPath.startsWith('./') ? rawPath.slice(2) : rawPath;
    if (!cleanPath) continue;

    const isActualDir = isDir || cleanPath.endsWith('/');
    let name: string;
    if (isActualDir) {
      const stripped = cleanPath.endsWith('/') ? cleanPath.slice(0, -1) : cleanPath;
      name = stripped.split('/').pop() ?? cleanPath;
    } else {
      name = cleanPath.split('/').pop() ?? cleanPath;
    }

    items.push({
      path: cleanPath,
      name,
      isDirectory: isActualDir,
      size,
      compressedSize: 0,
      modificationDate: parseTarDate(monthStr, dayStr, timeOrYear),
      permissions: permissions.slice(1),
      crc: undefined,
      compressionMethod: undefined,
    });
  }

  return items;
}

function parseTarDate(month: string, day: string, timeOrYear: string): string | undefined {
  const months: Record<string, number> = {
    Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
    Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
  };

  const monthNum = months[month];
  if (monthNum === undefined) return undefined;

  const dayNum = parseInt(day, 10);

  if (timeOrYear.includes(':')) {
    const [hh, mm] = timeOrYear.split(':').map(Number);
    const currentYear = new Date().getFullYear();
    return new Date(currentYear, monthNum, dayNum, hh, mm).toISOString();
  } else {
    const year = parseInt(timeOrYear, 10);
    return new Date(year, monthNum, dayNum).toISOString();
  }
}
