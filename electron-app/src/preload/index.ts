import { contextBridge, ipcRenderer, webUtils } from 'electron';

// ---------------------------------------------------------------------------
// Flat API matching the Window.api type declaration in renderer/types/index.ts
// ---------------------------------------------------------------------------

const api = {
  // ── Archive Operations ──────────────────────────────────────────────
  openArchive(path: string, password?: string) {
    return ipcRenderer.invoke('archive:list', path, password);
  },

  extractAll(archivePath: string, destination: string, password?: string) {
    return getExtractionOptions(archivePath, destination, password).then((options) =>
      ipcRenderer.invoke('archive:extract', archivePath, options).then(async () => {
        await handlePostExtract(archivePath, options.destination);
      })
    );
  },

  extractSelected(archivePath: string, items: string[], destination: string, password?: string) {
    return getExtractionOptions(archivePath, destination, password, items).then((options) =>
      ipcRenderer.invoke('archive:extract', archivePath, options).then(async () => {
        await handlePostExtract(archivePath, options.destination);
      })
    );
  },

  testArchive(archivePath: string, password?: string) {
    return ipcRenderer.invoke('archive:test', archivePath, password);
  },

  createArchive(options: {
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
  }) {
    const normalized = normalizeCreateFormat(options.format);
    const outputPath = `${options.destination}/${withArchiveExtension(options.name, normalized.extension)}`;
    return ipcRenderer.invoke('archive:create', outputPath, options.files, {
      format: normalized.serviceFormat,
      compressionLevel: options.compressionLevel,
      password: options.password,
      splitSizeBytes: options.splitSizeBytes,
      isSfx: options.isSfx,
      updateMode: options.updateMode,
      solidArchive: options.solidArchive,
      recoveryRecordPercent: options.recoveryRecordPercent,
      lockArchive: options.lockArchive,
      archiveComment: options.archiveComment,
      sevenZipMethod: options.sevenZipMethod,
      dictionarySize: options.dictionarySize,
      wordSize: options.wordSize,
      threadCount: options.threadCount,
      });
  },

  estimateArchiveSize(files: string[], level: number) {
    return ipcRenderer.invoke('archive:estimateCreateSize', files, level);
  },

  findDuplicateSources(files: string[]) {
    return ipcRenderer.invoke('archive:findDuplicates', files);
  },

  deleteFromArchive(archivePath: string, items: string[]) {
    return ipcRenderer.invoke('archive:delete', archivePath, items);
  },

  // ── Hash / Checksum ─────────────────────────────────────────────────
  computeHash(files: string[], algorithms: string[]) {
    return ipcRenderer.invoke('hash:compute', files, algorithms);
  },

  // ── Archive Diff ────────────────────────────────────────────────────
  diffArchives(left: string, right: string) {
    return ipcRenderer.invoke('diff:compare', left, right).then((result) => ({
      added: result.added.map((item: { path: string }) => item.path),
      removed: result.removed.map((item: { path: string }) => item.path),
      changed: result.changed.map((entry: {
        left: { path: string };
        reasons: string[];
      }) => ({
        path: entry.left.path,
        details: entry.reasons.map(humanizeDiffReason).join(', '),
      })),
    }));
  },

  // ── Benchmark ───────────────────────────────────────────────────────
  getBenchmarkSystemInfo() {
    return ipcRenderer.invoke('benchmark:getSystemInfo');
  },

  runBenchmark(options: {
    formats: Array<'zip' | 'tarGz' | 'tarBz2' | 'tarXz'>;
    levels?: number[];
    dataSizeMB: number;
  }) {
    return ipcRenderer.invoke('benchmark:run', options);
  },

  // ── Batch Operations ────────────────────────────────────────────────
  batchOperation(operation: string, archives: string[], destination?: string) {
    return ipcRenderer.invoke('batch:run', operation, archives, destination);
  },

  // ── Watch Folders ───────────────────────────────────────────────────
  getWatchRules() {
    return ipcRenderer.invoke('watch:getRules');
  },

  addWatchRule(rule: { folder: string; format: string; compressionLevel: number; destination: string; enabled: boolean }) {
    return ipcRenderer.invoke('watch:addRule', rule);
  },

  removeWatchRule(id: string) {
    return ipcRenderer.invoke('watch:deleteRule', id);
  },

  toggleWatchRule(id: string, _enabled: boolean) {
    return ipcRenderer.invoke('watch:toggleRule', id, _enabled);
  },

  getWatchActivity() {
    return ipcRenderer.invoke('watch:getActivity');
  },

  // ── Health Dashboard ────────────────────────────────────────────────
  getHealthEntries() {
    return ipcRenderer.invoke('health:getEntries');
  },

  addHealthEntries(paths: string[]) {
    return ipcRenderer.invoke('health:addEntries', paths);
  },

  removeHealthEntry(path: string) {
    return ipcRenderer.invoke('health:removeEntry', path);
  },

  toggleHealthEntry(path: string, enabled?: boolean) {
    return ipcRenderer.invoke('health:toggleEntry', path, enabled);
  },

  checkHealth(path: string) {
    return ipcRenderer.invoke('health:checkOne', path);
  },

  checkAllHealth() {
    return ipcRenderer.invoke('health:checkAll');
  },

  recompressHealthEntry(path: string, format: string, level: number) {
    return ipcRenderer.invoke('health:recompressEntry', path, format, level);
  },

  // ── Presets ─────────────────────────────────────────────────────────
  getPresets() {
    return ipcRenderer.invoke('presets:getAll');
  },

  savePreset(preset: { name: string; format: string; compressionLevel: number; password: boolean; splitSize?: number }) {
    return ipcRenderer.invoke('presets:add', preset);
  },

  deletePreset(id: string) {
    return ipcRenderer.invoke('presets:delete', id);
  },

  // ── Preferences ─────────────────────────────────────────────────────
  getPreferences() {
    return ipcRenderer.invoke('preferences:get');
  },

  savePreferences(prefs: Record<string, unknown>) {
    return ipcRenderer.invoke('preferences:save', prefs);
  },

  // ── Update Service ──────────────────────────────────────────────────
  checkForUpdates() {
    return ipcRenderer.invoke('preferences:get').then((prefs: { updateServerURL?: string }) =>
      ipcRenderer.invoke('update:check', prefs.updateServerURL || 'http://localhost:4040')
    );
  },

  downloadUpdate(manifest: {
    version: string;
    releaseNotes: string;
    downloadURL: string;
    sha256?: string;
    date?: string;
    build?: number;
  }) {
    return ipcRenderer.invoke('update:download', manifest);
  },

  installUpdate() {
    return ipcRenderer.invoke('update:install');
  },

  // ── Dialog Helpers ──────────────────────────────────────────────────
  selectFolder() {
    return ipcRenderer.invoke('dialog:openDirectory').then(
      (result: { canceled: boolean; filePaths: string[] }) =>
        result.canceled ? null : result.filePaths[0] || null
    );
  },

  selectFiles(filters?: { name: string; extensions: string[] }[]) {
    return ipcRenderer.invoke('dialog:openFile', {
      properties: ['openFile', 'multiSelections'],
      filters,
    }).then((result: { canceled: boolean; filePaths: string[] }) =>
      result.canceled ? [] : result.filePaths
    );
  },

  selectArchive() {
    return ipcRenderer.invoke('dialog:openFile', {
      properties: ['openFile'],
      filters: [
        {
          name: 'Archives',
          extensions: [
            'zip', 'tar', 'gz', 'tgz', 'bz2', 'tbz2', 'tbz', 'xz', 'txz',
            'rar', '7z', 'zst', 'tzst', 'br', 'lz4',
          ],
        },
        { name: 'All Files', extensions: ['*'] },
      ],
    }).then((result: { canceled: boolean; filePaths: string[] }) =>
      result.canceled ? null : result.filePaths[0] || null
    );
  },

  // ── Shell Operations ────────────────────────────────────────────────
  showItemInFolder(path: string) {
    void ipcRenderer.invoke('shell:showInFolder', path);
  },

  openInTerminal(path: string) {
    return ipcRenderer.invoke('shell:openInTerminal', path);
  },

  deletePath(path: string) {
    return ipcRenderer.invoke('filesystem:deletePath', path);
  },

  pathExists(path: string) {
    return ipcRenderer.invoke('filesystem:pathExists', path);
  },

  getPathForFile(file: File) {
    return webUtils.getPathForFile(file);
  },

  // ── App Info ────────────────────────────────────────────────────────
  getAppVersion() {
    return ipcRenderer.invoke('app:getVersion');
  },

  getPlatform() {
    return ipcRenderer.invoke('app:getPlatform');
  },

  setAsDefaultArchiveHandler() {
    return ipcRenderer.invoke('app:setAsDefaultArchiveHandler');
  },

  // ── Progress / Events ───────────────────────────────────────────────
  onProgress(callback: (progress: { percent: number; message: string }) => void) {
    const handler = (_event: unknown, progress: { percent: number; message: string }) => callback(progress);
    ipcRenderer.on('progress', handler);
    return () => ipcRenderer.removeListener('progress', handler);
  },

  onUpdateProgress(callback: (progress: { percent: number; message: string }) => void) {
    const handler = (_event: unknown, progress: { percent: number; message: string }) => callback(progress);
    ipcRenderer.on('update:progress', handler);
    return () => ipcRenderer.removeListener('update:progress', handler);
  },

  onFileOpened(callback: (path: string) => void) {
    const handler = (_event: unknown, path: string) => callback(path);
    ipcRenderer.on('file-opened', handler);
    return () => ipcRenderer.removeListener('file-opened', handler);
  },

  onMenuCommand(callback: (command: string, payload?: unknown) => void) {
    const channels = [
      'menu:newArchive',
      'menu:openFile',
      'menu:extract',
      'menu:addToCurrentArchive',
      'menu:closeArchive',
      'menu:recentArchives',
      'menu:testArchive',
      'menu:findInArchive',
      'menu:archiveInfo',
      'menu:toggleFlatView',
      'menu:benchmark',
      'menu:hash',
      'menu:repair',
      'menu:comment',
      'menu:lock',
      'menu:split',
      'menu:sfx',
      'menu:compare',
      'menu:timeline',
      'menu:batch',
      'menu:presets',
      'menu:watchFolders',
      'menu:health',
      'menu:recompress',
      'menu:revealArchive',
      'menu:openInTerminal',
      'menu:preferences',
      'menu:about',
      'menu:helpGuide',
      'menu:keyboardShortcuts',
      'menu:checkForUpdates',
    ];

    const cleanups = channels.map((channel) => {
      const handler = (_event: unknown, payload?: unknown) => {
        callback(channel.replace('menu:', ''), payload);
      };
      ipcRenderer.on(channel, handler);
      return () => ipcRenderer.removeListener(channel, handler);
    });

    return () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  },

  onBenchmarkProgress(callback: (progress: { currentTest: string }) => void) {
    const handler = (_event: unknown, progress: { currentTest: string }) => callback(progress);
    ipcRenderer.on('benchmark:progress', handler);
    return () => ipcRenderer.removeListener('benchmark:progress', handler);
  },

  // ── Utilities ───────────────────────────────────────────────────────
  viewFile(archivePath: string, itemPath: string) {
    return ipcRenderer.invoke('archive:viewFile', archivePath, itemPath);
  },

  startArchiveDrag(archivePath: string, itemPaths: string[], password?: string) {
    return ipcRenderer.invoke('archive:startDrag', archivePath, itemPaths, password);
  },

  getToolStatus() {
    return ipcRenderer.invoke('tools:status');
  },

  installTool(name: string) {
    return ipcRenderer.invoke('tools:install', name);
  },

  rezip(archivePath: string, format: string, level: number) {
    return ipcRenderer.invoke('archive:rezip', archivePath, format, level);
  },

  repairArchive(archivePath: string) {
    return ipcRenderer.invoke('archive:repair', archivePath);
  },

  lockArchive(archivePath: string) {
    return ipcRenderer.invoke('archive:lock', archivePath);
  },

  splitArchive(archivePath: string, splitSizeBytes: number) {
    return ipcRenderer.invoke('archive:split', archivePath, splitSizeBytes);
  },

  createSfx(archivePath: string, title?: string) {
    return ipcRenderer.invoke('archive:createSfx', archivePath, title);
  },

  getHistory() {
    return ipcRenderer.invoke('history:get');
  },

  getHistoryTimeline(archivePath: string) {
    return ipcRenderer.invoke('history:getTimeline', archivePath);
  },

  removeHistoryItem(path: string) {
    return ipcRenderer.invoke('history:remove', path);
  },

  clearHistory() {
    return ipcRenderer.invoke('history:clear');
  },
};

