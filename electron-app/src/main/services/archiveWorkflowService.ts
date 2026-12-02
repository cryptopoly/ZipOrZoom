import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ArchiveService } from './archiveService';
import { findSevenZip, findTool, run } from './processRunner';
import { FORMAT_EXTENSIONS, detectFormat, type ArchiveFormat } from './types';
import { ZipHandler } from './zipHandler';
import { RarHandler } from './rarHandler';
import { normalizeSelectedArchiveEntryPaths } from './archivePathSafety';
import { safePathOperand, escapeGlobPattern } from './archiveSourceContext';

export interface ToolStatusEntry {
  installed: boolean;
  path?: string;
}

export interface RepairArchiveResult {
  outputPath: string;
  output: string;
}

export interface BatchResult {
  archivePath: string;
  success: boolean;
  message?: string;
}

/** Some archives in a batch failed; `results` has the outcome of every archive. */
export class BatchOperationError extends Error {
  readonly code = 'batchFailed';
  constructor(operation: string, readonly results: BatchResult[]) {
    const failed = results.filter((result) => !result.success);
    const lines = failed.map((result) => `${path.basename(result.archivePath)}: ${firstLine(result.message)}`);
    super(`Batch ${operation}: ${failed.length} of ${results.length} archive(s) failed.\n${lines.join('\n')}`);
    this.name = 'BatchOperationError';
  }
}

function firstLine(message?: string): string {
  return (message ?? 'failed').split('\n').map((line) => line.trim()).find(Boolean) ?? 'failed';
}

const dragTempDirs = new Set<string>();
/** Temp folder of the current preview; replaced (and deleted) by the next one. */
let viewTempDir: string | null = null;

function removeDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup failures
  }
}

