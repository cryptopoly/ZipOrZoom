import * as fs from 'fs';
import { run, runPiped, findSevenZip, parseableEnv } from './processRunner';
import type {
  ArchiveItem, ExtractOptions, CreateArchiveOptions, FileHashResult,
} from './types';
import { resolveArchiveSourceContext } from './archiveSourceContext';
import { formatProcessFailure, PasswordRequiredError, IncorrectPasswordError } from './processError';

function getToolPath(): string | null {
  return findSevenZip();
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
    return listWithSevenZip(archivePath, { password });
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

    const result = await run(tool, args, { env: parseableEnv() });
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

    // Exit code 0 means every entry decoded with a matching CRC.
    const result = await run(tool, args, { env: parseableEnv() });
    return { success: result.succeeded, output: result.stdout + result.stderr };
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
 *
 * Passwords go on argv for every tool (7-Zip, unzip/zip, rar/unrar): none of
 * them reads a password from a pipe or file non-interactively. Without `-p`,
 * 7-Zip prompts on the controlling terminal, not on a stdin pipe we could
 * feed. argv is visible to same-user processes (e.g. `ps`) while the tool runs.
 */
function passwordSwitch(password?: string): string {
  return `-p${password ?? ''}`;
}

function throwIfPasswordProblem(
  result: { stdout: string; stderr: string },
  password?: string
): void {
  // 7-Zip uses exit code 2 for every fatal error, so only the (never
  // localised) message tells a password problem apart from corruption.
  const output = `${result.stdout}\n${result.stderr}`;
  if (/Wrong password|Cannot open encrypted archive|Data Error in encrypted file/.test(output)) {
    throw password ? new IncorrectPasswordError() : new PasswordRequiredError();
  }
}

export interface SevenZipListOptions {
  password?: string;
  /** Force the archive type (`zip`, `tar`, `rar`, ...). */
  type?: string;
  /** Read the archive from this process's stdout (e.g. a decompressor). */
  producer?: { executable: string; args: string[] };
  /** Strip a leading `./` from entry paths (tar convention). */
  stripDotSlash?: boolean;
}

/**
 * List any archive 7-Zip can read with `l -slt -ba`: one `Key = value` block
 * per entry, so names come through byte-exact (spaces, non-ASCII, and no
 * symlink/hardlink suffixes).
 */
export async function listWithSevenZip(archivePath: string, options: SevenZipListOptions = {}): Promise<ArchiveItem[]> {
  const tool = getToolPath();
  if (!tool) throw new Error('7zip not found. Install it via Homebrew: brew install 7zip');

  // UTF-8 output: on Windows 7-Zip otherwise prints names in the OEM code page.
  const args: string[] = ['l', '-slt', '-ba', '-sccUTF-8', passwordSwitch(options.password)];
  if (options.type) args.push(`-t${options.type}`);

  let result;
  if (options.producer) {
    args.push('-si');
    const piped = await runPiped(options.producer, { executable: tool, args }, { env: parseableEnv() });
    if (piped.producerExitCode !== 0) {
      throw new Error(formatProcessFailure('Failed to list archive contents', {
        exitCode: piped.producerExitCode,
        stderr: piped.producerStderr,
      }));
    }
    result = piped;
  } else {
    args.push('--', archivePath);
    result = await run(tool, args, { env: parseableEnv() });
  }

  throwIfPasswordProblem(result, options.password);
  if (!result.succeeded) {
    throw new Error(formatProcessFailure('Failed to list archive contents', result));
  }

  return parseTechnicalListing(result.stdout, options.stripDotSlash ?? false, process.platform === 'win32');
}

/** Unix mode string (e.g. `rw-r--r--`) from a 7-Zip `Attributes` value. */
function unixPermissions(attributes: string): string | undefined {
  const match = /[-dlbcps]([-r][-w][-xsS][-r][-w][-xsS][-r][-w][-xtT])/.exec(attributes);
  return match?.[1];
}

/**
 * `windowsSeparators`: 7-Zip on Windows prints entry paths with `\`, which
 * cannot be part of a Windows file name, so it is mapped back to `/`.
 */
export function parseTechnicalListing(output: string, stripDotSlash = false, windowsSeparators = false): ArchiveItem[] {
  // `l -slt` prints an archive header block and a `----------` line before
  // the entries; `-ba` omits both. Each entry is a block of `Key = value`
  // lines separated by blank lines. Values are kept verbatim (never trimmed).
  const items: ArchiveItem[] = [];
  let normalized = output.replace(/\r\n/g, '\n');
  const separator = normalized.search(/^-{10}$/m);
  if (separator !== -1) {
    normalized = normalized.slice(separator).replace(/^-+\n/, '');
  }

  for (const block of normalized.split('\n\n')) {
    const fields = new Map<string, string>();
    for (const line of block.split('\n')) {
      const eq = line.indexOf(' = ');
      if (eq > 0 && !fields.has(line.slice(0, eq))) {
        fields.set(line.slice(0, eq), line.slice(eq + 3));
      }
    }

    let itemPath = fields.get('Path');
    if (itemPath === undefined) continue;
    if (windowsSeparators) itemPath = itemPath.replace(/\\/g, '/');
    if (stripDotSlash) {
      while (itemPath.startsWith('./')) itemPath = itemPath.slice(2);
    }
    if (!itemPath.length || itemPath === '.') continue;

    const attributes = fields.get('Attributes') ?? '';
    const isDir = fields.get('Folder') === '+' || attributes.startsWith('D') || itemPath.endsWith('/');

    let date: string | undefined;
    const modified = fields.get('Modified');
    if (modified) {
      // yyyy-MM-dd HH:mm:ss[.fraction]; keep milliseconds at most
      const parsed = Date.parse(modified.replace(' ', 'T').replace(/(\.\d{3})\d+$/, '$1'));
      if (!isNaN(parsed)) date = new Date(parsed).toISOString();
    }

    const trimmedPath = itemPath.replace(/\/+$/, '');
    const displayPath = isDir ? `${trimmedPath}/` : itemPath;
    const name = trimmedPath.split('/').pop() || trimmedPath;

    items.push({
      path: displayPath,
      name,
      isDirectory: isDir,
      size: parseInt(fields.get('Size') ?? '', 10) || 0,
      compressedSize: parseInt(fields.get('Packed Size') ?? '', 10) || 0,
      modificationDate: date,
      permissions: unixPermissions(attributes),
      crc: fields.get('CRC') || undefined,
      compressionMethod: fields.get('Method') || undefined,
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
