import * as fs from 'fs';
import { findSevenZip, runPiped, runToFile } from './processRunner';
import { formatProcessFailure, UnsupportedFormatError } from './processError';
import type { ArchiveFormat } from './types';

let override: boolean | undefined;

/**
 * Windows' tar.exe crashes on non-ASCII file names and Windows has no gzip,
 * bzip2 or xz, so there tar and those compressors go through the bundled
 * 7-Zip. zstd is read by 7-Zip too; brotli and lz4 are not supported.
 */
export function usesWindowsArchiveTools(): boolean {
  return override ?? process.platform === 'win32';
}

/** Tests: force the Windows code path on (true), off (false) or back to the platform default. */
export function setWindowsArchiveTools(value: boolean | undefined): void {
  override = value;
}

/** 7-Zip to use for tar/gzip/bzip2/xz/zstd work on Windows, else null (use the system tools). */
export function windowsSevenZip(): string | null {
  return usesWindowsArchiveTools() ? findSevenZip() : null;
}

/** 7-Zip's type name for a compression layer it can decode, or null. */
export function sevenZipStreamType(format: ArchiveFormat): string | null {
  switch (format) {
    case 'gz': case 'tarGz': return 'gzip';
    case 'bz2': case 'tarBz2': return 'bzip2';
    case 'xz': case 'tarXz': return 'xz';
    case 'zst': case 'tarZst': return 'zstd';
    default: return null;
  }
}

const LABELS: Partial<Record<ArchiveFormat, string>> = {
  zst: 'Zstandard (.zst)',
  tarZst: 'TAR.ZST',
  br: 'Brotli (.br)',
  tarBr: 'TAR.BR',
  lz4: 'LZ4 (.lz4)',
  tarLz4: 'TAR.LZ4',
};

/**
 * Throw a typed error for formats Windows cannot handle: 7-Zip has no
 * zstd, brotli or lz4 encoder and no brotli or lz4 decoder.
 */
export function assertWindowsSupports(format: ArchiveFormat, operation: 'read' | 'create'): void {
  if (!usesWindowsArchiveTools()) return;
  const readable = format !== 'br' && format !== 'tarBr' && format !== 'lz4' && format !== 'tarLz4';
  const creatable = readable && format !== 'zst' && format !== 'tarZst';
  if (operation === 'read' ? !readable : !creatable) {
    throw new UnsupportedFormatError(`${LABELS[format] ?? format} is not supported on Windows yet`);
  }
}

/**
 * Run `producer | consumer` with the consumer's stdout streamed to
 * `outputPath`, which is removed if either side fails.
 */
export async function pipeToFile(
  producer: { executable: string; args: string[]; cwd?: string },
  consumer: { executable: string; args: string[] },
  outputPath: string,
  context: string
): Promise<void> {
  try {
    const result = await runPiped(producer, consumer, { stdoutFile: outputPath });
    if (!result.succeeded) {
      const failed = result.producerExitCode !== 0
        ? { exitCode: result.producerExitCode, stderr: result.producerStderr }
        : result;
      throw new Error(formatProcessFailure(context, failed));
    }
  } catch (err) {
    fs.rmSync(outputPath, { force: true });
    throw err;
  }
}

/** Run a 7-Zip command whose stdout (`-so`) is the output file. */
export async function sevenZipToFile(
  sevenZip: string,
  args: string[],
  outputPath: string,
  context: string,
  cwd?: string
): Promise<void> {
  const result = await runToFile(sevenZip, args, outputPath, { cwd, removeOnFailure: true });
  if (!result.succeeded) {
    throw new Error(formatProcessFailure(context, result));
  }
}