export const ArchiveWorkflowService = {
  async extractItemForViewing(archivePath: string, itemPath: string, password?: string): Promise<string> {
    // A newer preview replaces the previous one.
    ArchiveWorkflowService.cleanupTemporaryViews();
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ziporzoom-view-'));
    viewTempDir = tempDir;

    try {
      await ArchiveService.extract(archivePath, {
        destination: tempDir,
        overwriteExisting: true,
        preservePermissions: true,
        password,
        selectedPaths: [itemPath],
      });

      const normalizedItemPath = normalizeSelectedArchiveEntryPaths([itemPath])?.[0] ?? '';
      const exactPath = path.resolve(tempDir, normalizedItemPath);
      if (isWithinDirectory(tempDir, exactPath) && fs.existsSync(exactPath)) {
        return exactPath;
      }

      const fallback = findExtractedFile(tempDir, path.basename(itemPath));
      if (fallback) {
        return fallback;
      }

      throw new Error('Could not locate the extracted file for preview.');
    } catch (err) {
      ArchiveWorkflowService.cleanupTemporaryViews();
      throw err;
    }
  },

  /** Delete the current preview's temp folder (also called on app quit). */
  cleanupTemporaryViews(): void {
    if (viewTempDir) {
      removeDir(viewTempDir);
      viewTempDir = null;
    }
  },

  async extractItemsForDrag(
    archivePath: string,
    itemPaths: string[],
    password?: string
  ): Promise<string[]> {
    if (itemPaths.length === 0) {
      throw new Error('Select at least one archive item to drag out.');
    }

    const tempDir = path.join(
      os.tmpdir(),
      `ziporzoom-drag-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
    dragTempDirs.add(tempDir);

    await ArchiveService.extract(archivePath, {
      destination: tempDir,
      overwriteExisting: true,
      preservePermissions: true,
      password,
      selectedPaths: itemPaths,
    });

    const extractedPaths = itemPaths
      .map((itemPath) => findExtractedEntry(tempDir, itemPath))
      .filter((itemPath): itemPath is string => !!itemPath);

    if (extractedPaths.length === 0) {
      throw new Error('Could not prepare the selected items for dragging.');
    }

    return extractedPaths;
  },

  async deleteItemsFromArchive(archivePath: string, items: string[]): Promise<void> {
    if (items.length === 0) return;

    const format = detectFormat(archivePath);
    if (format !== 'zip') {
      throw new Error('Delete from archive is currently supported for ZIP archives only.');
    }

    const zipPath = getZipToolPath();
    const normalizedItems = normalizeArchiveEntryPaths(items);

    let result;
    if (zipPath) {
      // Escape wildcards: zip's -nw is ignored for -d when no such file exists on disk
      result = await run(zipPath, ['-d', safePathOperand(archivePath), '--', ...normalizedItems.map(escapeGlobPattern)]);
    } else {
      const sevenZipPath = getSevenZipPath();
      if (!sevenZipPath) {
        throw new Error('Deleting ZIP entries requires zip or 7-Zip to be installed.');
      }
      // -spd: entry names are literal, never wildcards
      result = await run(sevenZipPath, ['d', '-spd', '--', archivePath, ...normalizedItems]);
    }

    if (!result.succeeded) {
      throw new Error(result.stderr || result.stdout || 'Failed to delete items from archive.');
    }
  },

  async recompressArchive(
    archivePath: string,
    targetFormat: ArchiveFormat,
    compressionLevel = 6
  ): Promise<string> {
    const tempDir = path.join(
      os.tmpdir(),
      `ziporzoom-rezip-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );

    fs.mkdirSync(tempDir, { recursive: true });

    try {
      await ArchiveService.extract(archivePath, {
        destination: tempDir,
        overwriteExisting: true,
        preservePermissions: true,
      });

      const extractedItems = fs
        .readdirSync(tempDir)
        .map((name) => path.join(tempDir, name))
        .filter((itemPath) => fs.existsSync(itemPath));

      if (extractedItems.length === 0) {
        throw new Error('Nothing was extracted from the source archive.');
      }

      const outputPath = buildRecompressedPath(archivePath, targetFormat);
      await ArchiveService.create(outputPath, extractedItems, {
        format: targetFormat,
        compressionLevel,
        updateMode: 'add',
      });

      return outputPath;
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failures
      }
    }
  },

  async repairArchive(archivePath: string): Promise<RepairArchiveResult> {
    const format = detectFormat(archivePath);
    if (format !== 'zip') {
      throw new Error('Repair is currently supported for ZIP archives only.');
    }

    const zipPath = getZipToolPath();
    const outputPath = buildRepairedPath(archivePath);

    if (zipPath) {
      const result = await run(zipPath, ['-FF', safePathOperand(archivePath), '--out', outputPath]);

      if (!result.succeeded) {
        throw new Error(result.stderr || result.stdout || 'Failed to repair archive.');
      }

      return {
        outputPath,
        output: [result.stdout, result.stderr].filter(Boolean).join('\n').trim(),
      };
    }

    const sevenZipPath = getSevenZipPath();
    if (!sevenZipPath) {
      throw new Error('Repairing ZIP archives requires zip or 7-Zip to be installed.');
    }

    return repairZipWithSevenZip(archivePath, outputPath, sevenZipPath);
  },

  async lockArchive(archivePath: string): Promise<void> {
    const format = detectFormat(archivePath);
    if (format !== 'rar') {
      throw new Error('Locking is currently supported for RAR archives only.');
    }

    await RarHandler.lockArchive(archivePath);
  },

  /**
   * Run `operation` on every archive, even after a failure. Resolves with
   * one result per archive; when any failed, rejects with a
   * BatchOperationError that carries all results and summarises them.
   */
  async runBatchOperation(
    operation: 'test' | 'extract' | 'delete',
    archives: string[],
    destination?: string
  ): Promise<BatchResult[]> {
    const results: BatchResult[] = [];
    const usedFolders = new Set<string>();

    for (const archivePath of archives) {
      try {
        switch (operation) {
          case 'test': {
            const result = await ArchiveService.test(archivePath);
            results.push({
              archivePath,
              success: result.success,
              message: result.success ? undefined : (result.output.trim() || 'Archive test failed.'),
            });
            continue;
          }
          case 'extract': {
            // A shared destination gets one folder per archive so archives
            // cannot overwrite each other's files.
            const outputDir = destination
              ? uniqueBatchFolder(destination, archivePath, usedFolders)
              : defaultExtractDestination(archivePath);
            await ArchiveService.extract(archivePath, {
              destination: outputDir,
              overwriteExisting: true,
              preservePermissions: true,
            });
            break;
          }
          case 'delete':
            fs.rmSync(archivePath, { force: true });
            break;
        }
        results.push({ archivePath, success: true });
      } catch (err) {
        results.push({ archivePath, success: false, message: err instanceof Error ? err.message : String(err) });
      }
    }

    if (results.some((result) => !result.success)) {
      throw new BatchOperationError(operation, results);
    }
    return results;
  },

  getToolStatus(): Record<string, ToolStatusEntry> {
    return {
      zip: toolEntry(findTool('zip')),
      unzip: toolEntry(findTool('unzip')),
      tar: toolEntry(findTool('tar')),
      sevenZip: toolEntry(findSevenZip()),
      rar: toolEntry(findTool('rar')),
      unrar: toolEntry(findTool('unrar')),
      zstd: toolEntry(findTool('zstd')),
      brotli: toolEntry(findTool('brotli')),
      lz4: toolEntry(findTool('lz4')),
      gzip: toolEntry(findTool('gzip')),
      bzip2: toolEntry(findTool('bzip2')),
      xz: toolEntry(findTool('xz')),
    };
  },

  async readArchiveComment(archivePath: string): Promise<string> {
    try {
      const format = detectFormat(archivePath);
      if (format === 'zip') {
        return (await ZipHandler.readComment(archivePath)) ?? '';
      }
      if (format === 'rar') {
        return (await RarHandler.readComment(archivePath)) ?? '';
      }
    } catch {
      return '';
    }
    return '';
  },

  cleanupTemporaryDragExports(): void {
    for (const tempDir of dragTempDirs) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failures
      }
    }
    dragTempDirs.clear();
  },
};