// ---------------------------------------------------------------------------
// Expose the API on window.api
// ---------------------------------------------------------------------------

contextBridge.exposeInMainWorld('api', api);

function normalizeCreateFormat(format: string): { serviceFormat: string; extension: string } {
  switch (format) {
    case '7z':
      return { serviceFormat: 'sevenZip', extension: '7z' };
    case 'tar.gz':
      return { serviceFormat: 'tarGz', extension: 'tar.gz' };
    case 'tar.bz2':
      return { serviceFormat: 'tarBz2', extension: 'tar.bz2' };
    case 'tar.xz':
      return { serviceFormat: 'tarXz', extension: 'tar.xz' };
    case 'tar.zst':
      return { serviceFormat: 'tarZst', extension: 'tar.zst' };
    case 'tar.br':
      return { serviceFormat: 'tarBr', extension: 'tar.br' };
    case 'tar.lz4':
      return { serviceFormat: 'tarLz4', extension: 'tar.lz4' };
    default:
      return { serviceFormat: format, extension: format };
  }
}

function withArchiveExtension(name: string, extension: string): string {
  return name.endsWith(`.${extension}`) ? name : `${name}.${extension}`;
}

function humanizeDiffReason(reason: string): string {
  switch (reason) {
    case 'sizeChanged':
      return 'size';
    case 'crcChanged':
      return 'checksum';
    case 'dateChanged':
      return 'modified date';
    default:
      return reason;
  }
}

