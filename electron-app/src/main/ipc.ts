import { ipcMain, dialog, shell, app, BrowserWindow, nativeImage, type IpcMainInvokeEvent } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from './services/archiveService';
import { HashService } from './services/hashService';
import { DiffService } from './services/diffService';
import { PresetStore } from './services/presetStore';
import { AutoUpdateService } from './services/autoUpdateService';
import { WatchFolderService } from './services/watchFolderService';
import { RecentArchiveStore } from './services/recentArchiveStore';
import { PreferencesStore } from './services/preferencesStore';
import { BenchmarkService } from './services/benchmarkService';
import { ArchiveWorkflowService } from './services/archiveWorkflowService';
import { ArchiveVersionService } from './services/archiveVersionService';
import { HealthStore } from './services/healthStore';
import { SplitArchiveService } from './services/splitArchiveService';
import { SfxService } from './services/sfxService';
import { ToolInstallService } from './services/toolInstallService';
import { CompressionEstimateService } from './services/compressionEstimateService';
import { DuplicateDetectionService } from './services/duplicateDetectionService';
import { DefaultArchiveHandlerService } from './services/defaultArchiveHandlerService';
import { findTool, runWithOperation } from './services/processRunner';
import { isLaunchablePath, isTrustedAppUrl, type AppUrlConfig } from './security';
import { registerUpdateHandlers } from './updateSupport';
import { serializeIpcError } from './ipcErrors';
import { applyThemePreference } from './theme';
import {
  detectFormat,
  FORMAT_DISPLAY_NAMES,
  type ExtractOptions,
  type CreateArchiveOptions,
  type CompressionPreset,
  type WatchRule,
  type WatchActivity,
  type ArchiveItem as ServiceArchiveItem,
} from './services/types';

/**
 * Register all IPC handlers for main process <-> renderer communication.
 * Call once from the main process after app is ready.
 */
