import { spawn, execFile, type ChildProcess } from 'child_process';
import { AsyncLocalStorage } from 'async_hooks';
import * as fs from 'fs';
import * as path from 'path';

export interface ProcessResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  succeeded: boolean;
}

export interface RawProcessResult {
  exitCode: number;
  stdoutBuffer: Buffer;
  stderr: string;
  succeeded: boolean;
}

/**
 * Per-operation context for cancellation and progress. IPC handlers wrap long
 * operations in `runWithOperation` so every child spawned underneath (by any
 * archive handler) inherits the AbortSignal and progress callback without the
 * handlers having to thread them through.
 */
export interface OperationContext {
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}

const operationStorage = new AsyncLocalStorage<OperationContext>();

export function runWithOperation<T>(context: OperationContext, fn: () => Promise<T>): Promise<T> {
  return operationStorage.run(context, fn);
}

export class OperationCancelledError extends Error {
  constructor() {
    super('Operation cancelled');
    this.name = 'AbortError';
  }
}

const activeChildren = new Set<ChildProcess>();

/** Kill a child and everything it spawned. */
export function killProcessTree(proc: ChildProcess): void {
  if (proc.pid === undefined || proc.exitCode !== null || proc.signalCode !== null) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    killer.on('error', () => proc.kill());
    return;
  }
  // Children are spawned detached, so each one leads its own process group.
  try {
    process.kill(-proc.pid, 'SIGTERM');
  } catch {
    proc.kill('SIGTERM');
  }
  const pid = proc.pid;
  const timer = setTimeout(() => {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      // Group already gone.
    }
  }, 2000);
  timer.unref();
  proc.once('close', () => clearTimeout(timer));
}

/** Kill every child process still running (used on app quit). */
export function killAllChildren(): void {
  for (const proc of activeChildren) {
    killProcessTree(proc);
  }
}

const SEVEN_ZIP_NAMES = new Set(['7z', '7za', '7zz', '7zr', '7z.exe', '7za.exe', '7zz.exe']);
const SEVEN_ZIP_PROGRESS_COMMANDS = new Set(['a', 'x', 'e', 'u']);

/** Add `-bsp1` (progress to stdout) to 7-Zip add/extract commands. */
export function withSevenZipProgressArgs(executable: string, args: string[]): string[] {
  const name = path.basename(executable).toLowerCase();
  if (!SEVEN_ZIP_NAMES.has(name) || !SEVEN_ZIP_PROGRESS_COMMANDS.has(args[0])) {
    return args;
  }
  return [args[0], '-bsp1', ...args.slice(1)];
}

/** Last percentage in a chunk of 7-Zip progress output, or null. */
export function parseProgressPercent(text: string): number | null {
  const matches = text.match(/(\d{1,3})%/g);
  if (!matches) return null;
  const value = Number.parseInt(matches[matches.length - 1], 10);
  return value >= 0 && value <= 100 ? value : null;
}

/** Drop 7-Zip progress lines (they redraw with backspaces) from captured stdout. */
function stripProgressLines(text: string): string {
  return text
    .split('\n')
    .filter((line) => !line.includes('\b'))
    .join('\n');
}

interface SpawnTrackedOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  stdinData?: Buffer;
  signal?: AbortSignal;
  allowProgress?: boolean;
}

function spawnTracked(
  executable: string,
  args: string[],
  options: SpawnTrackedOptions | undefined,
  onDone: (exitCode: number, stdout: Buffer, stderr: string, progressInjected: boolean) => void,
  onError: (err: Error) => void
): void {
  const context = operationStorage.getStore();
  const signal = options?.signal ?? context?.signal;
  const onProgress = options?.allowProgress ? context?.onProgress : undefined;

  if (signal?.aborted) {
    onError(new OperationCancelledError());
    return;
  }

  const finalArgs = onProgress ? withSevenZipProgressArgs(executable, args) : args;
  const progressInjected = finalArgs !== args;

  const proc = spawn(executable, finalArgs, {
    cwd: options?.cwd,
    env: options?.env ?? process.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    // Own process group on POSIX so cancellation can kill the whole tree.
    detached: process.platform !== 'win32',
  });
  activeChildren.add(proc);

  let cancelled = false;
  const abort = () => {
    cancelled = true;
    killProcessTree(proc);
  };
  signal?.addEventListener('abort', abort, { once: true });

  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];

  proc.stdout?.on('data', (chunk: Buffer) => {
    stdoutChunks.push(chunk);
    if (progressInjected && onProgress) {
      const percent = parseProgressPercent(chunk.toString('utf-8'));
      if (percent !== null) onProgress(percent);
    }
  });

  proc.stderr?.on('data', (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });

  // A child that exits without reading stdin makes writes fail with EPIPE.
  // Without a listener that error is thrown in the main process.
  proc.stdin?.on('error', () => {
    // The exit code reports the real outcome.
  });

  let settled = false;
  const finish = () => {
    activeChildren.delete(proc);
    signal?.removeEventListener('abort', abort);
  };

  proc.on('error', (err) => {
    finish();
    if (settled) return;
    settled = true;
    onError(err);
  });

  proc.on('close', (code) => {
    finish();
    if (settled) return;
    settled = true;
    if (cancelled) {
      onError(new OperationCancelledError());
      return;
    }
    onDone(
      code ?? 1,
      Buffer.concat(stdoutChunks),
      Buffer.concat(stderrChunks).toString('utf-8'),
      progressInjected
    );
  });

  if (options?.stdinData) {
    proc.stdin?.write(options.stdinData);
  }
  proc.stdin?.end();
}

