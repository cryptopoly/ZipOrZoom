// ──────────────────────────────────────────────────────────
//  Archive Item (matches Swift ArchiveItem)
// ──────────────────────────────────────────────────────────

export interface ArchiveItem {
  path: string;
  name: string;
  isDirectory: boolean;
  size: number;
  compressedSize: number;
  modificationDate?: string;   // ISO 8601 string
  permissions?: string;
  crc?: string;
  compressionMethod?: string;
}

// ──────────────────────────────────────────────────────────
//  Archive Format (matches Swift ArchiveFormat enum)
// ──────────────────────────────────────────────────────────

export type ArchiveFormat =
  | 'zip'
  | 'tar'
  | 'tarGz'
  | 'tarBz2'
  | 'tarXz'
  | 'tarZst'
  | 'tarBr'
  | 'tarLz4'
  | 'gz'
  | 'bz2'
  | 'xz'
  | 'zst'
  | 'br'
  | 'lz4'
  | 'rar'
  | 'sevenZip';

export const FORMAT_DISPLAY_NAMES: Record<ArchiveFormat, string> = {
  zip: 'ZIP',
  tar: 'TAR',
  tarGz: 'TAR.GZ',
  tarBz2: 'TAR.BZ2',
  tarXz: 'TAR.XZ',
  tarZst: 'TAR.ZST',
  tarBr: 'TAR.BR',
  tarLz4: 'TAR.LZ4',
  gz: 'GZIP',
  bz2: 'BZIP2',
  xz: 'XZ',
  zst: 'ZSTD',
  br: 'Brotli',
  lz4: 'LZ4',
  rar: 'RAR',
  sevenZip: '7Z',
};

export const FORMAT_EXTENSIONS: Record<ArchiveFormat, string[]> = {
  zip: ['zip'],
  tar: ['tar'],
  tarGz: ['tar.gz', 'tgz'],
  tarBz2: ['tar.bz2', 'tbz2', 'tbz'],
  tarXz: ['tar.xz', 'txz'],
  tarZst: ['tar.zst', 'tzst'],
  tarBr: ['tar.br'],
  tarLz4: ['tar.lz4'],
  gz: ['gz'],
  bz2: ['bz2'],
  xz: ['xz'],
  zst: ['zst'],
  br: ['br'],
  lz4: ['lz4'],
  rar: ['rar'],
  sevenZip: ['7z'],
};

/**
 * Detect archive format from file path (matches Swift ArchiveFormat.detect(from:)).
 * Checks compound extensions first, then simple extensions.
 */
export function detectFormat(filePath: string): ArchiveFormat | null {
  const name = filePath.toLowerCase();

  // Compound extensions first
  if (name.endsWith('.tar.gz') || name.endsWith('.tgz')) return 'tarGz';
  if (name.endsWith('.tar.bz2') || name.endsWith('.tbz2') || name.endsWith('.tbz')) return 'tarBz2';
  if (name.endsWith('.tar.xz') || name.endsWith('.txz')) return 'tarXz';
  if (name.endsWith('.tar.zst') || name.endsWith('.tzst')) return 'tarZst';
  if (name.endsWith('.tar.br')) return 'tarBr';
  if (name.endsWith('.tar.lz4')) return 'tarLz4';

  // Simple extensions
  if (name.endsWith('.zip')) return 'zip';
  if (name.endsWith('.tar')) return 'tar';
  if (name.endsWith('.rar')) return 'rar';
  if (name.endsWith('.7z')) return 'sevenZip';
  if (name.endsWith('.gz')) return 'gz';
  if (name.endsWith('.bz2')) return 'bz2';
  if (name.endsWith('.xz')) return 'xz';
  if (name.endsWith('.zst')) return 'zst';
  if (name.endsWith('.br')) return 'br';
  if (name.endsWith('.lz4')) return 'lz4';

  return null;
}

// ──────────────────────────────────────────────────────────
//  Options (matches Swift ExtractOptions / CreateArchiveOptions)
// ──────────────────────────────────────────────────────────

export interface ExtractOptions {
  destination: string;
  password?: string;
  overwriteExisting: boolean;
  preservePermissions: boolean;
  selectedPaths?: string[];
}

export type ArchiveUpdateMode = 'add' | 'update' | 'freshen' | 'synchronize';

export type SevenZipMethod = 'LZMA2' | 'LZMA' | 'PPMd' | 'BZip2' | 'Deflate';

export type SevenZipDictionarySize = '8m' | '32m' | '64m' | '256m' | '1g';

export interface CreateArchiveOptions {
  format: ArchiveFormat;
  compressionLevel: number;           // 0-9
  password?: string;
  splitSizeBytes?: number;
  isSfx?: boolean;
  storeSymlinks?: boolean;
  updateMode?: ArchiveUpdateMode;     // default: 'add'
  // RAR-specific
  recoveryRecordPercent?: number;
  solidArchive?: boolean;
  lockArchive?: boolean;
  archiveComment?: string;
  // 7z-specific
  sevenZipMethod?: SevenZipMethod;
  dictionarySize?: SevenZipDictionarySize;
  wordSize?: number;
  threadCount?: number;
}

// ──────────────────────────────────────────────────────────
//  Hash / Checksum types
// ──────────────────────────────────────────────────────────

export interface FileHashResult {
  filePath: string;
  fileName: string;
  algorithm: string;
  hash: string;
}

// ──────────────────────────────────────────────────────────
//  Diff types (matches Swift ArchiveDiffResult)
// ──────────────────────────────────────────────────────────

export type DiffReason = 'sizeChanged' | 'crcChanged' | 'dateChanged';

export interface ArchiveDiffEntry {
  left: ArchiveItem;
  right: ArchiveItem;
  reasons: DiffReason[];
}

export interface ArchiveDiffResult {
  added: ArchiveItem[];
  removed: ArchiveItem[];
  changed: ArchiveDiffEntry[];
  leftPath: string;
  rightPath: string;
  hasChanges: boolean;
}

// ──────────────────────────────────────────────────────────
//  Compression Preset (matches Swift CompressionPreset)
// ──────────────────────────────────────────────────────────

export interface CompressionPreset {
  id: string;
  name: string;
  format: ArchiveFormat;
  compressionLevel: number;
  password?: string;
  solidArchive: boolean;
  recoveryRecordPercent?: number;
  archiveComment?: string;
  sevenZipMethod?: SevenZipMethod;
  dictionarySize?: SevenZipDictionarySize;
  splitSizeBytes?: number;
  updateMode: ArchiveUpdateMode;
}

// ──────────────────────────────────────────────────────────
//  Update Manifest (matches Swift UpdateManifest)
// ──────────────────────────────────────────────────────────

export interface UpdateManifest {
  version: string;
  build: number;
  releaseNotes: string;
  downloadURL: string;
  sha256: string;
  date: string;
}

// ──────────────────────────────────────────────────────────
//  Watch Rule (matches Swift WatchRule)
// ──────────────────────────────────────────────────────────

export interface WatchRule {
  id: string;
  folderPath: string;
  outputFormat: ArchiveFormat;
  compressionLevel: number;
  destinationPath?: string;     // undefined = same folder as watched folder
  isEnabled: boolean;
}

export interface WatchActivity {
  id: string;
  ruleId: string;
  folderName: string;
  timestamp: string;            // ISO 8601
  status: 'running' | 'success' | 'failure';
  outputPath?: string;
  errorMessage?: string;
}