export function registerIpcHandlers(appUrls: AppUrlConfig): void {
  // Every handler checks that the caller is the app's own page.
  const handle = (
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: any[]) => unknown
  ) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isTrustedAppUrl(event.senderFrame?.url, appUrls)) {
        throw new Error(`Blocked IPC call to ${channel} from an untrusted sender.`);
      }
      // Typed errors keep their code across IPC (see ipcErrors.ts).
      return Promise.resolve()
        .then(() => listener(event, ...args))
        .catch((error: unknown) => {
          throw serializeIpcError(error);
        });
    });
  };

  // ──────────────────────────────────────────────────────────
  //  Archive operations
  // ──────────────────────────────────────────────────────────

  handle('archive:list', async (_event, archivePath: string, password?: string) => {
    const items = await ArchiveService.listContents(archivePath, password);
    RecentArchiveStore.recordOpen(archivePath);
    const comment = await ArchiveWorkflowService.readArchiveComment(archivePath);

    return {
      items: items.map(toRendererArchiveItem),
      info: buildArchiveInfo(archivePath, items, comment),
    };
  });

  handle('archive:extract', async (event, archivePath: string, options: ExtractOptions) => {
    await runTrackedOperation(event, 'Extracting', () => ArchiveService.extract(archivePath, options));
    await handlePostExtract(event, archivePath, options);
  });

  handle('archive:cancel', (event) => {
    return cancelOperations(event.sender.id);
  });

  handle('archive:create', async (event, outputPath: string, sources: string[], options: CreateArchiveOptions) => {
    await runTrackedOperation(event, 'Compressing', () => ArchiveService.create(outputPath, sources, options));
    const splitPaths = options.splitSizeBytes
      ? await SplitArchiveService.split(outputPath, options.splitSizeBytes)
      : undefined;
    const sfxPath = options.isSfx
      ? await SfxService.createSfx(outputPath, path.basename(outputPath, path.extname(outputPath)))
      : undefined;
    return { outputPath, splitPaths, sfxPath };
  });

  handle('archive:estimateCreateSize', async (_event, sourcePaths: string[], level: number) => {
    return CompressionEstimateService.estimate(sourcePaths, level);
  });

  handle('archive:findDuplicates', async (_event, sourcePaths: string[]) => {
    return DuplicateDetectionService.findDuplicates(sourcePaths);
  });

  handle('archive:delete', async (_event, archivePath: string, items: string[]) => {
    await ArchiveWorkflowService.deleteItemsFromArchive(archivePath, items);
  });

  handle('archive:test', async (_event, archivePath: string, password?: string) => {
    return ArchiveService.test(archivePath, password);
  });

  handle('archive:viewFile', async (event, archivePath: string, itemPath: string, password?: string) => {
    const extractedPath = await ArchiveWorkflowService.extractItemForViewing(archivePath, itemPath, password);
    if (isLaunchablePath(itemPath) || isLaunchablePath(extractedPath)) {
      // Opening this could run code. Never launch it; offer to reveal it instead.
      const window = BrowserWindow.fromWebContents(event.sender);
      const choice = await showMessageBox(window, {
        type: 'warning',
        message: `"${path.basename(extractedPath)}" can run code on your computer.`,
        detail: 'ZipOrZoom will not open executable or launchable files from an archive. You can reveal the extracted copy in your file manager instead.',
        buttons: ['Show in Folder', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
      });
      if (choice.response === 0) {
        shell.showItemInFolder(extractedPath);
      }
      return;
    }
    const openResult = await shell.openPath(extractedPath);
    if (openResult) {
      throw new Error(openResult);
    }
  });

  handle('archive:startDrag', async (event, archivePath: string, itemPaths: string[], password?: string) => {
    const dragPaths = await ArchiveWorkflowService.extractItemsForDrag(archivePath, itemPaths, password);
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) {
      throw new Error('Could not access the current application window.');
    }

    let dragIcon = await app.getFileIcon(dragPaths[0], { size: 'normal' }).catch(() => fallbackDragIcon());
    if (dragIcon.isEmpty()) {
      dragIcon = fallbackDragIcon();
    }

    window.webContents.startDrag({
      file: dragPaths[0],
      files: dragPaths,
      icon: dragIcon,
    });
  });

  handle('archive:rezip', async (_event, archivePath: string, format: string, level: number) => {
    const outputPath = await ArchiveWorkflowService.recompressArchive(
      archivePath,
      toServiceFormat(format),
      level
    );
    RecentArchiveStore.recordOpen(outputPath);
    return outputPath;
  });

  handle('archive:repair', async (_event, archivePath: string) => {
    const result = await ArchiveWorkflowService.repairArchive(archivePath);
    RecentArchiveStore.recordOpen(result.outputPath);
    HealthStore.addMany([result.outputPath]);
    return result;
  });

  handle('archive:lock', async (_event, archivePath: string) => {
    await ArchiveWorkflowService.lockArchive(archivePath);
  });

  handle('archive:split', async (_event, archivePath: string, splitSizeBytes: number) => {
    return SplitArchiveService.split(archivePath, splitSizeBytes);
  });

  handle('archive:joinSplit', async (_event, partPath: string) => {
    return SplitArchiveService.join(partPath);
  });

  handle('archive:createSfx', async (_event, archivePath: string, title?: string) => {
    const outputPath = await SfxService.createSfx(archivePath, title);
    RecentArchiveStore.recordOpen(outputPath);
    return outputPath;
  });

  // ──────────────────────────────────────────────────────────
  //  Hash / Checksum
  // ──────────────────────────────────────────────────────────

  handle('hash:compute', async (_event, filePaths: string[], algorithms: string[]) => {
    return HashService.computeHashes(filePaths, algorithms);
  });

  // ──────────────────────────────────────────────────────────
  //  Archive Diff
  // ──────────────────────────────────────────────────────────

  handle('diff:compare', async (_event, leftPath: string, rightPath: string) => {
    return DiffService.diff(leftPath, rightPath);
  });

  // ──────────────────────────────────────────────────────────
  //  Benchmark
  // ──────────────────────────────────────────────────────────

  handle('benchmark:getSystemInfo', () => {
    return BenchmarkService.getSystemInfo();
  });

  handle('benchmark:run', async (event, options: {
    formats: Array<'zip' | 'tarGz' | 'tarBz2' | 'tarXz'>;
    levels?: number[];
    dataSizeMB: number;
  }) => {
    return BenchmarkService.runSuite({
      formats: options.formats,
      levels: options.levels ?? [1, 5, 9],
      dataSizeBytes: Math.max(1, Math.round(options.dataSizeMB * 1_048_576)),
      onProgress(currentTest: string) {
        event.sender.send('benchmark:progress', { currentTest });
      },
    });
  });

  // ──────────────────────────────────────────────────────────
  //  Batch operations
  // ──────────────────────────────────────────────────────────

  handle('batch:run', async (_event, operation: 'test' | 'extract' | 'delete', archives: string[], destination?: string) => {
    await ArchiveWorkflowService.runBatchOperation(operation, archives, destination);
  });

  // ──────────────────────────────────────────────────────────
  //  Presets
  // ──────────────────────────────────────────────────────────

  handle('presets:getAll', () => {
    return PresetStore.getAll();
  });

  handle('presets:add', (_event, preset: CompressionPreset) => {
    PresetStore.add(preset);
  });

  handle('presets:update', (_event, preset: CompressionPreset) => {
    PresetStore.update(preset);
  });

  handle('presets:delete', (_event, id: string) => {
    PresetStore.delete(id);
  });

  handle('presets:resetDefaults', () => {
    PresetStore.resetToDefaults();
    return PresetStore.getAll();
  });

  // ──────────────────────────────────────────────────────────
  //  Update service
  // ──────────────────────────────────────────────────────────

  registerUpdateHandlers(handle, AutoUpdateService);

  // ──────────────────────────────────────────────────────────
  //  Watch Folders
  // ──────────────────────────────────────────────────────────

  handle('watch:getRules', () => {
    return WatchFolderService.getRules().map(toRendererWatchRule);
  });

  handle('watch:addRule', (_event, inputRule) => {
    const rule = toServiceWatchRule(inputRule);
    WatchFolderService.addRule(rule);
    return toRendererWatchRule(rule);
  });

  handle('watch:deleteRule', (_event, ruleId: string) => {
    WatchFolderService.deleteRule(ruleId);
  });

  handle('watch:toggleRule', (_event, ruleId: string, enabled?: boolean) => {
    const existing = WatchFolderService.getRules().find((rule) => rule.id === ruleId);
    if (!existing) return null;

    if (typeof enabled !== 'boolean' || existing.isEnabled !== enabled) {
      WatchFolderService.toggleRule(ruleId);
    }

    return toRendererWatchRule(
      WatchFolderService.getRules().find((rule) => rule.id === ruleId) ?? existing
    );
  });

  handle('watch:updateRule', (_event, inputRule) => {
    const rule = toServiceWatchRule(inputRule);
    WatchFolderService.updateRule(rule);
    return toRendererWatchRule(rule);
  });

  handle('watch:getActivity', () => {
    return WatchFolderService.recentActivity.map(toRendererWatchActivity);
  });

  // ──────────────────────────────────────────────────────────
  //  Recent archives / history
  // ──────────────────────────────────────────────────────────

  handle('history:get', () => {
    return RecentArchiveStore.getAll();
  });

  handle('history:remove', (_event, archivePath: string) => {
    RecentArchiveStore.remove(archivePath);
    return RecentArchiveStore.getAll();
  });

  handle('history:clear', () => {
    RecentArchiveStore.clear();
    return [];
  });

  handle('history:getTimeline', async (_event, archivePath: string) => {
    return ArchiveVersionService.findVersions(archivePath);
  });

  // ──────────────────────────────────────────────────────────
  //  Preferences
  // ──────────────────────────────────────────────────────────

  handle('preferences:get', () => {
    return PreferencesStore.get();
  });

  handle('preferences:save', (_event, prefs: Record<string, unknown>) => {
    const saved = PreferencesStore.save(prefs);
    if ('theme' in prefs) applyThemePreference(saved.theme);
    return saved;
  });

  // ──────────────────────────────────────────────────────────
  //  Health dashboard
  // ──────────────────────────────────────────────────────────

  handle('health:getEntries', () => {
    return HealthStore.getAll(RecentArchiveStore.getAll());
  });

  handle('health:addEntries', (_event, archivePaths: string[]) => {
    return HealthStore.addMany(archivePaths);
  });

  handle('health:removeEntry', (_event, archivePath: string) => {
    return HealthStore.remove(archivePath);
  });

  handle('health:toggleEntry', (_event, archivePath: string, enabled?: boolean) => {
    return HealthStore.toggle(archivePath, enabled);
  });

  handle('health:checkOne', async (_event, archivePath: string) => {
    return checkHealthEntry(archivePath);
  });

  handle('health:checkAll', async () => {
    const entries = HealthStore.getAll(RecentArchiveStore.getAll()).filter((entry) => entry.enabled);
    await Promise.all(entries.map((entry) => checkHealthEntry(entry.path)));
    return HealthStore.getAll();
  });

  handle('health:recompressEntry', async (_event, archivePath: string, format: string, level: number) => {
    const outputPath = await ArchiveWorkflowService.recompressArchive(
      archivePath,
      toServiceFormat(format),
      level
    );
    RecentArchiveStore.recordOpen(outputPath);
    HealthStore.addMany([outputPath]);
    return outputPath;
  });

  // ──────────────────────────────────────────────────────────
  //  Dialog helpers
  // ──────────────────────────────────────────────────────────

  handle('dialog:openFile', async (_event, options?: Electron.OpenDialogOptions) => {
    const win = BrowserWindow.getFocusedWindow();
    const defaultOptions: Electron.OpenDialogOptions = {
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
      ...options,
    };
    if (win) {
      return dialog.showOpenDialog(win, defaultOptions);
    }
    return dialog.showOpenDialog(defaultOptions);
  });

  handle('dialog:openDirectory', async () => {
    const win = BrowserWindow.getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
    };
    if (win) {
      return dialog.showOpenDialog(win, options);
    }
    return dialog.showOpenDialog(options);
  });

  handle('dialog:saveFile', async (_event, options?: Electron.SaveDialogOptions) => {
    const win = BrowserWindow.getFocusedWindow();
    const defaultOptions: Electron.SaveDialogOptions = {
      filters: [
        { name: 'ZIP', extensions: ['zip'] },
        { name: '7Z', extensions: ['7z'] },
        { name: 'TAR.GZ', extensions: ['tar.gz'] },
        { name: 'TAR.BZ2', extensions: ['tar.bz2'] },
        { name: 'TAR.XZ', extensions: ['tar.xz'] },
        { name: 'TAR', extensions: ['tar'] },
        { name: 'RAR', extensions: ['rar'] },
        { name: 'All Files', extensions: ['*'] },
      ],
      ...options,
    };
    if (win) {
      return dialog.showSaveDialog(win, defaultOptions);
    }
    return dialog.showSaveDialog(defaultOptions);
  });

  // ──────────────────────────────────────────────────────────
  //  Shell operations
  // ──────────────────────────────────────────────────────────

  handle('shell:showInFolder', (_event, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  handle('shell:openInTerminal', async (_event, filePath: string) => {
    openTerminal(filePath);
  });

  handle('filesystem:pathExists', async (_event, targetPath: string) => {
    try {
      await fs.promises.access(targetPath);
      return true;
    } catch {
      return false;
    }
  });

  // ──────────────────────────────────────────────────────────
  //  App info
  // ──────────────────────────────────────────────────────────

  handle('app:getVersion', () => {
    return app.getVersion();
  });

  handle('app:getPlatform', () => {
    return process.platform;
  });

  handle('app:setAsDefaultArchiveHandler', async () => {
    return DefaultArchiveHandlerService.setAsDefault();
  });

  // ──────────────────────────────────────────────────────────
  //  External tools
  // ──────────────────────────────────────────────────────────

  handle('tools:status', () => {
    return ArchiveWorkflowService.getToolStatus();
  });

  handle('tools:install', async (_event, name: string) => {
    const message = await ToolInstallService.install(name);
    return {
      message,
      status: ArchiveWorkflowService.getToolStatus(),
    };
  });
}

// ──────────────────────────────────────────────────────────
//  Long-running operations: progress + cancel
// ──────────────────────────────────────────────────────────

const activeOperations = new Map<number, Set<AbortController>>();

async function runTrackedOperation<T>(
  event: IpcMainInvokeEvent,
  label: string,
  fn: () => Promise<T>
): Promise<T> {
  const sender = event.sender;
  const senderId = sender.id;
  const controller = new AbortController();
  const operations = activeOperations.get(senderId) ?? new Set<AbortController>();
  operations.add(controller);
  activeOperations.set(senderId, operations);

  // percent < 0 means indeterminate (tool gives no progress output).
  const sendProgress = (percent: number, message: string) => {
    if (!sender.isDestroyed()) {
      sender.send('progress', { percent, message });
    }
  };
  sendProgress(-1, `${label}...`);

  try {
    return await runWithOperation(
      {
        signal: controller.signal,
        onProgress: (percent) => sendProgress(percent, `${label}... ${percent}%`),
      },
      fn
    );
  } finally {
    operations.delete(controller);
    if (operations.size === 0) {
      activeOperations.delete(senderId);
    }
  }
}

function cancelOperations(senderId: number): number {
  const operations = activeOperations.get(senderId);
  if (!operations) return 0;
  const count = operations.size;
  for (const controller of operations) {
    controller.abort();
  }
  return count;
}

function showMessageBox(window: BrowserWindow | null, options: Electron.MessageBoxOptions) {
  return window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options);
}

