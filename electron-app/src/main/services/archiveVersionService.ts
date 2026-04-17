import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from './archiveService';
import { detectFormat, FORMAT_EXTENSIONS } from './types';

export interface ArchiveVersion {
  id: string;
  path: string;
  name: string;
  createdAt: string;
  sizeBytes: number;
  itemCount: number | null;
  isCurrentVersion: boolean;
}

export const ArchiveVersionService = {
  async findVersions(archivePath: string): Promise<ArchiveVersion[]> {
    const parentDir = path.dirname(archivePath);
    const targetFormat = detectFormat(archivePath);
    if (!targetFormat) return [];

    const baseName = stripArchiveExtension(path.basename(archivePath));

    let entries: string[];
    try {
      entries = fs.readdirSync(parentDir);
    } catch {
      return [];
    }

    const versions: ArchiveVersion[] = [];

    for (const entry of entries) {
      const entryPath = path.join(parentDir, entry);
      let stats: fs.Stats;
      try {
        stats = fs.statSync(entryPath);
      } catch {
        continue;
      }

      if (!stats.isFile()) continue;
      if (detectFormat(entryPath) !== targetFormat) continue;

      const candidateBase = stripArchiveExtension(entry);
      if (!nameMatches(candidateBase, baseName)) continue;

      const createdAt = pickFileDate(stats).toISOString();
      let itemCount: number | null = null;
      try {
        itemCount = (await ArchiveService.listContents(entryPath)).length;
      } catch {
        itemCount = null;
      }

      versions.push({
        id: entryPath,
        path: entryPath,
        name: path.basename(entryPath),
        createdAt,
        sizeBytes: stats.size,
        itemCount,
        isCurrentVersion: path.resolve(entryPath) === path.resolve(archivePath),
      });
    }

    return versions.sort((left, right) => (
      new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
    ));
  },
};

function stripArchiveExtension(fileName: string): string {
  const detected = detectFormat(fileName);
  if (!detected) {
    const index = fileName.lastIndexOf('.');
    return index > 0 ? fileName.slice(0, index) : fileName;
  }

  const extensions = FORMAT_EXTENSIONS[detected] ?? [];
  const lower = fileName.toLowerCase();
  const match = extensions.find((extension) => lower.endsWith(`.${extension.toLowerCase()}`));
  if (!match) {
    const index = fileName.lastIndexOf('.');
    return index > 0 ? fileName.slice(0, index) : fileName;
  }

  return fileName.slice(0, -(match.length + 1));
}

function nameMatches(candidate: string, base: string): boolean {
  return (
    candidate === base ||
    candidate.startsWith(`${base}_`) ||
    candidate.startsWith(`${base} `) ||
    candidate.startsWith(`${base}-`) ||
    candidate.startsWith(`${base}(`)
  );
}

function pickFileDate(stats: fs.Stats): Date {
  if (stats.birthtimeMs && stats.birthtimeMs > 0) {
    return stats.birthtime;
  }
  return stats.mtime;
}
