// =============================================================================
// Archive Types — ported from Swift models in Sources/ZipOrZoom/Models/
// =============================================================================

// ---------------------------------------------------------------------------
// Archive Format
// ---------------------------------------------------------------------------

export enum ArchiveFormat {
  Zip = 'zip',
  Tar = 'tar',
  TarGz = 'tarGz',
  TarBz2 = 'tarBz2',
  TarXz = 'tarXz',
  Gz = 'gz',
  Bz2 = 'bz2',
  Xz = 'xz',
  Rar = 'rar',
  SevenZip = 'sevenZip',
  Zst = 'zst',
  TarZst = 'tarZst',
  Br = 'br',
  TarBr = 'tarBr',
  Lz4 = 'lz4',
  TarLz4 = 'tarLz4',
}

export const ARCHIVE_FORMAT_DISPLAY: Record<ArchiveFormat, string> = {
  [ArchiveFormat.Zip]: 'ZIP',
  [ArchiveFormat.Tar]: 'TAR',
  [ArchiveFormat.TarGz]: 'TAR.GZ',
  [ArchiveFormat.TarBz2]: 'TAR.BZ2',
  [ArchiveFormat.TarXz]: 'TAR.XZ',
  [ArchiveFormat.Gz]: 'GZIP',
  [ArchiveFormat.Bz2]: 'BZIP2',
  [ArchiveFormat.Xz]: 'XZ',
  [ArchiveFormat.Rar]: 'RAR',
  [ArchiveFormat.SevenZip]: '7Z',
  [ArchiveFormat.Zst]: 'ZSTD',
  [ArchiveFormat.TarZst]: 'TAR.ZST',
  [ArchiveFormat.Br]: 'Brotli',
  [ArchiveFormat.TarBr]: 'TAR.BR',
  [ArchiveFormat.Lz4]: 'LZ4',
  [ArchiveFormat.TarLz4]: 'TAR.LZ4',
};

export const ARCHIVE_FORMAT_EXTENSIONS: Record<ArchiveFormat, string[]> = {
  [ArchiveFormat.Zip]: ['zip'],
  [ArchiveFormat.Tar]: ['tar'],
  [ArchiveFormat.TarGz]: ['tar.gz', 'tgz'],
  [ArchiveFormat.TarBz2]: ['tar.bz2', 'tbz2', 'tbz'],
  [ArchiveFormat.TarXz]: ['tar.xz', 'txz'],
  [ArchiveFormat.Gz]: ['gz'],
  [ArchiveFormat.Bz2]: ['bz2'],
  [ArchiveFormat.Xz]: ['xz'],
  [ArchiveFormat.Rar]: ['rar'],
  [ArchiveFormat.SevenZip]: ['7z'],
  [ArchiveFormat.Zst]: ['zst'],
  [ArchiveFormat.TarZst]: ['tar.zst', 'tzst'],
  [ArchiveFormat.Br]: ['br'],
  [ArchiveFormat.TarBr]: ['tar.br'],
  [ArchiveFormat.Lz4]: ['lz4'],
  [ArchiveFormat.TarLz4]: ['tar.lz4'],
};

export const PASSWORD_SUPPORTED_FORMATS: ReadonlySet<ArchiveFormat> = new Set([
  ArchiveFormat.Zip,
  ArchiveFormat.Rar,
  ArchiveFormat.SevenZip,
]);

export const BROWSABLE_FORMATS: ReadonlySet<ArchiveFormat> = new Set(
  Object.values(ArchiveFormat).filter(
    (f) =>
      ![
        ArchiveFormat.Gz,
        ArchiveFormat.Bz2,
        ArchiveFormat.Xz,
        ArchiveFormat.Zst,
        ArchiveFormat.Br,
        ArchiveFormat.Lz4,
      ].includes(f),
  ),
);

// ---------------------------------------------------------------------------
// Archive Item
// ---------------------------------------------------------------------------

export interface ArchiveItem {
  id: string;
  path: string;
  name: string;
  isDirectory: boolean;
  size: number;
  compressedSize: number;
  modificationDate: string | null; // ISO-8601
  permissions: string | null;
  crc: string | null;
  compressionMethod: string | null;
}

// ---------------------------------------------------------------------------
// Archive Metadata
// ---------------------------------------------------------------------------

export interface ArchiveMetadata {
  format: ArchiveFormat;
  filePath: string;
  totalFiles: number;
  totalDirectories: number;
  totalUncompressedSize: number;
  totalCompressedSize: number;
  isPasswordProtected: boolean;
}

// ---------------------------------------------------------------------------
// Archive Update Mode
// ---------------------------------------------------------------------------

export enum ArchiveUpdateMode {
  Add = 'add',
  Update = 'update',
  Freshen = 'freshen',
  Synchronize = 'synchronize',
}

// ---------------------------------------------------------------------------
// 7-Zip Compression Method
// ---------------------------------------------------------------------------

export enum SevenZipMethod {
  LZMA2 = 'LZMA2',
  LZMA = 'LZMA',
  PPMd = 'PPMd',
  BZip2 = 'BZip2',
  Deflate = 'Deflate',
}

// ---------------------------------------------------------------------------
// 7-Zip Dictionary Size
// ---------------------------------------------------------------------------