/**
 * Post-extract actions run in main on paths main just used, so the renderer
 * never needs a generic open/delete capability.
 */
async function handlePostExtract(event: IpcMainInvokeEvent, archivePath: string, options: ExtractOptions) {
  const prefs = PreferencesStore.get();
  const window = BrowserWindow.fromWebContents(event.sender);

  if (prefs.openAfterExtract) {
    try {
      const destination = path.resolve(options.destination);
      if (fs.statSync(destination).isDirectory() && !isLaunchablePath(destination)) {
        await shell.openPath(destination);
      } else {
        shell.showItemInFolder(destination);
      }
    } catch {
      // Destination vanished; nothing to open.
    }
  }

  // Only offer to delete after a full extraction, and only with a native confirm.
  if (prefs.deleteArchiveAfterExtraction && !options.selectedPaths?.length && detectFormat(archivePath)) {
    const choice = await showMessageBox(window, {
      type: 'warning',
      message: `Move "${path.basename(archivePath)}" to the Trash?`,
      detail: 'Extraction finished. Your preferences say to delete the archive afterwards. You can restore it from the Trash.',
      buttons: ['Move to Trash', 'Keep Archive'],
      defaultId: 1,
      cancelId: 1,
    });
    if (choice.response === 0) {
      await shell.trashItem(path.resolve(archivePath));
    }
  }
}

