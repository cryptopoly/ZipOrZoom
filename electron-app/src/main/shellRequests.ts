import * as fs from 'fs';
import * as path from 'path';
import { detectFormat } from './services/types';

/**
 * `ziporzoom://<action>?path=<abs>&path=...` requests, sent by the macOS
 * Finder extension. Any web page or app can open such a URL, so a request
 * only names existing local files; it never carries options or commands, and
 * the app asks the user before compressing or extracting.
 */
export type ShellAction = 'compress' | 'extract' | 'open';

export interface ShellRequest {
  action: ShellAction;
  paths: string[];
}

export const SHELL_URL_SCHEME = 'ziporzoom';
const MAX_URL_LENGTH = 512 * 1024;
const MAX_PATHS = 1000;

export function parseShellRequestUrl(rawUrl: string): ShellRequest | null {
  if (typeof rawUrl !== 'string' || rawUrl.length > MAX_URL_LENGTH) return null;

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${SHELL_URL_SCHEME}:`) return null;

  const action = url.hostname;
  if (action !== 'compress' && action !== 'extract' && action !== 'open') return null;
  if (url.pathname !== '' && url.pathname !== '/') return null;

  const rawPaths = url.searchParams.getAll('path');
  if (rawPaths.length === 0 || rawPaths.length > MAX_PATHS) return null;

  const paths: string[] = [];
  for (const rawPath of rawPaths) {
    const checked = checkPath(rawPath, action);
    if (!checked) return null;
    if (!paths.includes(checked)) paths.push(checked);
  }
  return { action, paths };
}

function checkPath(rawPath: string, action: ShellAction): string | null {
  if (!rawPath || rawPath.includes('\0') || !path.posix.isAbsolute(rawPath)) return null;
  const trimmed = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
  if (path.posix.normalize(trimmed) !== trimmed) return null;  // rejects "..", "//" and "/./"

  let stats: fs.Stats;
  try {
    stats = fs.statSync(trimmed);
  } catch {
    return null;
  }
  if (action === 'compress') {
    return stats.isFile() || stats.isDirectory() ? trimmed : null;
  }
  return stats.isFile() && detectFormat(trimmed) ? trimmed : null;
}

/** `<folder>/<archive name without archive extensions>`, numbered if taken. */
export function extractHereDestination(archivePath: string, exists: (p: string) => boolean = fs.existsSync): string {
  const folder = path.dirname(archivePath);
  const name = path.basename(archivePath);
  const stem = name.replace(/\.(tar\.(gz|bz2|xz|zst|br|lz4)|tgz|tbz2?|txz|tzst|zip|rar|7z|tar|gz|bz2|xz|zst|br|lz4)$/i, '') || name;
  let candidate = path.join(folder, stem);
  for (let n = 2; exists(candidate); n += 1) {
    candidate = path.join(folder, `${stem} ${n}`);
  }
  return candidate;
}

/** Text for the confirmation dialog: the first few paths, then a count. */
export function describePaths(paths: string[], limit = 8): string {
  const shown = paths.slice(0, limit).join('\n');
  return paths.length > limit ? `${shown}\n…and ${paths.length - limit} more` : shown;
}
