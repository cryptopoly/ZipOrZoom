import { app, BrowserWindow, Menu, dialog, shell, session } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { registerIpcHandlers } from './ipc';
import { WatchFolderService } from './services/watchFolderService';
import { ArchiveWorkflowService } from './services/archiveWorkflowService';
import { killAllChildren } from './services/processRunner';
import { AutoUpdateService } from './services/autoUpdateService';
import { PreferencesStore } from './services/preferencesStore';
import { isTrustedAppUrl, type AppUrlConfig } from './security';
import { applyThemePreference, watchSystemTheme, windowBackgroundColor } from './theme';
import { ArchiveService } from './services/archiveService';
import {
  describePaths,
  extractHereDestination,
  parseShellRequestUrl,
  type ShellRequest,
} from './shellRequests';

let mainWindow: BrowserWindow | null = null;
const pendingOpenPaths: string[] = [];
const pendingShellRequests: ShellRequest[] = [];
let shellRequestRunning = false;

const isDev = !app.isPackaged;
const devServerURL = process.env['VITE_DEV_SERVER_URL'] ?? 'http://localhost:5173';
const indexFilePath = path.join(__dirname, '..', 'renderer', 'index.html');
const appUrls: AppUrlConfig = { isDev, devServerURL, indexFilePath };

app.enableSandbox();