function toRendererArchiveItem(item: ServiceArchiveItem) {
  const ratio =
    item.size > 0 && item.compressedSize > 0
      ? Math.round((1 - item.compressedSize / item.size) * 100)
      : 0;

  return {
    id: item.path,
    name: item.name,
    path: item.path,
    size: item.size,
    compressedSize: item.compressedSize,
    modified: item.modificationDate ?? '',
    isDirectory: item.isDirectory,
    isEncrypted: false,
    ratio,
    crc: item.crc ?? '',
    method: item.compressionMethod ?? '',
  };
}

function buildArchiveInfo(archivePath: string, items: ServiceArchiveItem[], comment = '') {
  const files = items.filter((item) => !item.isDirectory);
  const folders = items.filter((item) => item.isDirectory);
  const format = detectFormat(archivePath);

  return {
    path: archivePath,
    format: format ? FORMAT_DISPLAY_NAMES[format] : path.extname(archivePath).replace('.', '').toUpperCase(),
    totalFiles: files.length,
    totalFolders: folders.length,
    totalSize: files.reduce((sum, item) => sum + item.size, 0),
    compressedSize: files.reduce((sum, item) => sum + item.compressedSize, 0),
    isEncrypted: false,
    comment,
  };
}

function toRendererWatchRule(rule: WatchRule) {
  return {
    id: rule.id,
    folder: rule.folderPath,
    format: fromServiceFormat(rule.outputFormat),
    compressionLevel: rule.compressionLevel,
    destination: rule.destinationPath ?? '',
    enabled: rule.isEnabled,
  };
}

