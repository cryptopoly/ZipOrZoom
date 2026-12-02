export interface ArchiveItem {
  id: string;
  name: string;
  path: string;
  size: number;
  compressedSize: number;
  modified: string;
  isDirectory: boolean;
  isEncrypted: boolean;
  ratio: number;
  crc: string;
  method: string;
}

export interface ArchiveInfo {
  path: string;
  format: string;
  totalFiles: number;
  totalFolders: number;
  totalSize: number;
  compressedSize: number;
  isEncrypted: boolean;
  comment: string;
}

export interface TestResult {
  success: boolean;
  output: string;
  errors: string[];
}

export interface HashResult {
  file: string;
  algorithm: string;
  hash: string;
}

export interface DiffResult {
  added: string[];
  removed: string[];
  changed: { path: string; details: string }[];
}

export interface BatchItem {
  path: string;
  name: string;
  status: 'pending' | 'running' | 'success' | 'error';
  message?: string;
}

export interface WatchRule {
  id: string;
  folder: string;
  format: string;
  compressionLevel: number;
  destination: string;
  enabled: boolean;
}

export interface WatchActivity {
  timestamp: string;
  file: string;
  action: string;
  result: string;
}

export interface HealthEntry {
  path: string;
  name: string;
  status: 'ok' | 'failed' | 'unchecked';
  enabled: boolean;
  lastChecked?: string;
  message?: string;
}

export interface ArchiveVersion {
  id: string;
  path: string;
  name: string;
  createdAt: string;
  sizeBytes: number;
  itemCount: number | null;
  isCurrentVersion: boolean;
}

export interface Preset {
  id: string;
  name: string;
  format: string;
  compressionLevel: number;
  password: boolean;
  splitSize?: number;
}

export interface Preferences {
  defaultFormat: string;
  compressionLevel: number;
  showHiddenFiles: boolean;
  extractToSubfolder: boolean;
  overwriteExisting: boolean;
  confirmBeforeOverwrite: boolean;
  deleteArchiveAfterExtraction: boolean;
  preservePermissions: boolean;
  openAfterExtract: boolean;
  autoCheckUpdates: boolean;
  /** 'system' follows the OS appearance. */
  theme: 'system' | 'dark' | 'light';
}

/** Mirrors UpdateStatus in src/main/updateSupport.ts. */
export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'unsupported';
  version?: string;
  releaseNotes?: string;
  percent?: number;
  message?: string;
}

export interface DuplicateGroup {
  size: number;
  fingerprint: string;
  files: string[];
}

export interface CompressionEstimateResult {
  rawBytes: number;
  estimatedBytes: number;
  sampleBytes: number;
}

export interface BenchmarkResult {
  id: string;
  format: 'zip' | 'tarGz' | 'tarBz2' | 'tarXz';
  compressionLevel: number;
  inputSizeBytes: number;
  compressedSizeBytes: number;
  compressionTimeSeconds: number;
  decompressionTimeSeconds: number;
}

export interface BenchmarkSystemInfo {
  cpuName: string;
  cpuCores: number;
  memoryGB: number;
}

export interface BenchmarkRunSummary {
  results: BenchmarkResult[];
  failures: string[];
}

export interface RepairArchiveResult {
  outputPath: string;
  output: string;
}

export interface CreateArchiveResult {
  outputPath: string;
  splitPaths?: string[];
  sfxPath?: string;
}

export interface DefaultArchiveHandlerResult {
  message: string;
  updatedExtensions: string[];
  unresolvedExtensions: string[];
}

export type SortField = 'name' | 'size' | 'compressedSize' | 'modified' | 'ratio';
export type SortDirection = 'asc' | 'desc';

