import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export interface DuplicateGroup {
  size: number;
  fingerprint: string;
  files: string[];
}

const HASH_SAMPLE_BYTES = 512 * 1024;

export const DuplicateDetectionService = {
  async findDuplicates(sourcePaths: string[]): Promise<DuplicateGroup[]> {
    const filePaths = collectFiles(sourcePaths);
    if (filePaths.length < 2) {
      return [];
    }

    const bySize = new Map<number, string[]>();
    for (const filePath of filePaths) {
      try {
        const stats = fs.statSync(filePath);
        if (!stats.isFile() || stats.size <= 0) {
          continue;
        }
        const group = bySize.get(stats.size) ?? [];
        group.push(filePath);
        bySize.set(stats.size, group);
      } catch {
        // Ignore unreadable files.
      }
    }

    const duplicates: DuplicateGroup[] = [];
    for (const [size, sameSizePaths] of bySize.entries()) {
      if (sameSizePaths.length < 2) {
        continue;
      }

      const byFingerprint = new Map<string, string[]>();
      for (const filePath of sameSizePaths) {
        const fingerprint = partialHash(filePath);
        const group = byFingerprint.get(fingerprint) ?? [];
        group.push(filePath);
        byFingerprint.set(fingerprint, group);
      }

      for (const [fingerprint, files] of byFingerprint.entries()) {
        if (files.length > 1) {
          duplicates.push({ size, fingerprint, files });
        }
      }
    }

    return duplicates.sort((left, right) => right.size - left.size);
  },
};

function collectFiles(sourcePaths: string[]): string[] {
  const files: string[] = [];

  for (const sourcePath of sourcePaths) {
    try {
      const stats = fs.statSync(sourcePath);
      if (stats.isDirectory()) {
        collectDirectoryFiles(sourcePath, files);
      } else if (stats.isFile()) {
        files.push(sourcePath);
      }
    } catch {
      // Ignore unreadable paths.
    }
  }

  return files;
}

function collectDirectoryFiles(directoryPath: string, files: string[]): void {
  for (const entry of fs.readdirSync(directoryPath, { withFileTypes: true })) {
    const fullPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) {
      collectDirectoryFiles(fullPath, files);
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
}

function partialHash(filePath: string): string {
  try {
    const handle = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(HASH_SAMPLE_BYTES);
    const bytesRead = fs.readSync(handle, buffer, 0, buffer.length, 0);
    fs.closeSync(handle);

    return crypto
      .createHash('sha256')
      .update(buffer.subarray(0, bytesRead))
      .digest('hex');
  } catch {
    return `unreadable:${filePath}`;
  }
}
