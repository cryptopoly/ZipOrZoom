import { app, BrowserWindow, Menu, dialog, shell, session } from 'electron';
import * as path from 'path';
import { registerIpcHandlers } from './ipc';
import { WatchFolderService } from './services/watchFolderService';
import { ArchiveWorkflowService } from './services/archiveWorkflowService';
import { killAllChildren } from './services/processRunner';
import { AutoUpdateService } from './services/autoUpdateService';
import { PreferencesStore } from './services/preferencesStore';
import { isTrustedAppUrl, type AppUrlConfig } from './security';

let mainWindow: BrowserWindow | null = null;
const pendingOpenPaths: string[] = [];

const isDev = !app.isPackaged;
const devServerURL = process.env['VITE_DEV_SERVER_URL'] ?? 'http://localhost:5173';
const indexFilePath = path.join(__dirname, '..', 'renderer', 'index.html');
const appUrls: AppUrlConfig = { isDev, devServerURL, indexFilePath };

app.enableSandbox();

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1024,
    height: 700,
    minWidth: 640,
    minHeight: 480,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#1e1e1e',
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
});
