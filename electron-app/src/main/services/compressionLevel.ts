import type { ArchiveFormat } from './types';

/** The app-wide compression scale is a whole number from 0 (fastest/store) to 9 (best). */
export function assertCompressionLevel(level: number): void {
  if (!Number.isInteger(level) || level < 0 || level > 9) {
    throw new Error(`Invalid compression level ${level}: use a whole number from 0 to 9.`);
  }
}

/**
 * Map the 0-9 scale onto a tool's own range. gzip, bzip2, zstd and lz4 have
 * no level 0, so 0 means their fastest level (1). xz, brotli, zip, 7z take
 * 0-9 as is; RAR maps its own 0-5 range in the RAR handler.
 */
export function nativeCompressionLevel(format: ArchiveFormat, level: number): number {
  assertCompressionLevel(level);
  switch (format) {
    case 'gz': case 'tarGz':
    case 'bz2': case 'tarBz2':
    case 'zst': case 'tarZst':
    case 'lz4': case 'tarLz4':
      return Math.max(1, level);
    default:
      return level;
  }
}