function createWindow(): void {
  applyThemePreference(PreferencesStore.get().theme);
  watchSystemTheme();
  mainWindow = new BrowserWindow({
    width: 1024,
    height: 700,
    minWidth: 640,
    minHeight: 480,
    // Inset traffic lights on macOS; the renderer pads its toolbar to clear them.
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' as const } : {}),
    backgroundColor: windowBackgroundColor(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Show window when ready to prevent visual flash
  mainWindow.on('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedAppNavigation(url)) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    flushPendingOpenPaths();
    void flushPendingShellRequests();
  });

  if (isDev) {
    // Load Vite dev server
    mainWindow.loadURL(devServerURL);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    // Load built files
    mainWindow.loadFile(indexFilePath);
  }
}

function queueOpenPath(filePath: string): void {
  if (!filePath) return;

  const resolvedPath = path.resolve(filePath);
  if (pendingOpenPaths.includes(resolvedPath)) {
    return;
  }

  pendingOpenPaths.push(resolvedPath);
  flushPendingOpenPaths();
}

function flushPendingOpenPaths(): void {
  if (!mainWindow || mainWindow.webContents.isLoadingMainFrame()) {
    return;
  }

  while (pendingOpenPaths.length > 0) {
    const nextPath = pendingOpenPaths.shift();
    if (nextPath) {
      mainWindow.webContents.send('file-opened', nextPath);
    }
  }
}

// ──────────────────────────────────────────────────────────
//  Finder extension requests (ziporzoom:// URLs)
// ──────────────────────────────────────────────────────────

async function flushPendingShellRequests(): Promise<void> {
  if (shellRequestRunning || !mainWindow || mainWindow.webContents.isLoadingMainFrame()) {
    return;
  }
  shellRequestRunning = true;
  try {
    while (pendingShellRequests.length > 0 && mainWindow) {
      const request = pendingShellRequests.shift();
      if (request) {
        await handleShellRequest(mainWindow, request);
      }
    }
  } finally {
    shellRequestRunning = false;
  }
}

async function confirmShellRequest(window: BrowserWindow, message: string, button: string, paths: string[]): Promise<boolean> {
  window.show();
  const { response } = await dialog.showMessageBox(window, {
    type: 'question',
    buttons: [button, 'Cancel'],
    defaultId: 0,
    cancelId: 1,
    message,
    detail: `${describePaths(paths)}\n\nThis request came from the Finder menu or another app. Continue only if you asked for it.`,
  });
  return response === 0;
}

async function handleShellRequest(window: BrowserWindow, request: ShellRequest): Promise<void> {
  const count = request.paths.length;
  switch (request.action) {
    case 'open':
      request.paths.forEach(queueOpenPath);
      return;

    case 'compress': {
      const ok = await confirmShellRequest(
        window,
        `Compress ${count === 1 ? `"${path.basename(request.paths[0])}"` : `${count} items`} with ZipOrZoom?`,
        'Choose Options…',
        request.paths,
      );
      if (!ok) return;
      // The New Archive dialog is the next step; nothing is written until the user creates the archive.
      window.webContents.send('menu:newArchive', {
        files: request.paths,
        destination: path.dirname(request.paths[0]),
        archiveName: count === 1 ? path.basename(request.paths[0]).replace(/\.[^.]+$/, '') || 'Archive' : 'Archive',
      });
      return;
    }

    case 'extract': {
      const ok = await confirmShellRequest(
        window,
        `Extract ${count === 1 ? `"${path.basename(request.paths[0])}"` : `${count} archives`} next to ${count === 1 ? 'it' : 'each archive'}?`,
        'Extract',
        request.paths,
      );
      if (!ok) return;
      await extractHere(window, request.paths);
      return;
    }
  }
}

/** Extracts each archive into a new folder beside it; never overwrites. */
async function extractHere(window: BrowserWindow, archives: string[]): Promise<void> {
  const failures: string[] = [];
  window.setProgressBar(2);  // indeterminate
  try {
    for (const archive of archives) {
      const destination = extractHereDestination(archive);
      try {
        fs.mkdirSync(destination, { recursive: true });
        await ArchiveService.extract(archive, { destination, overwriteExisting: false, preservePermissions: true });
      } catch (error) {
        try {
          fs.rmdirSync(destination);  // only succeeds if nothing was extracted
        } catch {
          // keep partial output for the user to inspect
        }
        failures.push(`${path.basename(archive)}: ${error instanceof Error ? error.message : String(error)}`);
        queueOpenPath(archive);  // the app can ask for a password or show details
      }
    }
  } finally {
    window.setProgressBar(-1);
  }
  if (failures.length > 0) {
    await dialog.showMessageBox(window, {
      type: 'warning',
      message: failures.length === 1 ? 'Could not extract the archive.' : `Could not extract ${failures.length} archives.`,
      detail: failures.join('\n'),
    });
  }
}

function buildMenu(): void {
  const isMac = process.platform === 'darwin';

  const template: Electron.MenuItemConstructorOptions[] = [
    // App menu (macOS only)
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' as const },
        { type: 'separator' as const },
        { role: 'services' as const },
        { type: 'separator' as const },
        { role: 'hide' as const },
        { role: 'hideOthers' as const },
        { role: 'unhide' as const },
        { type: 'separator' as const },
        { role: 'quit' as const },
      ],
    }] : []),

    // File menu
    {
      label: 'File',
      submenu: [
        {
          label: 'New Archive...',
          accelerator: 'CmdOrCtrl+N',
          click: () => {
            mainWindow?.webContents.send('menu:newArchive');
          },
        },
        {
          label: 'Open...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            if (!mainWindow) return;
            const result = await dialog.showOpenDialog(mainWindow, {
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
            });
            if (!result.canceled && result.filePaths.length > 0) {
              mainWindow?.webContents.send('menu:openFile', result.filePaths[0]);
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Close Archive',
          accelerator: 'CmdOrCtrl+W',
          click: () => mainWindow?.webContents.send('menu:closeArchive'),
        },
        {
          label: 'Recent Archives...',
          click: () => mainWindow?.webContents.send('menu:recentArchives'),
        },
        {
          label: 'Reveal in File Manager',
          accelerator: 'Shift+CmdOrCtrl+R',
          click: () => mainWindow?.webContents.send('menu:revealArchive'),
        },
        {
          label: 'Open in Terminal',
          click: () => mainWindow?.webContents.send('menu:openInTerminal'),
        },
        { type: 'separator' },
        {
          label: 'Preferences',
          accelerator: 'CmdOrCtrl+,',
          click: () => mainWindow?.webContents.send('menu:preferences'),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },

    // Edit menu
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'delete' },
        { type: 'separator' },
        { role: 'selectAll' },
      ],
    },

    // Commands menu
    {
      label: 'Commands',
      submenu: [
        {
          label: 'Add Files to Current Archive...',
          accelerator: 'Shift+CmdOrCtrl+A',
          click: () => mainWindow?.webContents.send('menu:addToCurrentArchive'),
        },
        {
          label: 'Extract...',
          accelerator: 'CmdOrCtrl+E',
          click: () => mainWindow?.webContents.send('menu:extract'),
        },
        {
          label: 'Test Archive',
          accelerator: 'CmdOrCtrl+T',
          click: () => mainWindow?.webContents.send('menu:testArchive'),
        },
        { type: 'separator' },
        {
          label: 'Find in Archive...',
          accelerator: 'CmdOrCtrl+F',
          click: () => mainWindow?.webContents.send('menu:findInArchive'),
        },
        {
          label: 'Archive Information',
          accelerator: 'Shift+CmdOrCtrl+I',
          click: () => mainWindow?.webContents.send('menu:archiveInfo'),
        },
        {
          label: 'Flat View',
          click: () => mainWindow?.webContents.send('menu:toggleFlatView'),
        },
      ],
    },

    // Tools menu
    {
      label: 'Tools',
      submenu: [
        {
          label: 'Benchmark',
          click: () => mainWindow?.webContents.send('menu:benchmark'),
        },
        {
          label: 'Hash / Checksum...',
          click: () => mainWindow?.webContents.send('menu:hash'),
        },
        {
          label: 'Repair Archive...',
          click: () => mainWindow?.webContents.send('menu:repair'),
        },
        {
          label: 'Archive Comment...',
          click: () => mainWindow?.webContents.send('menu:comment'),
        },
        {
          label: 'Lock Archive',
          click: () => mainWindow?.webContents.send('menu:lock'),
        },
        {
          label: 'Create SFX Archive...',
          click: () => mainWindow?.webContents.send('menu:sfx'),
        },
        {
          label: 'Split Archive...',
          click: () => mainWindow?.webContents.send('menu:split'),
        },
        {
          label: 'Compare Archives...',
          click: () => mainWindow?.webContents.send('menu:compare'),
        },
        {
          label: 'Archive Timeline...',
          click: () => mainWindow?.webContents.send('menu:timeline'),
        },
        { type: 'separator' },
        {
          label: 'Batch Operations...',
          click: () => mainWindow?.webContents.send('menu:batch'),
        },
        {
          label: 'Compression Presets...',
          click: () => mainWindow?.webContents.send('menu:presets'),
        },
        { type: 'separator' },
        {
          label: 'Watch Folders...',
          click: () => mainWindow?.webContents.send('menu:watchFolders'),
        },
        {
          label: 'Health Dashboard',
          click: () => mainWindow?.webContents.send('menu:health'),
        },
        {
          label: 'Recompress...',
          click: () => mainWindow?.webContents.send('menu:recompress'),
        },
      ],
    },

    // View menu
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        {
          label: 'Toggle Flat View',
          accelerator: 'Shift+CmdOrCtrl+L',
          click: () => mainWindow?.webContents.send('menu:toggleFlatView'),
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },

    // Window menu
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [
          { type: 'separator' as const },
          { role: 'front' as const },
        ] : [
          { role: 'close' as const },
        ]),
      ],
    },

    // Help menu
    {
      label: 'Help',
      submenu: [
        {
          label: 'Help Guide',
          accelerator: 'Shift+CmdOrCtrl+/',
          click: () => mainWindow?.webContents.send('menu:helpGuide'),
        },
        {
          label: 'Keyboard Shortcuts',
          accelerator: 'CmdOrCtrl+/',
          click: () => mainWindow?.webContents.send('menu:keyboardShortcuts'),
        },
        { type: 'separator' },
        {
          label: 'About ZipOrZoom',
          click: () => mainWindow?.webContents.send('menu:about'),
        },
        {
          label: 'Check for Updates...',
          click: () => mainWindow?.webContents.send('menu:checkForUpdates'),
        },
        { type: 'separator' },
        {
          label: 'Learn More',
          click: () => {
            shell.openExternal('https://github.com/ziporzoomthefiles');
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function isAllowedAppNavigation(targetURL: string): boolean {
  // Dev: the Vite origin. Production: only the packaged index.html.
  return isTrustedAppUrl(targetURL, appUrls);
}

function registerSecurityPolicies(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
  });

  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
}

// ──────────────────────────────────────────────────────────
//  App lifecycle
// ──────────────────────────────────────────────────────────

app.whenReady().then(() => {
  registerSecurityPolicies();
  registerIpcHandlers(appUrls);
  buildMenu();
  createWindow();
  flushPendingOpenPaths();
  void flushPendingShellRequests();
  AutoUpdateService.scheduleStartupCheck(PreferencesStore.get().autoCheckUpdates);

  app.on('activate', () => {
    // On macOS, re-create window when dock icon is clicked and no windows open
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('open-file', (event, filePath) => {
  event.preventDefault();

  if (!app.isReady()) {
    pendingOpenPaths.push(path.resolve(filePath));
    return;
  }

  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }

  queueOpenPath(filePath);
});

// Registered before ready so a URL that launches the app is not missed.
app.on('open-url', (event, url) => {
  event.preventDefault();
  const request = parseShellRequestUrl(url);
  if (!request) {
    console.warn('Ignored an invalid ziporzoom:// request.');
    return;
  }
  pendingShellRequests.push(request);
  if (!app.isReady()) {
    return;
  }
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
  void flushPendingShellRequests();
});

app.on('window-all-closed', () => {
  // On macOS, keep app running even when all windows are closed
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  WatchFolderService.stopAll();
  killAllChildren();
  ArchiveWorkflowService.cleanupTemporaryDragExports();
  ArchiveWorkflowService.cleanupTemporaryViews();
});
