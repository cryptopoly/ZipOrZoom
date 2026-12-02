import * as fs from 'fs';
import { run, findTool } from './processRunner';
import type {
  ArchiveItem, ExtractOptions, CreateArchiveOptions, FileHashResult,
} from './types';
import { resolveArchiveSourceContext } from './archiveSourceContext';
import { formatProcessFailure, PasswordRequiredError, IncorrectPasswordError } from './processError';

function getToolPath(): string | null {
  if (process.platform === 'win32') {
    return findTool('7z') ?? findTool('7z.exe');
  }
  return findTool('7zz') ?? findTool('7z');
}

/**
 * 7-Zip archive handler — uses 7zz/7z CLI.
 * Equivalent of Swift SevenZipHandler.
 */
export const SevenZipHandler = {

  // ──────────────────────────────────────────────────────────
  //  List contents
  // ──────────────────────────────────────────────────────────

  async listContents(archivePath: string, password?: string): Promise<ArchiveItem[]> {
    const tool = getToolPath();
    if (!tool) throw new Error('7zip not found. Install it via Homebrew: brew install 7zip');

    const args: string[] = ['l', '-slt'];
    args.push(passwordSwitch(password));
    args.push('--', archivePath);

    const result = await run(tool, args);

    throwIfPasswordProblem(result, password);
    if (!result.succeeded) {
      throw new Error(`Failed to list archive contents: ${result.stderr}`);
    }

    return parseTechnicalListing(result.stdout);
  },

  // ──────────────────────────────────────────────────────────
  //  Extract
  // ──────────────────────────────────────────────────────────

  async extract(archivePath: string, options: ExtractOptions): Promise<void> {
    const tool = getToolPath();
    if (!tool) throw new Error('7zip not found. Install it via Homebrew: brew install 7zip');

    const args: string[] = ['x'];
    args.push(options.overwriteExisting ? '-aoa' : '-aos');
    args.push(passwordSwitch(options.password));
    args.push(`-o${options.destination}`);
    // -spd: selected names are literal, never wildcards
    args.push('-spd', '--', archivePath);

    if (options.selectedPaths?.length) {
      args.push(...options.selectedPaths);
    }

    fs.mkdirSync(options.destination, { recursive: true });

    const result = await run(tool, args);
    throwIfPasswordProblem(result, options.password);
    if (!result.succeeded) {
      throw new Error(`Extraction failed: ${result.stderr}${result.stdout}`);
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Create
  // ──────────────────────────────────────────────────────────

  async create(
    outputPath: string,
    sources: string[],
    options: CreateArchiveOptions
  ): Promise<void> {
    const tool = getToolPath();
    if (!tool) throw new Error('7zip not found. Install it via Homebrew: brew install 7zip');

    // Update mode determines the command
    let args: string[];
    switch (options.updateMode) {
      case 'update':      args = ['u']; break;
      case 'freshen':     args = ['u', '-uf']; break;
      case 'synchronize': args = ['u', '-us']; break;
      case 'add':
      default:
        args = ['a'];
    }

    // Compression level: 7z uses -mx=0 (store) through -mx=9 (ultra)
    args.push(`-mx=${options.compressionLevel}`);

    // Password + encryption
    if (options.password) {
      args.push(`-p${options.password}`);
      args.push('-mhe=on');
    }

    // Solid archive
    if (options.solidArchive) {
      args.push('-ms=on');
    }

    // Compression method
    if (options.sevenZipMethod) {
      args.push(`-mm=${options.sevenZipMethod}`);
    }

    // Dictionary size
    if (options.dictionarySize) {
      args.push(`-md=${options.dictionarySize}`);
    }

    // Word size
    if (options.wordSize) {
      args.push(`-mfb=${options.wordSize}`);
    }

    // Thread count (undefined = auto)
    if (options.threadCount !== undefined) {
      args.push(`-mmt=${options.threadCount}`);
    }

    args.push('--', outputPath);

    // Add source files relative to their parent dir
    const sourceContext = resolveArchiveSourceContext(sources);
    args.push(...sourceContext.inputs);

    const result = await run(tool, args, { cwd: sourceContext.cwd });
    if (!result.succeeded) {
      throw new Error(formatProcessFailure('Archive creation failed', result));
    }
  },

  // ──────────────────────────────────────────────────────────
  //  Test
  // ──────────────────────────────────────────────────────────

  async test(archivePath: string, password?: string): Promise<{ success: boolean; output: string }> {
    const tool = getToolPath();
    if (!tool) throw new Error('7zip not found. Install it via Homebrew: brew install 7zip');

    const args: string[] = ['t'];
    args.push(passwordSwitch(password));
    args.push('--', archivePath);

    const result = await run(tool, args);
    const output = result.stdout + result.stderr;
    const success = result.succeeded && output.includes('Everything is Ok');
    return { success, output };
  },

  // ──────────────────────────────────────────────────────────
  //  Hash / Checksum
  // ──────────────────────────────────────────────────────────

  async computeHash(
    filePaths: string[],
    algorithm: string,
    sevenZipFlag: string
  ): Promise<FileHashResult[]> {
    const tool = getToolPath();
    if (!tool) throw new Error('7zip not found. Install it via Homebrew: brew install 7zip');

    const args: string[] = ['h', sevenZipFlag, ...filePaths];
    const result = await run(tool, args);
    if (!result.succeeded && result.exitCode !== 1) {
      throw new Error(`Checksum failed: ${result.stderr}${result.stdout}`);
    }

    return parseHashOutput(result.stdout, filePaths, algorithm);
  },
};

// ──────────────────────────────────────────────────────────
//  Parsing helpers
// ──────────────────────────────────────────────────────────

/**
 * Always pass -p so 7-Zip never prompts: an empty `-p` means "no password"
 * and makes encrypted archives fail fast instead of waiting on stdin.
 */
function passwordSwitch(password?: string): string {
  return `-p${password ?? ''}`;
}

function throwIfPasswordProblem(
  result: { stdout: string; stderr: string },
  password?: string
): void {
  const output = `${result.stdout}\n${result.stderr}`;
  if (/Wrong password|Cannot open encrypted archive|Data Error in encrypted file/.test(output)) {
    throw password ? new IncorrectPasswordError() : new PasswordRequiredError();
  }
}

function parseTechnicalListing(output: string): ArchiveItem[] {
  // 7z l -slt prints an archive header block, a `----------` line, then one
  // block per entry separated by blank lines. Only parse the entry blocks.
  const items: ArchiveItem[] = [];
  const normalized = output.replace(/\r\n/g, '\n');
  const separator = normalized.search(/^-{10}$/m);
  if (separator === -1) return items;
  const blocks = normalized.slice(separator).replace(/^-+\n/, '').split('\n\n');

  for (const block of blocks) {
    let itemPath: string | undefined;
    let isDir = false;
    let size = 0;
    let compressedSize = 0;
    let crc: string | undefined;
    let method: string | undefined;
    let date: string | undefined;

    for (const line of block.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('Path = ')) {
        itemPath = trimmed.slice(7);
      } else if (trimmed.startsWith('Attributes = ')) {
        isDir = isDir || trimmed.slice(13).startsWith('D');
      } else if (trimmed.startsWith('Folder = ')) {
        isDir = isDir || trimmed.endsWith('+');
      } else if (trimmed.startsWith('Size = ')) {
        size = parseInt(trimmed.slice(7), 10) || 0;
      } else if (trimmed.startsWith('Packed Size = ')) {
        compressedSize = parseInt(trimmed.slice(14), 10) || 0;
      } else if (trimmed.startsWith('CRC = ')) {
        crc = trimmed.slice(6);
      } else if (trimmed.startsWith('Method = ')) {
        method = trimmed.slice(9);
      } else if (trimmed.startsWith('Modified = ')) {
        const dateStr = trimmed.slice(11);
        // 7z format: yyyy-MM-dd HH:mm:ss
        const parsed = Date.parse(dateStr.replace(' ', 'T'));
        if (!isNaN(parsed)) {
          date = new Date(parsed).toISOString();
        }
      }
    }

    if (!itemPath || !itemPath.length) continue;

    let displayPath: string;
    let name: string;
    if (isDir) {
      displayPath = itemPath.endsWith('/') ? itemPath : itemPath + '/';
      const parts = itemPath.split('/').filter(Boolean);
      name = parts[parts.length - 1] ?? itemPath;
    } else {
      displayPath = itemPath;
      name = itemPath.split('/').pop() ?? itemPath;
    }

    items.push({
      path: displayPath,
      name,
      isDirectory: isDir,
      size,
      compressedSize,
      modificationDate: date,
      permissions: undefined,
      crc,
      compressionMethod: method ?? 'LZMA2',
    });
  }

  return items;
}

function parseHashOutput(
  output: string,
  filePaths: string[],
  algorithm: string
): FileHashResult[] {
  const results: FileHashResult[] = [];
  const lines = output.split('\n');
  const prefix = algorithm.toUpperCase();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.toUpperCase().startsWith(prefix)) continue;

    const parts = trimmed.split(/\s+/);
    // parts: [algorithm, "for", "data:", hash, filename...]
    if (parts.length < 4) continue;

    const hash = parts[3];
    const fileName = parts.slice(4).join(' ');

    const matchedPath = filePaths.find((fp) => {
      const base = require('path').basename(fp);
      return base === fileName || fp.endsWith(fileName);
    });

    if (matchedPath) {
      results.push({
        filePath: matchedPath,
        fileName: require('path').basename(matchedPath),
        algorithm,
        hash,
      });
    }
  }

  return results;
}
