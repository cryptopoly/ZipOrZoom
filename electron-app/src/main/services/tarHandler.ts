import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { randomUUID } from 'crypto';
import { execFileSync } from 'child_process';
import { run, runPiped, runToFile, findTool, findSevenZip, parseableEnv } from './processRunner';
import { listWithSevenZip } from './sevenZipHandler';
import { assertWindowsSupports, pipeToFile, sevenZipStreamType, sevenZipToFile, windowsSevenZip } from './windowsArchiveTools';
import { nativeCompressionLevel } from './compressionLevel';
import type { ArchiveItem, ArchiveFormat, ExtractOptions, CreateArchiveOptions } from './types';
import { resolveArchiveSourceContext, escapeGlobPattern } from './archiveSourceContext';
import { formatProcessFailure } from './processError';

const TAR_PATH = process.platform === 'win32' ? 'tar' : '/usr/bin/tar';

let gnuTar: boolean | undefined;

/**
 * True when the system tar is GNU tar (most Linux distributions). macOS and
 * Windows ship bsdtar, whose flags and name matching differ.
 */
function isGnuTar(): boolean {
  if (gnuTar === undefined) {
    try {
      gnuTar = /GNU tar/.test(execFileSync(TAR_PATH, ['--version'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    } catch {
      gnuTar = false;
    }
  }
  return gnuTar;
}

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

/**
 * bsdtar runs --use-compress-program as given, so reading needs an explicit
 * decompress-to-stdout command (plain `zstd` would try to compress). GNU tar
 * adds `-d` itself and rejects a second one from brotli.
 */
function decompressProgram(compressor: string): string {
  const program = /\s/.test(compressor) ? `"${compressor}"` : compressor;
  return isGnuTar() ? program : `${program} -d -c`;
}

/** Entry names exactly as stored, read with GNU tar (`readArgs`: its decompression flags). */
async function gnuStoredNames(archivePath: string, readArgs: string[]): Promise<Set<string>> {
  const result = await run(TAR_PATH, [...readArgs, '-t', '--quoting-style=literal', '-f', archivePath], { env: parseableEnv() });
  return new Set(result.succeeded ? result.stdout.split('\n') : []);
}

/** `name`, or `./name` when only that form is stored. */
function storedSpelling(name: string, stored: Set<string>): string {
  const bare = name.replace(/\/+$/, '');
  if (stored.has(name) || stored.has(bare) || stored.has(`${bare}/`)) return name;
  if (stored.has(`./${bare}`) || stored.has(`./${bare}/`)) return `./${bare}`;
  return name;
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
 * bsdtar still interprets `-C dir` and `@archive` inside the file list even
 * after `--`, so such inputs get a `./` prefix.
 */
function tarInputOperand(input: string): string {
  return /^[-@]/.test(input) ? `./${input}` : input;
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
    assertWindowsSupports(format, 'read');
    // 7-Zip reports exact names; bsdtar's verbose listing escapes non-ASCII,
    // appends ` -> target` to links and is split on whitespace, so it is only
    // the fallback.
    const sevenZip = findSevenZip();
    if (sevenZip) {
      return listTarWithSevenZip(archivePath, format, sevenZip);
    }

    let args: string[];

    if (needsExternalCompressor(format)) {
      const compressor = externalCompressor(format);
      if (!compressor) {
        const name = toolNameForFormat(format) ?? 'compressor';
        throw new Error(`${name} not found. Install it via Homebrew: brew install ${name}`);
      }
      args = ['--use-compress-program', decompressProgram(compressor), '-t', '-v', '-f', archivePath];
    } else {
      args = ['-t', '-v', '-f', archivePath];
      const flag = compressionFlag(format);
      if (flag) args.unshift(flag);
    }

    const result = await run(TAR_PATH, args, { env: parseableEnv() });
    if (!result.succeeded) {
      throw new Error(`Failed to list archive contents: ${result.stderr}`);
    }

    return parseTarVerbose(result.stdout);
  },

  // ──────────────────────────────────────────────────────────
  //  Extract
  // ──────────────────────────────────────────────────────────

  async extract(archivePath: string, format: ArchiveFormat, options: ExtractOptions): Promise<void> {
    assertWindowsSupports(format, 'read');
    fs.mkdirSync(options.destination, { recursive: true });

    const sevenZip = windowsSevenZip();
    if (sevenZip) {
      return extractWithSevenZip(archivePath, format, options, sevenZip);
    }

    let args: string[];

    if (needsExternalCompressor(format)) {
      const compressor = externalCompressor(format);
      if (!compressor) {
        const name = toolNameForFormat(format) ?? 'compressor';
        throw new Error(`${name} not found. Install it via Homebrew: brew install ${name}`);
      }
      args = ['--use-compress-program', decompressProgram(compressor), '-x', '-f', archivePath, '-C', options.destination];
    } else {
      args = ['-x', '-f', archivePath, '-C', options.destination];
      const flag = compressionFlag(format);
      if (flag) args.unshift(flag);
    }

    if (options.preservePermissions) args.push('-p');
    const gnu = isGnuTar();
    // GNU tar's -k fails on existing files; --skip-old-files keeps them quietly like bsdtar's -k.
    if (!options.overwriteExisting) args.push(gnu ? '--skip-old-files' : '-k');
    if (options.selectedPaths?.length) {
      if (gnu) {
        // GNU tar matches names verbatim, but unlike bsdtar it does not ignore
        // a leading `./`, which listings strip. Use the stored spelling.
        const stored = await gnuStoredNames(archivePath, args.slice(0, args.indexOf('-x')));
        args.push('--no-wildcards', '--', ...options.selectedPaths.map((name) => storedSpelling(name, stored)));
      } else {
        // bsdtar always treats names as patterns.
        args.push('--', ...options.selectedPaths.map(escapeGlobPattern));
      }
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
    assertWindowsSupports(format, 'create');
    const sourceContext = resolveArchiveSourceContext(sources);
    const level = options.compressionLevel;

    const sevenZip = windowsSevenZip();
    if (sevenZip) {
      return createWithSevenZip(outputPath, sourceContext.cwd, sourceContext.inputs, format, level, sevenZip);
    }

    // For external compressors or custom compression levels, create a plain tar then compress
    if (needsExternalCompressor(format) || (format !== 'tar' && level !== 6)) {
      const tempTar = path.join(os.tmpdir(), `${randomUUID()}.tar`);
      try {
        const tarArgs = ['-c', '-f', tempTar, '-C', sourceContext.cwd, '--', ...sourceContext.inputs.map(tarInputOperand)];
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
      args.push('-C', sourceContext.cwd, '--', ...sourceContext.inputs.map(tarInputOperand));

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
    assertWindowsSupports(format, 'read');
    const sevenZip = windowsSevenZip();
    if (sevenZip) {
      return testWithSevenZip(archivePath, format, sevenZip);
    }

    let args: string[];

    if (needsExternalCompressor(format)) {
      const compressor = externalCompressor(format);
      if (!compressor) {
        const name = toolNameForFormat(format) ?? 'compressor';
        throw new Error(`${name} not found. Install it via Homebrew: brew install ${name}`);
      }
      args = ['--use-compress-program', decompressProgram(compressor), '-t', '-f', archivePath];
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
//  7-Zip listing
// ──────────────────────────────────────────────────────────

/**
 * macOS bsdtar stores extended attributes as `._name` AppleDouble entries and
 * folds them back into `name` on extraction, so they are not files there.
 */
function hideAppleDoubleEntries(items: ArchiveItem[]): ArchiveItem[] {
  if (process.platform !== 'darwin') return items;
  const names = new Set(items.map((item) => item.path.replace(/\/$/, '')));
  return items.filter((item) => {
    const match = /^(.*?)\._([^/]+)$/.exec(item.path);
    return !match || item.isDirectory || !names.has(`${match[1]}${match[2]}`);
  });
}

async function listTarWithSevenZip(archivePath: string, format: ArchiveFormat, sevenZip: string): Promise<ArchiveItem[]> {
  return hideAppleDoubleEntries(await listTarStreamWithSevenZip(archivePath, format, sevenZip));
}

async function listTarStreamWithSevenZip(archivePath: string, format: ArchiveFormat, sevenZip: string): Promise<ArchiveItem[]> {
  if (format === 'tar') {
    return listWithSevenZip(archivePath, { type: 'tar', stripDotSlash: true });
  }

  // Compressed tar: decompress to a pipe and list the tar stream.
  let producer: { executable: string; args: string[] };
  const sevenZipType = sevenZipStreamType(format);
  if (sevenZipType) {
    producer = { executable: sevenZip, args: ['x', '-so', `-t${sevenZipType}`, '--', archivePath] };
  } else {
    const compressor = externalCompressor(format);
    if (!compressor) {
      const name = toolNameForFormat(format) ?? 'compressor';
      throw new Error(`${name} not found. Install it via Homebrew: brew install ${name}`);
    }
    producer = { executable: compressor, args: ['-d', '-c', '--', archivePath] };
  }
  return listWithSevenZip(archivePath, { type: 'tar', stripDotSlash: true, producer });
}

// ──────────────────────────────────────────────────────────
//  7-Zip create / extract / test (Windows)
// ──────────────────────────────────────────────────────────

/** `7z x -so` of the compression layer, or null for a plain tar. */
function sevenZipDecompressor(archivePath: string, format: ArchiveFormat, sevenZip: string): { executable: string; args: string[] } | null {
  const type = sevenZipStreamType(format);
  return type ? { executable: sevenZip, args: ['x', '-so', `-t${type}`, '--', archivePath] } : null;
}

/**
 * Tar with 7-Zip to stdout, piped through 7-Zip's compressor when needed.
 * -snl keeps symlinks as links (as tar does), -mm=pax writes long and
 * non-ASCII names as UTF-8 PAX records, -spd keeps names literal.
 */
async function createWithSevenZip(
  outputPath: string,
  cwd: string,
  inputs: string[],
  format: ArchiveFormat,
  level: number,
  sevenZip: string
): Promise<void> {
  const tarArgs = ['a', '-ttar', '-snl', '-mm=pax', '-spd', '-an', '-so', '--', ...inputs];
  const type = sevenZipStreamType(format);
  if (!type) {
    await sevenZipToFile(sevenZip, tarArgs, outputPath, 'Archive creation failed', cwd);
    return;
  }
  const compressArgs = ['a', `-t${type}`, `-mx=${nativeCompressionLevel(format, level)}`, '-si', '-so', '-an'];
  await pipeToFile(
    { executable: sevenZip, args: tarArgs, cwd },
    { executable: sevenZip, args: compressArgs },
    outputPath,
    'Archive creation failed'
  );
}

async function extractWithSevenZip(
  archivePath: string,
  format: ArchiveFormat,
  options: ExtractOptions,
  sevenZip: string
): Promise<void> {
  const producer = sevenZipDecompressor(archivePath, format, sevenZip);
  let selected: string[] = [];
  if (options.selectedPaths?.length) {
    // 7-Zip matches names verbatim (-spd), but listings strip a leading `./`.
    const listed = await listWithSevenZip(archivePath, { type: 'tar', producer: producer ?? undefined });
    const stored = new Set(listed.map((item) => item.path));
    selected = options.selectedPaths.map((name) => storedSpelling(name, stored));
  }

  const args = ['x', '-ttar', options.overwriteExisting ? '-aoa' : '-aos', `-o${options.destination}`, '-spd'];
  let result;
  if (producer) {
    const piped = await runPiped(producer, { executable: sevenZip, args: [...args, '-si', '--', ...selected] }, { env: parseableEnv() });
    result = piped.producerExitCode !== 0
      ? { exitCode: piped.producerExitCode, stderr: piped.producerStderr }
      : piped;
  } else {
    result = await run(sevenZip, [...args, '--', archivePath, ...selected], { env: parseableEnv() });
  }
  if (result.exitCode !== 0) {
    throw new Error(formatProcessFailure('Extraction failed', result));
  }
}

async function testWithSevenZip(archivePath: string, format: ArchiveFormat, sevenZip: string): Promise<{ success: boolean; output: string }> {
  const producer = sevenZipDecompressor(archivePath, format, sevenZip);
  if (!producer) {
    const result = await run(sevenZip, ['t', '-ttar', '--', archivePath], { env: parseableEnv() });
    return { success: result.succeeded, output: result.stdout + result.stderr };
  }
  const result = await runPiped(producer, { executable: sevenZip, args: ['t', '-ttar', '-si'] }, { env: parseableEnv() });
  return { success: result.succeeded, output: result.producerStderr + result.stdout + result.stderr };
}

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
  level = nativeCompressionLevel(format, level);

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
    const result = await runToFile(toolPath, [`-${level}`, '-c', tarFile], outputPath, { removeOnFailure: true });
    if (!result.succeeded) {
      throw new Error(formatProcessFailure('Archive creation failed', result));
    }
    return;
  }

  const toolPath = findTool(externalName);
  if (!toolPath) {
    throw new Error(`${externalName} not found. Install it via Homebrew: brew install ${externalName}`);
  }

  const args = format === 'tarBr'
    ? ['-q', String(level), '-c', tarFile]
    : [`-${level}`, '-c', tarFile];

  const result = await runToFile(toolPath, args, outputPath, { removeOnFailure: true });
  if (!result.succeeded) {
    throw new Error(formatProcessFailure('Archive creation failed', result));
  }
}

// ──────────────────────────────────────────────────────────
//  Parsing helpers
// ──────────────────────────────────────────────────────────

function parseTarVerbose(output: string): ArchiveItem[] {
  const items: ArchiveItem[] = [];

  for (const line of output.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const parts = trimmed.split(/\s+/);
    const parsed = parseTarVerboseLine(parts);
    if (!parsed) continue;

    const { permissions, size, rawPath, modificationDate } = parsed;
    const isDir = permissions.startsWith('d');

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
      modificationDate,
      permissions: permissions.slice(1),
      crc: undefined,
      compressionMethod: undefined,
    });
  }

  return items;
}

function parseTarVerboseLine(parts: string[]): {
  permissions: string;
  size: number;
  rawPath: string;
  modificationDate?: string;
} | null {
  if (
    parts.length >= 6 &&
    /^\d{4}-\d{2}-\d{2}$/.test(parts[3]) &&
    /^(\d{2}:\d{2}|\d{4})$/.test(parts[4])
  ) {
    return {
      permissions: parts[0],
      size: parseInt(parts[2], 10) || 0,
      rawPath: parts.slice(5).join(' '),
      modificationDate: parseIsoLikeTarDate(parts[3], parts[4]),
    };
  }

  if (parts.length >= 9) {
    return {
      permissions: parts[0],
      size: parseInt(parts[4], 10) || 0,
      rawPath: parts.slice(8).join(' '),
      modificationDate: parseTarDate(parts[5], parts[6], parts[7]),
    };
  }

  return null;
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

function parseIsoLikeTarDate(datePart: string, timeOrYear: string): string | undefined {
  if (/^\d{2}:\d{2}$/.test(timeOrYear)) {
    const value = new Date(`${datePart}T${timeOrYear}:00`);
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }

  const value = new Date(`${timeOrYear}-${datePart}T00:00:00`);
  return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
}