export enum SevenZipDictionarySize {
  MB8 = '8m',
  MB32 = '32m',
  MB64 = '64m',
  MB256 = '256m',
  GB1 = '1g',
}

// ---------------------------------------------------------------------------
// Create Archive Options
// ---------------------------------------------------------------------------

export interface CreateArchiveOptions {
  format: ArchiveFormat;
  compressionLevel: number;
  password?: string;
  splitSizeBytes?: number;
  isSFX: boolean;
  storeSymlinks: boolean;
  updateMode: ArchiveUpdateMode;
  // RAR-specific
  recoveryRecordPercent?: number;
  solidArchive: boolean;
  lockArchive: boolean;
  archiveComment?: string;
  // 7-Zip method tuning
  sevenZipMethod?: SevenZipMethod;
  dictionarySize?: SevenZipDictionarySize;
  wordSize?: number;
  threadCount?: number;
}

// ---------------------------------------------------------------------------
// Extract Options
// ---------------------------------------------------------------------------

export interface ExtractOptions {
  destinationPath: string;
  password?: string;
  overwriteExisting: boolean;
  preservePermissions: boolean;
  selectedPaths?: string[];
}

// ---------------------------------------------------------------------------
// Batch Operations
// ---------------------------------------------------------------------------

export enum BatchOperationType {
  Test = 'test',
  Extract = 'extract',
  Delete = 'delete',
}

export enum BatchJobStatus {
  Pending = 'pending',
  Running = 'running',
  Success = 'success',
  Failed = 'failed',
}

export interface BatchJob {
  id: string;
  archivePath: string;
  archiveName: string;
  status: BatchJobStatus;
  errorMessage?: string;
}

// ---------------------------------------------------------------------------
// Hash / Checksum
// ---------------------------------------------------------------------------

export enum HashAlgorithm {
  CRC32 = 'CRC32',
  CRC64 = 'CRC64',
  SHA1 = 'SHA1',
  SHA256 = 'SHA256',
  BLAKE2 = 'BLAKE2',
}

export interface FileHashResult {
  id: string;
  filePath: string;
  fileName: string;
  algorithm: HashAlgorithm;
  hash: string;
}

// ---------------------------------------------------------------------------
// Compression Preset
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Health Check
// ---------------------------------------------------------------------------

export enum HealthStatus {
  Ok = 'ok',
  Failed = 'failed',
  Unchecked = 'unchecked',
  Running = 'running',
}

export interface HealthCheckEntry {
  id: string;
  archivePath: string;
  archiveName: string;
  isEnabled: boolean;
  scheduleIntervalDays: number;
  lastCheckedAt: string | null; // ISO-8601
  lastResult: boolean | null;
  lastOutput: string | null;
  status: HealthStatus;
  isDue: boolean;
  nextDueDate: string | null; // ISO-8601
}

// ---------------------------------------------------------------------------
// Watch Folder Rules
// ---------------------------------------------------------------------------

export interface WatchRule {
  id: string;
  folderPath: string;
  folderName: string;
  outputFormat: ArchiveFormat;
  compressionLevel: number;
  destinationPath?: string;
  isEnabled: boolean;
}

export enum WatchActivityStatus {
  Running = 'running',
  Success = 'success',
  Failure = 'failure',
}

export interface WatchActivity {
  id: string;
  ruleId: string;
  folderName: string;
  timestamp: string; // ISO-8601
  status: WatchActivityStatus;
  resultPath?: string;
  errorMessage?: string;
}

// ---------------------------------------------------------------------------
// Update Manifest
// ---------------------------------------------------------------------------

export interface UpdateManifest {
  version: string;
  build: number;
  releaseNotes: string;
  downloadURL: string;
  sha256: string;
  date: string; // ISO-8601
}

// ---------------------------------------------------------------------------
// Archive Diff
// ---------------------------------------------------------------------------

export enum DiffReason {
  SizeChanged = 'sizeChanged',
  CrcChanged = 'crcChanged',
  DateChanged = 'dateChanged',
}

export interface DiffEntry {
  id: string;
  left: ArchiveItem;
  right: ArchiveItem;
  reasons: DiffReason[];
}

export interface ArchiveDiffResult {
  added: ArchiveItem[];
  removed: ArchiveItem[];
  changed: DiffEntry[];
  leftPath: string;
  rightPath: string;
  hasChanges: boolean;
}

// ---------------------------------------------------------------------------
// Archive Error
// ---------------------------------------------------------------------------

export enum ArchiveErrorCode {
  UnsupportedFormat = 'unsupportedFormat',
  ListingFailed = 'listingFailed',
  ExtractionFailed = 'extractionFailed',
  CreationFailed = 'creationFailed',
  IncorrectPassword = 'incorrectPassword',
  PasswordRequired = 'passwordRequired',
  TestFailed = 'testFailed',
  SplitFailed = 'splitFailed',
  ToolNotFound = 'toolNotFound',
  RarCreationNotSupported = 'rarCreationNotSupported',
  UpdateFailed = 'updateFailed',
  ChecksumFailed = 'checksumFailed',
  LockFailed = 'lockFailed',
  CommentFailed = 'commentFailed',
}

export interface ArchiveError {
  code: ArchiveErrorCode;
  message: string;
}