function toServiceWatchRule(inputRule: {
  id?: string;
  folder: string;
  format: string;
  compressionLevel: number;
  destination?: string;
  enabled: boolean;
}): WatchRule {
  return {
    id: inputRule.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    folderPath: inputRule.folder,
    outputFormat: toServiceFormat(inputRule.format),
    compressionLevel: inputRule.compressionLevel,
    destinationPath: inputRule.destination || undefined,
    isEnabled: inputRule.enabled,
  };
}

function toRendererWatchActivity(activity: WatchActivity) {
  return {
    timestamp: activity.timestamp,
    file: activity.folderName,
    action: 'Auto compress',
    result:
      activity.status === 'success'
        ? 'Success'
        : activity.status === 'failure'
          ? activity.errorMessage || 'Failed'
          : 'Running',
  };
}

function toServiceFormat(format: string): WatchRule['outputFormat'] {
  switch (format) {
    case '7z':
      return 'sevenZip';
    case 'tar.gz':
      return 'tarGz';
    case 'tar.bz2':
      return 'tarBz2';
    case 'tar.xz':
      return 'tarXz';
    case 'tar.zst':
      return 'tarZst';
    default:
      return format as WatchRule['outputFormat'];
  }
}

function fromServiceFormat(format: string) {
  switch (format) {
    case 'sevenZip':
      return '7z';
    case 'tarGz':
      return 'tar.gz';
    case 'tarBz2':
      return 'tar.bz2';
    case 'tarXz':
      return 'tar.xz';
    case 'tarZst':
      return 'tar.zst';
    default:
      return format;
  }
}

