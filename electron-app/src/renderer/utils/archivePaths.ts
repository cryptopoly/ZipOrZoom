const ARCHIVE_EXTENSIONS = [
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

export function isArchivePath(filePath: string): boolean {
  const lowercasedPath = filePath.toLowerCase();
  return ARCHIVE_EXTENSIONS.some((extension) => lowercasedPath.endsWith(extension));
}

export type DropPlan = 'extract' | 'compress' | 'ask';

/** Dropped on the start screen: only archives extract, only files compress, a mix asks. */
export function planDrop(paths: string[]): DropPlan {
  const archives = paths.filter(isArchivePath).length;
  if (archives === paths.length) return 'extract';
  if (archives === 0) return 'compress';
  return 'ask';
}
