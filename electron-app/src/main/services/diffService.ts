import { ArchiveService } from './archiveService';
import type { ArchiveItem, ArchiveDiffResult, ArchiveDiffEntry, DiffReason } from './types';

/**
 * Archive comparison service.
 * Lists both archives and compares entries by name, size, CRC, and date.
 * Equivalent of Swift ArchiveDiffService.
 */
export const DiffService = {

  async diff(leftPath: string, rightPath: string): Promise<ArchiveDiffResult> {
    // List both archives in parallel
    const [leftItems, rightItems] = await Promise.all([
      ArchiveService.listContents(leftPath),
      ArchiveService.listContents(rightPath),
    ]);

    // Build maps keyed by path
    const leftMap = new Map<string, ArchiveItem>();
    for (const item of leftItems) {
      leftMap.set(item.path, item);
    }

    const rightMap = new Map<string, ArchiveItem>();
    for (const item of rightItems) {
      rightMap.set(item.path, item);
    }

    const leftPaths = new Set(leftMap.keys());
    const rightPaths = new Set(rightMap.keys());

    // Items only in right (added)
    const added: ArchiveItem[] = [];
    for (const p of rightPaths) {
      if (!leftPaths.has(p)) {
        added.push(rightMap.get(p)!);
      }
    }
    added.sort((a, b) => a.path.localeCompare(b.path));

    // Items only in left (removed)
    const removed: ArchiveItem[] = [];
    for (const p of leftPaths) {
      if (!rightPaths.has(p)) {
        removed.push(leftMap.get(p)!);
      }
    }
    removed.sort((a, b) => a.path.localeCompare(b.path));

    // Items in both but different (changed)
    const changed: ArchiveDiffEntry[] = [];
    for (const p of leftPaths) {
      if (!rightPaths.has(p)) continue;
      const left = leftMap.get(p)!;
      const right = rightMap.get(p)!;

      const reasons: DiffReason[] = [];

      if (left.size !== right.size) {
        reasons.push('sizeChanged');
      }

      if (left.crc && right.crc && left.crc !== right.crc) {
        reasons.push('crcChanged');
      }

      if (left.modificationDate && right.modificationDate) {
        const leftDate = new Date(left.modificationDate).getTime();
        const rightDate = new Date(right.modificationDate).getTime();
        if (Math.abs(leftDate - rightDate) > 1000) {
          reasons.push('dateChanged');
        }
      }

      if (reasons.length > 0) {
        changed.push({ left, right, reasons });
      }
    }
    changed.sort((a, b) => a.left.path.localeCompare(b.left.path));

    return {
      added,
      removed,
      changed,
      leftPath,
      rightPath,
      hasChanges: added.length > 0 || removed.length > 0 || changed.length > 0,
    };
  },
};