/**
 * Cross-platform process runner — Node.js equivalent of Swift ProcessRunner.
 * Wraps child_process.spawn with Promise-based API.
 * Honours the AbortSignal from `options` or the surrounding `runWithOperation`.
 */
export async function run(
  executable: string,
  args: string[],
  options?: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    stdinData?: Buffer;
    signal?: AbortSignal;
  }
): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    spawnTracked(executable, args, { ...options, allowProgress: true }, (exitCode, stdoutBuffer, stderr, progressInjected) => {
      const rawStdout = stdoutBuffer.toString('utf-8');
      resolve({
        exitCode,
        stdout: progressInjected ? stripProgressLines(rawStdout) : rawStdout,
        stderr,
        succeeded: exitCode === 0,
      });
    }, reject);
  });
}

/**
 * Run a process and return raw stdout bytes (for binary output like compressed data).
 */
export async function runRaw(
  executable: string,
  args: string[],
  options?: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    signal?: AbortSignal;
  }
): Promise<RawProcessResult> {
  return new Promise((resolve, reject) => {
    // Never inject progress output into a raw binary stream.
    spawnTracked(executable, args, options, (exitCode, stdoutBuffer, stderr) => {
      resolve({
        exitCode,
        stdoutBuffer,
        stderr,
        succeeded: exitCode === 0,
      });
    }, reject);
  });
}

/**
 * Find a CLI tool in common system paths.
 * Returns the full path if found, null otherwise.
 */
export function findTool(name: string): string | null {
  const platform = process.platform;

  let searchPaths: string[];

  if (platform === 'darwin') {
    searchPaths = [
      `/usr/bin/${name}`,
      `/usr/local/bin/${name}`,
      `/opt/homebrew/bin/${name}`,
    ];
  } else if (platform === 'linux') {
    searchPaths = [
      `/usr/bin/${name}`,
      `/usr/local/bin/${name}`,
      `/snap/bin/${name}`,
    ];
  } else if (platform === 'win32') {
    const programFiles = process.env['ProgramFiles'] ?? 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
    const localAppData = process.env['LOCALAPPDATA'] ?? '';

    searchPaths = [
      path.join(programFiles, '7-Zip', `${name}.exe`),
      path.join(programFilesX86, '7-Zip', `${name}.exe`),
      path.join(programFiles, 'WinRAR', `${name}.exe`),
      path.join(programFilesX86, 'WinRAR', `${name}.exe`),
    ];

    if (localAppData) {
      searchPaths.push(path.join(localAppData, '7-Zip', `${name}.exe`));
    }

    // Also check name.exe directly for PATH lookup
    if (!name.endsWith('.exe')) {
      searchPaths.push(`${name}.exe`);
    }
  } else {
    searchPaths = [
      `/usr/bin/${name}`,
      `/usr/local/bin/${name}`,
    ];
  }

  for (const fullPath of searchPaths) {
    try {
      fs.accessSync(fullPath, fs.constants.X_OK);
      return fullPath;
    } catch {
      // Not found or not executable at this path
    }
  }

  return null;
}

/**
 * Use the system `which` (Unix) or `where` (Windows) command to find a tool on PATH.
 */
export async function which(name: string): Promise<string | null> {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  return new Promise((resolve) => {
    execFile(cmd, [name], (error, stdout) => {
      if (error || !stdout.trim()) {
        resolve(null);
      } else {
        // `where` on Windows can return multiple lines; take the first
        resolve(stdout.trim().split('\n')[0].trim());
      }
    });
  });
}

/**
 * Find a tool by checking common paths first, then falling back to `which`.
 */
export async function findToolAsync(name: string): Promise<string | null> {
  const found = findTool(name);
  if (found) return found;
  return which(name);
}
