import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

export interface CompressionEstimateResult {
  rawBytes: number;
  estimatedBytes: number;
  sampleBytes: number;
}

const SAMPLE_LIMIT_BYTES = 256 * 1024;

export const CompressionEstimateService = {
  async estimate(
    sourcePaths: string[],
    level: number
  ): Promise<CompressionEstimateResult | null> {
    const filePaths = collectFiles(sourcePaths);
    if (filePaths.length === 0) {
      return null;
    }

    const rawBytes = filePaths.reduce((sum, filePath) => {
      try {
        return sum + fs.statSync(filePath).size;
      } catch {
        return sum;
      }
    }, 0);

    if (rawBytes <= 0) {
      return null;
    }

    const sample = readSample(filePaths, SAMPLE_LIMIT_BYTES);
    if (sample.length === 0) {
      return null;
    }

    const compressed = zlib.gzipSync(sample, {
      level: Math.max(1, Math.min(9, level)),
    });

    const sampleRatio = compressed.length / sample.length;
    const levelAdjustment = 1.0 - (level - 5) * 0.015;
    const adjustedRatio = sampleRatio * Math.max(0.5, levelAdjustment);

    return {
      rawBytes,
      estimatedBytes: Math.max(1, Math.round(rawBytes * adjustedRatio)),
      sampleBytes: sample.length,
    };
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

function readSample(filePaths: string[], limitBytes: number): Buffer {
  const chunks: Buffer[] = [];
  let remaining = limitBytes;

  for (const filePath of filePaths) {
    if (remaining <= 0) break;

    try {
      const handle = fs.openSync(filePath, 'r');
      const buffer = Buffer.alloc(Math.min(remaining, limitBytes));
      const bytesRead = fs.readSync(handle, buffer, 0, buffer.length, 0);
      fs.closeSync(handle);
      if (bytesRead > 0) {
        chunks.push(buffer.subarray(0, bytesRead));
        remaining -= bytesRead;
      }
    } catch {
      // Ignore unreadable files.
    }
  }

  return Buffer.concat(chunks);
}
