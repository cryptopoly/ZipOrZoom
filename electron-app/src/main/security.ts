import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';

/**
 * Pure helpers for IPC sender / navigation checks and launchable-file detection.
 * No Electron imports so they can be unit tested with plain Node.
 */

export interface AppUrlConfig {
  isDev: boolean;
  devServerURL: string;
  /** Absolute path of the packaged renderer index.html. */
  indexFilePath: string;
}

/** True when `url` is the app's own page (dev server origin, or the packaged index.html). */
export function isTrustedAppUrl(url: string | undefined | null, config: AppUrlConfig): boolean {
  if (!url) return false;

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return false;
  }

  if (config.isDev) {
    try {
      return target.origin === new URL(config.devServerURL).origin;
    } catch {
      return false;
    }
  }

  if (target.protocol !== 'file:' || (target.host !== '' && target.host !== 'localhost')) {
    return false;
  }
  const expected = pathToFileURL(path.resolve(config.indexFilePath));
  return decodeURIComponent(target.pathname) === decodeURIComponent(expected.pathname);
}

const LAUNCHABLE_EXTENSIONS = new Set([
  // Requested set
  '.app', '.command', '.sh', '.exe', '.bat', '.cmd', '.msi', '.scr', '.jar',
  '.pkg', '.dmg', '.terminal', '.desktop',
  // Other types the OS will run or hand to an interpreter on open
  '.com', '.ps1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh', '.hta', '.lnk',
  '.url', '.cpl', '.msc', '.reg', '.tool', '.workflow', '.action', '.scpt',
  '.applescript', '.webloc', '.inetloc', '.fileloc', '.mpkg', '.appimage', '.run',
]);

/** True when opening this path could execute code (by extension or exec bit). */
export function isLaunchablePath(filePath: string): boolean {
  // Check every path segment so `Foo.app/Contents/...` and `x.sh/` are caught too.
  const segments = filePath.split(/[\\/]+/).filter(Boolean);
  for (const segment of segments) {
    if (LAUNCHABLE_EXTENSIONS.has(path.extname(segment).toLowerCase())) {
      return true;
    }
  }

  if (process.platform === 'win32') {
    return false;
  }

  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && (stat.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}
