import type { ArchiveItem } from './types';

const MAX_ARCHIVE_ENTRY_PATH_BYTES = 4096;

function canonicalizeArchiveEntryPath(itemPath: string): string {
  return itemPath.replace(/\\/g, '/');
}

export function isSafeArchiveEntryPath(itemPath: string): boolean {
  if (!itemPath || itemPath.includes('\0')) {
    return false;
  }

  const normalized = canonicalizeArchiveEntryPath(itemPath);
  if (Buffer.byteLength(normalized, 'utf-8') > MAX_ARCHIVE_ENTRY_PATH_BYTES) {
    return false;
  }

  if (normalized.startsWith('/') || normalized.startsWith('//')) {
    return false;
  }

  if (/^[A-Za-z]:/.test(normalized)) {
    return false;
  }

  const components = normalized.split('/').filter(Boolean);
  for (const component of components) {
    // Some tools (and Windows) strip surrounding spaces, turning ` ..` into `..`.
    if (component.trim() === '..') {
      return false;
    }
  }

  return true;
}

export function assertSafeArchiveItems(items: ArchiveItem[], context: string): ArchiveItem[] {
  const unsafePaths = items
    .map((item) => item.path)
    .filter((itemPath) => !isSafeArchiveEntryPath(itemPath));

  if (unsafePaths.length > 0) {
    const preview = unsafePaths.slice(0, 3).map((itemPath) => JSON.stringify(itemPath)).join(', ');
    const suffix = unsafePaths.length > 3 ? ', ...' : '';
    throw new Error(`Unsafe archive entry paths detected in ${context}: ${preview}${suffix}`);
  }

  return items;
}

export function normalizeSelectedArchiveEntryPaths(itemPaths?: string[]): string[] | undefined {
  if (!itemPaths?.length) {
    return undefined;
  }

  return itemPaths.map((itemPath) => {
    const canonical = canonicalizeArchiveEntryPath(itemPath);
    const hadTrailingSlash = /\/+$/.test(canonical);
    const trimmed = canonical.replace(/\/+$/, '');
    const normalized = hadTrailingSlash && trimmed.length > 0 ? `${trimmed}/` : trimmed;
    if (!isSafeArchiveEntryPath(normalized)) {
      throw new Error(`Unsafe archive entry path: ${JSON.stringify(itemPath)}`);
    }
    return normalized;
  });
}