function toolEntry(toolPath: string | null): ToolStatusEntry {
  return toolPath ? { installed: true, path: toolPath } : { installed: false };
}

function getZipToolPath(): string | null {
  return process.platform === 'win32' ? findTool('zip') : '/usr/bin/zip';
}

function getSevenZipPath(): string | null {
  return findSevenZip();
}

function buildRecompressedPath(sourcePath: string, format: ArchiveFormat): string {
  const targetExtension = FORMAT_EXTENSIONS[format]?.[0] ?? format;
  const directory = path.dirname(sourcePath);
  const baseName = stripArchiveExtension(path.basename(sourcePath));

  let candidate = path.join(directory, `${baseName}.${targetExtension}`);
  if (samePath(candidate, sourcePath) || fs.existsSync(candidate)) {
    candidate = path.join(directory, `${baseName}-recompressed.${targetExtension}`);
  }

  let counter = 2;
  while (fs.existsSync(candidate) && !samePath(candidate, sourcePath)) {
    candidate = path.join(directory, `${baseName}-recompressed-${counter}.${targetExtension}`);
    counter += 1;
  }

  return candidate;
}

function buildRepairedPath(sourcePath: string): string {
  const directory = path.dirname(sourcePath);
  const baseName = stripArchiveExtension(path.basename(sourcePath));
  let candidate = path.join(directory, `${baseName}-repaired.zip`);
  let counter = 2;

  while (fs.existsSync(candidate) && !samePath(candidate, sourcePath)) {
    candidate = path.join(directory, `${baseName}-repaired-${counter}.zip`);
    counter += 1;
  }

  return candidate;
}

