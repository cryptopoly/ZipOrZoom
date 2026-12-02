import { app, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import {
  getUpdateSupport,
  releaseNotesToText,
  type UpdateController,
  type UpdateStatus,
} from '../updateSupport';

/**
 * Auto-update via electron-updater and GitHub releases (feed set by `publish` in electron-builder.yml).
 * The main process owns the whole flow; the renderer only asks to check, download or install
 * and receives `update:status` events.
 */

const STARTUP_CHECK_DELAY_MS = 15_000;

let status: UpdateStatus = { state: 'idle' };
let initialized = false;

function setStatus(next: UpdateStatus): UpdateStatus {
  status = next;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('update:status', status);
    }
  }
  return status;
}

function support() {
  return getUpdateSupport({ platform: process.platform, isPackaged: app.isPackaged, env: process.env });
}

function init(): boolean {
  const result = support();
  if (!result.supported) {
    setStatus({ state: 'unsupported', message: result.reason });
    return false;
  }
  if (initialized) return true;
  initialized = true;

  autoUpdater.autoDownload = false;
  // The dialog tells the user a downloaded update installs on restart or when they next quit.
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => setStatus({ state: 'checking' }));
  autoUpdater.on('update-available', (info) =>
    setStatus({ state: 'available', version: info.version, releaseNotes: releaseNotesToText(info.releaseNotes) })
  );
  autoUpdater.on('update-not-available', (info) =>
    setStatus({ state: 'not-available', version: info.version })
  );
  autoUpdater.on('download-progress', (progress) =>
    setStatus({ ...status, state: 'downloading', percent: Math.round(progress.percent) })
  );
  autoUpdater.on('update-downloaded', (info) =>
    setStatus({ state: 'downloaded', version: info.version, releaseNotes: releaseNotesToText(info.releaseNotes), percent: 100 })
  );
  autoUpdater.on('error', (error) =>
    setStatus({ state: 'error', message: error?.message || 'Update failed.' })
  );
  return true;
}

export const AutoUpdateService: UpdateController & { scheduleStartupCheck(enabled: boolean): void } = {
  getStatus() {
    if (status.state === 'idle') init();
    return status;
  },

  async check() {
    if (!init()) return status;
    // Do not restart the flow once an update is downloading or ready.
    if (status.state === 'downloading' || status.state === 'downloaded') return status;
    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      setStatus({ state: 'error', message: error instanceof Error ? error.message : 'Update check failed.' });
    }
    return status;
  },

  async download() {
    if (!init()) return status;
    if (status.state !== 'available') return status;
    setStatus({ ...status, state: 'downloading', percent: 0, message: undefined });
    try {
      await autoUpdater.downloadUpdate();
    } catch (error) {
      setStatus({ state: 'error', message: error instanceof Error ? error.message : 'Download failed.' });
    }
    return status;
  },

  install() {
    if (status.state !== 'downloaded') {
      throw new Error('No downloaded update is ready to install yet.');
    }
    // Defer so the IPC reply reaches the renderer before the app quits.
    setImmediate(() => autoUpdater.quitAndInstall());
    return status;
  },

  scheduleStartupCheck(enabled: boolean) {
    if (!enabled || !support().supported) return;
    setTimeout(() => {
      void AutoUpdateService.check();
    }, STARTUP_CHECK_DELAY_MS);
  },
};
