import { detectFormat } from './types';
import type { ArchiveItem, ArchiveFormat, ExtractOptions, CreateArchiveOptions } from './types';
import { ZipHandler } from './zipHandler';
import { TarHandler } from './tarHandler';
import { SevenZipHandler } from './sevenZipHandler';
import { RarHandler } from './rarHandler';
import { formatProcessFailure } from './processError';
import { assertSafeArchiveItems, normalizeSelectedArchiveEntryPaths } from './archivePathSafety';
import { assertCompressionLevel, nativeCompressionLevel } from './compressionLevel';

/**
 * Central archive dispatcher — detects format and delegates to the correct handler.
 * Equivalent of Swift ArchiveService enum.
 */
export const ArchiveService = {

  // ──────────────────────────────────────────────────────────
  //  List contents
  // ──────────────────────────────────────────────────────────

  async listContents(archivePath: string, password?: string): Promise<ArchiveItem[]> {
    const format = detectFormat(archivePath);
    if (!format) throw new Error('Unsupported archive format');

    let items: ArchiveItem[];

    switch (format) {
      case 'zip':
        items = await ZipHandler.listContents(archivePath, password);
        break;

      case 'tar':
      case 'tarGz':
      case 'tarBz2':
      case 'tarXz':
      case 'tarZst':
      case 'tarBr':
      case 'tarLz4':
        items = await TarHandler.listContents(archivePath, format);
        break;

      case 'rar':
        items = await RarHandler.listContents(archivePath, password);
        break;

      case 'sevenZip':
        items = await SevenZipHandler.listContents(archivePath, password);
        break;

      case 'gz':
      case 'bz2':
      case 'xz':
      case 'zst':
      case 'br':
      case 'lz4':
        items = await standaloneCompressorList(archivePath, format);
        break;

      default:
        throw new Error('Unsupported archive format');
    }

    return assertSafeArchiveItems(items, archivePath);
  },

  // ──────────────────────────────────────────────────────────
  //  Extract
  // ──────────────────────────────────────────────────────────

  async extract(archivePath: string, options: ExtractOptions): Promise<void> {
    const format = detectFormat(archivePath);
    if (!format) throw new Error('Unsupported archive format');
    const selectedPaths = normalizeSelectedArchiveEntryPaths(options.selectedPaths);

    await ArchiveService.listContents(archivePath, options.password);

    const normalizedOptions: ExtractOptions = {
      ...options,
      selectedPaths,
    };

    switch (format) {
      case 'zip':
        return ZipHandler.extract(archivePath, normalizedOptions);

      case 'tar':
      case 'tarGz':
      case 'tarBz2':
      case 'tarXz':
      case 'tarZst':
      case 'tarBr':
      case 'tarLz4':
        return TarHandler.extract(archivePath, format, normalizedOptions);

      case 'rar':
        return RarHandler.extract(archivePath, normalizedOptions);

      case 'sevenZip':
        return SevenZipHandler.extract(archivePath, normalizedOptions);

      case 'gz':
      case 'bz2':
      case 'xz':
      case 'zst':
      case 'br':
      case 'lz4':
        // Standalone compressors: decompress the single file
        return standaloneCompressorExtract(archivePath, format, normalizedOptions);

      default:
        throw new Error('Unsupported archive format');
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
    const format = options.format;
    assertCompressionLevel(options.compressionLevel);

    switch (format) {
      case 'zip':
        return ZipHandler.create(outputPath, sources, options);

      case 'tar':
      case 'tarGz':
      case 'tarBz2':
      case 'tarXz':
      case 'tarZst':
      case 'tarBr':
      case 'tarLz4':
        return TarHandler.create(outputPath, sources, format, options);

      case 'rar':
        if (!RarHandler.isRarCreationAvailable) {
          throw new Error('RAR creation requires the proprietary \'rar\' tool. Install via: brew install rar');
        }
        return RarHandler.create(outputPath, sources, options);

      case 'sevenZip':
        return SevenZipHandler.create(outputPath, sources, options);

      case 'gz':
      case 'bz2':
      case 'xz':
      case 'zst':
      case 'br':
      case 'lz4':
        if (sources.length !== 1) {
          throw new Error(
            `Standalone compression only supports a single file. Use TAR.${format} for multiple files.`
          );
        }
        return standaloneCompressorCreate(sources[0], outputPath, format, options.compressionLevel);

      default:
        throw new Error('Unsupported archive format');
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Test
  // ──────────────────────────────────────────────────────────

  async test(archivePath: string, password?: string): Promise<{ success: boolean; output: string }> {
    const format = detectFormat(archivePath);
    if (!format) throw new Error('Unsupported archive format');

    switch (format) {
      case 'zip':
        return ZipHandler.test(archivePath, password);

      case 'tar':
      case 'tarGz':
      case 'tarBz2':
      case 'tarXz':
      case 'tarZst':
      case 'tarBr':
      case 'tarLz4':
        return TarHandler.test(archivePath, format);

      case 'rar':
        return RarHandler.test(archivePath, password);

      case 'sevenZip':
        return SevenZipHandler.test(archivePath, password);

      case 'gz':
      case 'bz2':
      case 'xz':
      case 'zst':
      case 'br':
      case 'lz4':
        return standaloneCompressorTest(archivePath, format);

      default:
        throw new Error('Unsupported archive format');
    }
  },

  /**
   * Detect format from a file path.
   */
  detectFormat,
};

// ──────────────────────────────────────────────────────────
//  Standalone compressor helpers (gz, bz2, xz, zst, br, lz4)
// ──────────────────────────────────────────────────────────

import * as path from 'path';
import * as fs from 'fs';
import { run, runToFile, findTool, findSevenZip, parseableEnv } from './processRunner';
import { assertWindowsSupports, sevenZipStreamType, sevenZipToFile, windowsSevenZip } from './windowsArchiveTools';

/** 7-Zip for this standalone format on Windows (null elsewhere) and its type name. */
function windowsStandalone(format: ArchiveFormat): { sevenZip: string; type: string } | null {
  const sevenZip = windowsSevenZip();
  const type = sevenZipStreamType(format);
  return sevenZip && type ? { sevenZip, type } : null;
}

function standaloneToolName(format: ArchiveFormat): string {
  switch (format) {
    case 'gz': return 'gzip';
    case 'bz2': return 'bzip2';
    case 'xz': return 'xz';
    case 'zst': return 'zstd';
    case 'br': return 'brotli';
    case 'lz4': return 'lz4';
    default: return format;
  }
}

/**
 * Uncompressed size where the format records it, else 0 (unknown):
 * gzip (ISIZE trailer, modulo 4 GiB) and xz via 7-Zip, zstd via its frame
 * header. bzip2, brotli and lz4 (by default) do not store it.
 */
async function standaloneUncompressedSize(archivePath: string, format: ArchiveFormat): Promise<number> {
  try {
    if (format === 'gz' || format === 'xz') {
      const sevenZip = findSevenZip();
      if (!sevenZip) return 0;
      const type = format === 'gz' ? 'gzip' : 'xz';
      const result = await run(sevenZip, ['l', '-slt', '-ba', `-t${type}`, '--', archivePath], { env: parseableEnv() });
      const match = result.succeeded ? /^Size = (\d+)$/m.exec(result.stdout) : null;
      return match ? Number(match[1]) : 0;
    }
    if (format === 'zst') {
      const zstd = findTool('zstd');
      if (!zstd) return 0;
      const result = await run(zstd, ['-l', '-v', '--', archivePath], { env: parseableEnv() });
      const match = result.succeeded ? /Decompressed Size:.*\((\d+) B\)/.exec(result.stdout + result.stderr) : null;
      return match ? Number(match[1]) : 0;
    }
  } catch {
    // Size is informational only.
  }
  return 0;
}

async function standaloneCompressorList(archivePath: string, format: ArchiveFormat): Promise<ArchiveItem[]> {
  assertWindowsSupports(format, 'read');
  // Standalone compressors contain a single file
  const baseName = path.basename(archivePath);
  const ext = '.' + format;
  const decompressedName = baseName.endsWith(ext)
    ? baseName.slice(0, -ext.length)
    : baseName + '.decompressed';

  let fileSize = 0;
  try {
    const stats = fs.statSync(archivePath);
    fileSize = stats.size;
  } catch { /* ignore */ }

  return [{
    path: decompressedName,
    name: decompressedName,
    isDirectory: false,
    size: await standaloneUncompressedSize(archivePath, format),
    compressedSize: fileSize,
    modificationDate: undefined,
    permissions: undefined,
    crc: undefined,
    compressionMethod: standaloneToolName(format).toUpperCase(),
  }];
}

async function standaloneCompressorExtract(
  archivePath: string,
  format: ArchiveFormat,
  options: ExtractOptions
): Promise<void> {
  assertWindowsSupports(format, 'read');
  const windows = windowsStandalone(format);
  const toolName = standaloneToolName(format);
  const toolPath = windows ? null : findTool(toolName);
  if (!windows && !toolPath) {
    throw new Error(`${toolName} not found. Install it via Homebrew: brew install ${toolName}`);
  }

  fs.mkdirSync(options.destination, { recursive: true });

  const baseName = path.basename(archivePath);
  const ext = '.' + format;
  const outputName = baseName.endsWith(ext)
    ? baseName.slice(0, -ext.length)
    : baseName + '.decompressed';
  const outputPath = path.join(options.destination, outputName);
  if (!options.overwriteExisting && fs.existsSync(outputPath)) {
    throw new Error(`${outputName} already exists in the destination and overwrite is off.`);
  }

  if (windows) {
    const args = ['x', '-so', `-t${windows.type}`, '--', archivePath];
    await sevenZipToFile(windows.sevenZip, args, outputPath, 'Extraction failed');
    return;
  }

  const result = await runToFile(toolPath!, ['-d', '-c', archivePath], outputPath, { removeOnFailure: true });
  if (!result.succeeded) {
    throw new Error(`Extraction failed: ${result.stderr}`);
  }
}

async function standaloneCompressorCreate(
  sourcePath: string,
  outputPath: string,
  format: ArchiveFormat,
  level: number
): Promise<void> {
  assertWindowsSupports(format, 'create');
  const nativeLevel = nativeCompressionLevel(format, level);
  const windows = windowsStandalone(format);
  if (windows) {
    const args = ['a', `-t${windows.type}`, `-mx=${nativeLevel}`, '-spd', '-an', '-so', '--', sourcePath];
    await sevenZipToFile(windows.sevenZip, args, outputPath, 'Archive creation failed');
    return;
  }

  const toolName = standaloneToolName(format);
  const toolPath = findTool(toolName);
  if (!toolPath) {
    throw new Error(`${toolName} not found. Install it via Homebrew: brew install ${toolName}`);
  }

  const args = format === 'br'
    ? ['-q', String(nativeLevel), '-c', sourcePath]
    : [`-${nativeLevel}`, '-c', sourcePath];

  const result = await runToFile(toolPath, args, outputPath, { removeOnFailure: true });
  if (!result.succeeded) {
    throw new Error(formatProcessFailure('Archive creation failed', result));
  }
}

async function standaloneCompressorTest(
  archivePath: string,
  format: ArchiveFormat
): Promise<{ success: boolean; output: string }> {
  assertWindowsSupports(format, 'read');
  const windows = windowsStandalone(format);
  if (windows) {
    const result = await run(windows.sevenZip, ['t', `-t${windows.type}`, '--', archivePath], { env: parseableEnv() });
    return { success: result.succeeded, output: result.stdout + result.stderr };
  }

  const toolName = standaloneToolName(format);
  const toolPath = findTool(toolName);
  if (!toolPath) {
    throw new Error(`${toolName} not found. Install it via Homebrew: brew install ${toolName}`);
  }

  const result = await run(toolPath, ['-t', archivePath]);
  return { success: result.succeeded, output: result.stdout + result.stderr };
}