function openTerminal(filePath: string): void {
  const targetDirectory = fs.statSync(filePath).isDirectory()
    ? filePath
    : path.dirname(filePath);

  if (process.platform === 'darwin') {
    const proc = require('child_process').spawn('/usr/bin/open', ['-a', 'Terminal', targetDirectory], {
      detached: true,
      stdio: 'ignore',
    });
    proc.unref();
    return;
  }

  if (process.platform === 'win32') {
    const proc = require('child_process').spawn('powershell.exe', [
      '-NoExit',
      '-Command',
      `Set-Location -LiteralPath '${escapePowerShell(targetDirectory)}'`,
    ], {
      detached: true,
      stdio: 'ignore',
    });
    proc.unref();
    return;
  }

  const candidates: Array<{ command: string; args: string[] }> = [
    { command: 'x-terminal-emulator', args: ['--working-directory', targetDirectory] },
    { command: 'gnome-terminal', args: ['--working-directory', targetDirectory] },
    { command: 'konsole', args: ['--workdir', targetDirectory] },
    { command: 'xfce4-terminal', args: ['--working-directory', targetDirectory] },
    { command: 'alacritty', args: ['--working-directory', targetDirectory] },
    { command: 'kitty', args: ['--directory', targetDirectory] },
  ];

  for (const candidate of candidates) {
    const executable = findTool(candidate.command) ?? candidate.command;
    if (!findTool(candidate.command) && candidate.command !== 'x-terminal-emulator') {
      continue;
    }
    const proc = require('child_process').spawn(executable, candidate.args, {
      detached: true,
      stdio: 'ignore',
    });
    proc.unref();
    return;
  }

  throw new Error('No supported terminal application was found.');
}

function escapePowerShell(value: string): string {
  return value.replace(/'/g, "''");
}

function fallbackDragIcon() {
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5MzdQAAAAASUVORK5CYII='
  );
}

async function checkHealthEntry(archivePath: string) {
  try {
    const result = await ArchiveService.test(archivePath);
    const nextEntry = {
      path: archivePath,
      name: path.basename(archivePath),
      status: result.success ? ('ok' as const) : ('failed' as const),
      enabled: HealthStore.getAll().find((entry) => entry.path === archivePath)?.enabled ?? true,
      lastChecked: new Date().toISOString(),
      message: result.success ? 'Integrity check passed' : firstLine(result.output),
    };
    HealthStore.update(archivePath, nextEntry);
    return nextEntry;
  } catch (error) {
    const nextEntry = {
      path: archivePath,
      name: path.basename(archivePath),
      status: 'failed' as const,
      enabled: HealthStore.getAll().find((entry) => entry.path === archivePath)?.enabled ?? true,
      lastChecked: new Date().toISOString(),
      message: error instanceof Error ? error.message : String(error),
    };
    HealthStore.update(archivePath, nextEntry);
    return nextEntry;
  }
}

function firstLine(text: string): string {
  return text.split('\n').map((line) => line.trim()).find(Boolean) ?? 'Check failed';
}