// Window API type augmentation
declare global {
  interface Window {
    api: {
      openArchive: (path: string, password?: string) => Promise<{ items: ArchiveItem[]; info: ArchiveInfo }>;
      extractAll: (archivePath: string, destination: string, password?: string) => Promise<void>;
      extractSelected: (archivePath: string, items: string[], destination: string, password?: string) => Promise<void>;
      testArchive: (archivePath: string, password?: string) => Promise<TestResult>;
      createArchive: (options: {
        name: string;
        destination: string;
        format: string;
        compressionLevel: number;
        password?: string;
        files: string[];
        splitSizeBytes?: number;
        isSfx?: boolean;
        updateMode?: 'add' | 'update' | 'freshen' | 'synchronize';
        solidArchive?: boolean;
        recoveryRecordPercent?: number;
        lockArchive?: boolean;
        archiveComment?: string;
        sevenZipMethod?: 'LZMA2' | 'LZMA' | 'PPMd' | 'BZip2' | 'Deflate';
        dictionarySize?: '8m' | '32m' | '64m' | '256m' | '1g';
        wordSize?: number;
        threadCount?: number;
      }) => Promise<CreateArchiveResult>;
      estimateArchiveSize: (files: string[], level: number) => Promise<CompressionEstimateResult | null>;
      findDuplicateSources: (files: string[]) => Promise<DuplicateGroup[]>;
      deleteFromArchive: (archivePath: string, items: string[]) => Promise<void>;
      cancelOperation: () => Promise<number>;
      computeHash: (files: string[], algorithms: string[]) => Promise<HashResult[]>;
      diffArchives: (left: string, right: string) => Promise<DiffResult>;
      getBenchmarkSystemInfo: () => Promise<BenchmarkSystemInfo>;
      runBenchmark: (options: {
        formats: Array<'zip' | 'tarGz' | 'tarBz2' | 'tarXz'>;
        levels?: number[];
        dataSizeMB: number;
      }) => Promise<BenchmarkRunSummary>;
      batchOperation: (operation: string, archives: string[], destination?: string) => Promise<void>;
      getWatchRules: () => Promise<WatchRule[]>;
      addWatchRule: (rule: Omit<WatchRule, 'id'>) => Promise<WatchRule>;
      removeWatchRule: (id: string) => Promise<void>;
      toggleWatchRule: (id: string, enabled: boolean) => Promise<void>;
      getWatchActivity: () => Promise<WatchActivity[]>;
      getHealthEntries: () => Promise<HealthEntry[]>;
      addHealthEntries: (paths: string[]) => Promise<HealthEntry[]>;
      removeHealthEntry: (path: string) => Promise<HealthEntry[]>;
      toggleHealthEntry: (path: string, enabled?: boolean) => Promise<HealthEntry[]>;
      checkHealth: (path: string) => Promise<HealthEntry>;
      checkAllHealth: () => Promise<HealthEntry[]>;
      recompressHealthEntry: (path: string, format: string, level: number) => Promise<string>;
      getPresets: () => Promise<Preset[]>;
      savePreset: (preset: Omit<Preset, 'id'>) => Promise<Preset>;
      deletePreset: (id: string) => Promise<void>;
      getPreferences: () => Promise<Preferences>;
      savePreferences: (prefs: Partial<Preferences>) => Promise<void>;
      getUpdateStatus: () => Promise<UpdateStatus>;
      checkForUpdates: () => Promise<UpdateStatus>;
      downloadUpdate: () => Promise<UpdateStatus>;
      installUpdate: () => Promise<UpdateStatus>;
      selectFolder: () => Promise<string | null>;
      selectFiles: (filters?: { name: string; extensions: string[] }[]) => Promise<string[]>;
      selectArchive: () => Promise<string | null>;
      showItemInFolder: (path: string) => void;
      openInTerminal: (path: string) => Promise<void>;
      pathExists: (path: string) => Promise<boolean>;
      getPathForFile: (file: File) => string;
      getAppVersion: () => Promise<string>;
      getPlatform: () => Promise<string>;
      setAsDefaultArchiveHandler: () => Promise<DefaultArchiveHandlerResult>;
      /** percent < 0 means indeterminate. */
      onProgress: (callback: (progress: { percent: number; message: string }) => void) => () => void;
      onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void;
      onFileOpened: (callback: (path: string) => void) => () => void;
      onMenuCommand: (callback: (command: string, payload?: unknown) => void) => () => void;
      onBenchmarkProgress: (callback: (progress: { currentTest: string }) => void) => () => void;
      viewFile: (archivePath: string, itemPath: string, password?: string) => Promise<void>;
      startArchiveDrag: (archivePath: string, itemPaths: string[], password?: string) => Promise<void>;
      getToolStatus: () => Promise<Record<string, { installed: boolean; version?: string; path?: string }>>;
      installTool: (name: string) => Promise<{
        message: string;
        status: Record<string, { installed: boolean; version?: string; path?: string }>;
      }>;
      rezip: (archivePath: string, format: string, level: number) => Promise<string>;
      repairArchive: (archivePath: string) => Promise<RepairArchiveResult>;
      lockArchive: (archivePath: string) => Promise<void>;
      splitArchive: (archivePath: string, splitSizeBytes: number) => Promise<string[]>;
      joinSplitArchive: (partPath: string) => Promise<string>;
      createSfx: (archivePath: string, title?: string) => Promise<string>;
      getHistory: () => Promise<string[]>;
      getHistoryTimeline: (archivePath: string) => Promise<ArchiveVersion[]>;
      removeHistoryItem: (path: string) => Promise<string[]>;
      clearHistory: () => Promise<string[]>;
    };
  }
}