async function getExtractionOptions(
  archivePath: string,
  destination: string,
  password?: string,
  selectedPaths?: string[]
) {
  const prefs = await ipcRenderer.invoke('preferences:get') as {
    extractToSubfolder?: boolean;
    overwriteExisting?: boolean;
    preservePermissions?: boolean;
  };

  const finalDestination = prefs.extractToSubfolder
    ? joinExtractDestination(destination, archivePath)
    : destination;

  return {
    destination: finalDestination,
    password,
    overwriteExisting: prefs.overwriteExisting ?? false,
    preservePermissions: prefs.preservePermissions ?? true,
    selectedPaths,
  };
}

async function handlePostExtract(archivePath: string, destination: string) {
  const prefs = await ipcRenderer.invoke('preferences:get') as {
    openAfterExtract?: boolean;
    deleteArchiveAfterExtraction?: boolean;
  };

  if (prefs.openAfterExtract) {
    await ipcRenderer.invoke('shell:openPath', destination);
  }

  if (prefs.deleteArchiveAfterExtraction) {
    await ipcRenderer.invoke('filesystem:deletePath', archivePath);
  }
}

function joinExtractDestination(destination: string, archivePath: string): string {
  const baseName = archiveBaseName(archivePath);
  return joinFilePath(destination, baseName);
}

function archiveBaseName(archivePath: string): string {
  const lower = archivePath.toLowerCase();
  const knownExtensions = [
    '.tar.gz',
    '.tar.bz2',
    '.tar.xz',
    '.tar.zst',
    '.tar.br',
    '.tar.lz4',
    '.tgz',
    '.tbz2',
    '.tbz',
    '.txz',
    '.tzst',
    '.zip',
    '.rar',
    '.7z',
    '.tar',
    '.gz',
    '.bz2',
    '.xz',
    '.zst',
    '.br',
    '.lz4',
  ];

  const matchingExtension = knownExtensions.find((extension) => lower.endsWith(extension));
  const fileName = archivePath.split(/[\\/]/).pop() || archivePath;

  if (!matchingExtension) {
    return fileName.replace(/\.[^.]+$/, '');
  }

  return fileName.slice(0, -matchingExtension.length);
}

function joinFilePath(parentPath: string, childPath: string): string {
  if (!parentPath) return childPath;

  const separator = parentPath.includes('\\') && !parentPath.includes('/') ? '\\' : '/';
  const trimmedParent = parentPath.replace(/[\\/]+$/, '');
  return `${trimmedParent}${separator}${childPath}`;
}
