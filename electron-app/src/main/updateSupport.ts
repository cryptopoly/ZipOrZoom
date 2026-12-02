/**
 * Pure helpers for the auto-updater. No Electron imports so they can be unit tested with plain Node.
 */

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'
  | 'unsupported';

/** The only update data the renderer ever sees. It never sends any of this back. */
export interface UpdateStatus {
  state: UpdateState;
  version?: string;
  releaseNotes?: string;
  percent?: number;
  message?: string;
}

export interface UpdateEnvironment {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  env: Record<string, string | undefined>;
}

export type UpdateSupport = { supported: true } | { supported: false; reason: string };

/**
 * Whether electron-updater can update this install in place.
 * macOS (zip), Windows NSIS and Linux AppImage are supported. Windows portable and
 * Linux .deb installs are not: they are updated by downloading a new build or via the package manager.
 */
export function getUpdateSupport({ platform, isPackaged, env }: UpdateEnvironment): UpdateSupport {
  if (!isPackaged) {
    return { supported: false, reason: 'Updates are disabled in development builds.' };
  }

  if (platform === 'darwin') {
    return { supported: true };
  }

  if (platform === 'win32') {
    if (env['PORTABLE_EXECUTABLE_FILE']) {
      return {
        supported: false,
        reason: 'The portable version cannot update itself. Download the latest release from GitHub.',
      };
    }
    return { supported: true };
  }

  if (platform === 'linux') {
    if (env['APPIMAGE']) {
      return { supported: true };
    }
    return {
      supported: false,
      reason: 'This install was not run from an AppImage. Update ZipOrZoom through your package manager.',
    };
  }

  return { supported: false, reason: 'Automatic updates are not available on this platform.' };
}

/** electron-updater gives release notes as HTML, a string, or a list per version. Turn them into plain text. */
export function releaseNotesToText(
  notes: string | Array<{ version: string; note: string | null }> | null | undefined
): string | undefined {
  if (!notes) return undefined;
  const raw = Array.isArray(notes)
    ? notes.map((entry) => entry.note ?? '').filter(Boolean).join('\n\n')
    : notes;
  const text = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text || undefined;
}

export interface UpdateController {
  getStatus(): UpdateStatus;
  check(): Promise<UpdateStatus>;
  download(): Promise<UpdateStatus>;
  install(): UpdateStatus;
}

type HandleFn = (channel: string, listener: (...args: any[]) => unknown) => void;

/**
 * Register the update IPC channels. Handlers take no input from the renderer:
 * any arguments sent (URLs, manifests, options) are ignored.
 */
export function registerUpdateHandlers(handle: HandleFn, controller: UpdateController): void {
  handle('update:getStatus', () => controller.getStatus());
  handle('update:check', () => controller.check());
  handle('update:download', () => controller.download());
  handle('update:install', () => controller.install());
}