function stripArchiveExtension(fileName: string): string {
  const detected = detectFormat(fileName);
  if (!detected) {
    return fileName.replace(/\.[^.]+$/, '');
  }

  const extensions = FORMAT_EXTENSIONS[detected] ?? [];
  const lower = fileName.toLowerCase();
  const match = extensions.find((extension) => lower.endsWith(`.${extension.toLowerCase()}`));
  if (!match) {
    return fileName.replace(/\.[^.]+$/, '');
  }

  return fileName.slice(0, -(match.length + 1));
}

function defaultExtractDestination(archivePath: string): string {
  const folderName = stripArchiveExtension(path.basename(archivePath));
  return path.join(path.dirname(archivePath), folderName);
}

/** `<destination>/<archive name>`, with `-2`, `-3`, ... when a batch reuses a name. */
function uniqueBatchFolder(destination: string, archivePath: string, used: Set<string>): string {
  const baseName = stripArchiveExtension(path.basename(archivePath)) || 'archive';
  let candidate = baseName;
  for (let counter = 2; used.has(candidate.toLowerCase()); counter += 1) {
    candidate = `${baseName}-${counter}`;
  }
  used.add(candidate.toLowerCase());
  return path.join(destination, candidate);
}

function samePath(left: string, right: string): boolean {
  return path.resolve(left) === path.resolve(right);
}

function normalizeArchiveEntryPaths(items: string[]): string[] {
  return normalizeSelectedArchiveEntryPaths(items) ?? [];
}

function findExtractedEntry(rootDir: string, itemPath: string): string | null {
  const normalizedItemPath = normalizeSelectedArchiveEntryPaths([itemPath])?.[0] ?? '';
  const exactPath = path.resolve(rootDir, normalizedItemPath);
  if (isWithinDirectory(rootDir, exactPath) && fs.existsSync(exactPath)) {
    return exactPath;
  }

  const fallback = findExtractedFile(rootDir, path.basename(normalizedItemPath));
  return fallback ?? null;
}

function findExtractedFile(rootDir: string, targetName: string): string | null {
  const queue = [rootDir];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;

    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.name === targetName) {
        return fullPath;
      }
      if (entry.isDirectory()) {
        queue.push(fullPath);
      }
    }
  }

  return null;
}

function isWithinDirectory(rootDir: string, candidatePath: string): boolean {
  const normalizedRoot = path.resolve(rootDir);
  const normalizedCandidate = path.resolve(candidatePath);
  return normalizedCandidate === normalizedRoot || normalizedCandidate.startsWith(`${normalizedRoot}${path.sep}`);
}

async function repairZipWithSevenZip(
  archivePath: string,
  outputPath: string,
  sevenZipPath: string
): Promise<RepairArchiveResult> {
  const tempDir = path.join(
    os.tmpdir(),
    `ziporzoom-repair-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const recoveredDir = path.join(tempDir, 'recovered');
  fs.mkdirSync(recoveredDir, { recursive: true });

  try {
    const extractResult = await run(sevenZipPath, ['x', '-y', `-o${recoveredDir}`, '--', archivePath]);
    const recoveredItems = fs
      .readdirSync(recoveredDir)
      .map((name) => path.join(recoveredDir, name))
      .filter((candidate) => fs.existsSync(candidate));

    if (recoveredItems.length === 0) {
      throw new Error(extractResult.stderr || extractResult.stdout || 'Failed to recover any files from archive.');
    }

    await ArchiveService.create(outputPath, recoveredItems, {
      format: 'zip',
      compressionLevel: 6,
      updateMode: 'add',
    });

    const details = [extractResult.stdout, extractResult.stderr]
      .filter(Boolean)
      .join('\n')
      .trim();

    return {
      outputPath,
      output: [
        details,
        `Recovered ${recoveredItems.length} top-level item${recoveredItems.length === 1 ? '' : 's'} and rebuilt the archive with 7-Zip.`,
      ]
        .filter(Boolean)
        .join('\n')
        .trim(),
    };
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures
    }
  }
}
