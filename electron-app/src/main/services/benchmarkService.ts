import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { performance } from 'perf_hooks';
import { ArchiveService } from './archiveService';
import { FORMAT_EXTENSIONS, type ArchiveFormat, type CreateArchiveOptions, type ExtractOptions } from './types';

export interface BenchmarkResult {
  id: string;
  format: ArchiveFormat;
  compressionLevel: number;
  inputSizeBytes: number;
  compressedSizeBytes: number;
  compressionTimeSeconds: number;
  decompressionTimeSeconds: number;
}

export interface BenchmarkSystemInfo {
  cpuName: string;
  cpuCores: number;
  memoryGB: number;
}

export interface BenchmarkRunSummary {
  results: BenchmarkResult[];
  failures: string[];
}

export const BenchmarkService = {
  getSystemInfo(): BenchmarkSystemInfo {
    return {
      cpuName: os.cpus()[0]?.model ?? 'Unknown CPU',
      cpuCores: os.cpus().length,
      memoryGB: Math.round(os.totalmem() / 1_073_741_824),
    };
  },

  async runSuite(options: {
    formats: ArchiveFormat[];
    levels: number[];
    dataSizeBytes: number;
    onProgress?: (currentTest: string) => void;
  }): Promise<BenchmarkRunSummary> {
    const results: BenchmarkResult[] = [];
    const failures: string[] = [];

    for (const format of options.formats) {
      for (const level of options.levels) {
        const testLabel = `${displayFormat(format)} level ${level}`;
        options.onProgress?.(testLabel);
        try {
          const result = await BenchmarkService.runBenchmark(format, level, options.dataSizeBytes);
          results.push(result);
        } catch (error) {
          failures.push(
            `${testLabel}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }
    }

    return { results, failures };
  },

  async runBenchmark(
    format: ArchiveFormat,
    compressionLevel: number,
    dataSizeBytes: number
  ): Promise<BenchmarkResult> {
    const testFile = createTestData(dataSizeBytes);
    const extension = FORMAT_EXTENSIONS[format]?.[0] ?? format;
    const archivePath = path.join(os.tmpdir(), `ziporzoom_bench_${Date.now()}_${Math.random().toString(36).slice(2)}.${extension}`);
    const extractDir = path.join(os.tmpdir(), `ziporzoom_bench_extract_${Date.now()}_${Math.random().toString(36).slice(2)}`);

    try {
      const createOptions: CreateArchiveOptions = {
        format,
        compressionLevel,
        storeSymlinks: false,
        updateMode: 'add',
      };

      const compressStart = performance.now();
      await ArchiveService.create(archivePath, [testFile], createOptions);
      const compressionTimeSeconds = (performance.now() - compressStart) / 1000;

      const compressedSizeBytes = fs.statSync(archivePath).size;

      const extractOptions: ExtractOptions = {
        destination: extractDir,
        overwriteExisting: true,
        preservePermissions: true,
      };

      const decompressStart = performance.now();
      await ArchiveService.extract(archivePath, extractOptions);
      const decompressionTimeSeconds = (performance.now() - decompressStart) / 1000;

      return {
        id: `${format}-${compressionLevel}-${Date.now()}`,
        format,
        compressionLevel,
        inputSizeBytes: dataSizeBytes,
        compressedSizeBytes,
        compressionTimeSeconds,
        decompressionTimeSeconds,
      };
    } finally {
      safeRemove(testFile);
      safeRemove(archivePath);
      safeRemove(extractDir);
    }
  },
};

function createTestData(sizeBytes: number): string {
  const filePath = path.join(os.tmpdir(), `ziporzoom_bench_${Date.now()}_${Math.random().toString(36).slice(2)}.dat`);
  const block = Buffer.from(
    'The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs. ',
    'utf8'
  );

  const chunks: Buffer[] = [];
  let total = 0;
  while (total < sizeBytes) {
    chunks.push(block);
    total += block.length;
  }

  fs.writeFileSync(filePath, Buffer.concat(chunks).subarray(0, sizeBytes));
  return filePath;
}

function safeRemove(filePath: string): void {
  try {
    fs.rmSync(filePath, { recursive: true, force: true });
  } catch {
    // ignore cleanup failures
  }
}

function displayFormat(format: ArchiveFormat): string {
  switch (format) {
    case 'tarGz':
      return 'TAR.GZ';
    case 'tarBz2':
      return 'TAR.BZ2';
    case 'tarXz':
      return 'TAR.XZ';
    case 'tarZst':
      return 'TAR.ZST';
    case 'sevenZip':
      return '7Z';
    default:
      return format.toUpperCase();
  }
}
