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
    const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
    const killer = spawn(taskkill, ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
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
  /** Piped into the child's stdin instead of `stdinData`. */
  stdinStream?: NodeJS.ReadableStream;
  /** Stream stdout to this file instead of buffering it in memory. */
  stdoutFile?: string;
  signal?: AbortSignal;
  allowProgress?: boolean;
}

/**
 * Environment for tools whose output we parse: English messages, UTF-8 names.
 * (Plain `C` makes unrar print `?` and bsdtar print octal escapes for non-ASCII.)
 */
export function parseableEnv(): NodeJS.ProcessEnv {
  return { ...process.env, LC_ALL: 'C.UTF-8', LANG: 'C.UTF-8' };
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

  let outputError: Error | undefined;
  let outputDone: Promise<void> = Promise.resolve();
  if (options?.stdoutFile && proc.stdout) {
    const out = fs.createWriteStream(options.stdoutFile);
    outputDone = new Promise((resolve) => {
      out.on('close', resolve);
      out.on('error', (err) => {
        outputError = err;
        killProcessTree(proc);
        resolve();
      });
    });
    proc.stdout.pipe(out);
  } else {
    proc.stdout?.on('data', (chunk: Buffer) => {
      stdoutChunks.push(chunk);
      if (progressInjected && onProgress) {
        const percent = parseProgressPercent(chunk.toString('utf-8'));
        if (percent !== null) onProgress(percent);
      }
    });
  }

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
    void outputDone.then(() => {
      if (settled) return;
      settled = true;
      if (cancelled) {
        onError(new OperationCancelledError());
        return;
      }
      if (outputError) {
        onError(outputError);
        return;
      }
      onDone(
        code ?? 1,
        Buffer.concat(stdoutChunks),
        Buffer.concat(stderrChunks).toString('utf-8'),
        progressInjected
      );
    });
  });

  if (options?.stdinStream && proc.stdin) {
    const source = options.stdinStream;
    const sink = proc.stdin;
    // If the child stops reading early, keep draining the source so the
    // producer finishes normally instead of dying on EPIPE.
    const detach = () => {
      source.unpipe(sink);
      source.resume();
    };
    sink.on('error', detach);
    sink.on('close', detach);
    source.pipe(sink);
    return;
  }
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
 * Run a process with stdout streamed straight to `outputPath` (never held in
 * memory). The returned `stdout` is always empty.
 */
export async function runToFile(
  executable: string,
  args: string[],
  outputPath: string,
  options?: { cwd?: string; env?: NodeJS.ProcessEnv; signal?: AbortSignal; removeOnFailure?: boolean }
): Promise<ProcessResult> {
  const cleanup = () => {
    if (options?.removeOnFailure) fs.rmSync(outputPath, { force: true });
  };
  return new Promise((resolve, reject) => {
    spawnTracked(executable, args, { ...options, stdoutFile: outputPath }, (exitCode, _stdout, stderr) => {
      if (exitCode !== 0) cleanup();
      resolve({ exitCode, stdout: '', stderr, succeeded: exitCode === 0 });
    }, (err) => {
      cleanup();
      reject(err);
    });
  });
}

export interface PipedProcessResult extends ProcessResult {
  producerExitCode: number;
  producerStderr: string;
}

/**
 * Run `producer | consumer`: producer stdout streams into consumer stdin.
 * Both children are tracked for cancellation. `stdout`/`stderr` and
 * `succeeded` describe the consumer; `succeeded` also requires the producer
 * to exit 0. With `stdoutFile` the consumer's stdout streams to that file
 * (and `stdout` is empty).
 */
export async function runPiped(
  producer: { executable: string; args: string[]; cwd?: string },
  consumer: { executable: string; args: string[] },
  options?: { env?: NodeJS.ProcessEnv; signal?: AbortSignal; stdoutFile?: string }
): Promise<PipedProcessResult> {
  const context = operationStorage.getStore();
  const signal = options?.signal ?? context?.signal;
  if (signal?.aborted) throw new OperationCancelledError();

  const proc = spawn(producer.executable, producer.args, {
    cwd: producer.cwd,
    env: options?.env ?? process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  activeChildren.add(proc);
  const abort = () => killProcessTree(proc);
  signal?.addEventListener('abort', abort, { once: true });

  const producerStderr: Buffer[] = [];
  proc.stderr?.on('data', (chunk: Buffer) => producerStderr.push(chunk));
  const producerDone = new Promise<number>((resolve, reject) => {
    proc.on('error', reject);
    proc.on('close', (code) => {
      activeChildren.delete(proc);
      signal?.removeEventListener('abort', abort);
      resolve(code ?? 1);
    });
  });
  // Keep a rejected producer from going unhandled while the consumer runs.
  producerDone.catch(() => undefined);

  let consumerResult: ProcessResult;
  try {
    consumerResult = await new Promise<ProcessResult>((resolve, reject) => {
      spawnTracked(consumer.executable, consumer.args, { env: options?.env, signal, stdinStream: proc.stdout!, stdoutFile: options?.stdoutFile }, (exitCode, stdout, stderr) => {
        resolve({ exitCode, stdout: stdout.toString('utf-8'), stderr, succeeded: exitCode === 0 });
      }, reject);
    });
  } catch (err) {
    killProcessTree(proc);
    throw err;
  }

  const producerExitCode = await producerDone;
  if (signal?.aborted) throw new OperationCancelledError();
  return {
    ...consumerResult,
    succeeded: consumerResult.succeeded && producerExitCode === 0,
    producerExitCode,
    producerStderr: Buffer.concat(producerStderr).toString('utf-8'),
  };
}

/** True when `file` is an existing file we may execute. */
function isExecutableFile(file: string): boolean {
  try {
    if (!fs.statSync(file).isFile()) return false;
    fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Find a CLI tool in common system paths.
 * Returns an absolute path if found, null otherwise. Never returns a
 * cwd-relative name, so a planted `7z.exe` in the working directory is ignored.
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
    const exeName = name.toLowerCase().endsWith('.exe') ? name : `${name}.exe`;

    searchPaths = [
      path.join(programFiles, '7-Zip', exeName),
      path.join(programFilesX86, '7-Zip', exeName),
      path.join(programFiles, 'WinRAR', exeName),
      path.join(programFilesX86, 'WinRAR', exeName),
    ];

    if (localAppData) {
      searchPaths.push(path.join(localAppData, '7-Zip', exeName));
    }
  } else {
    searchPaths = [
      `/usr/bin/${name}`,
      `/usr/local/bin/${name}`,
    ];
  }

  for (const fullPath of searchPaths) {
    if (!path.isAbsolute(fullPath)) continue;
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
 * Directories that may hold the bundled 7-Zip, in priority order:
 * `<resources>/7zip` in packaged builds, then `vendor/7zip/<platform>-<arch>`
 * (filled by scripts/fetch-7zip.cjs) when running from the source tree.
 */
export function bundledSevenZipDirs(): string[] {
  const dirs: string[] = [];
  const resourcesPath = (process as { resourcesPath?: string }).resourcesPath;
  if (resourcesPath) {
    dirs.push(path.join(resourcesPath, '7zip'));
  }
  if (!__dirname.includes('app.asar')) {
    const target = `${process.platform}-${process.arch}`;
    // dist/main/services (app build) and .test-dist/src/main/services (tests).
    dirs.push(path.resolve(__dirname, '..', '..', '..', 'vendor', '7zip', target));
    dirs.push(path.resolve(__dirname, '..', '..', '..', '..', 'vendor', '7zip', target));
  }
  return dirs;
}

export interface SevenZipResolveOptions {
  bundledDirs: string[];
  bundledName: string;
  systemNames: string[];
  findSystemTool: (name: string) => string | null;
}

/** Bundled 7-Zip first, then system copies. Only absolute paths are returned. */
export function resolveSevenZip(options: SevenZipResolveOptions): string | null {
  for (const dir of options.bundledDirs) {
    if (!path.isAbsolute(dir)) continue;
    const candidate = path.join(dir, options.bundledName);
    if (isExecutableFile(candidate)) return candidate;
  }
  for (const name of options.systemNames) {
    const found = options.findSystemTool(name);
    if (found && path.isAbsolute(found)) return found;
  }
  return null;
}

/** Absolute path of the 7-Zip console binary to use, or null when none exists. */
export function findSevenZip(): string | null {
  const windows = process.platform === 'win32';
  return resolveSevenZip({
    bundledDirs: bundledSevenZipDirs(),
    bundledName: windows ? '7z.exe' : '7zz',
    systemNames: windows ? ['7z'] : ['7zz', '7z'],
    findSystemTool: findTool,
  });
}

/**
 * Use the system `which` (Unix) or `where` (Windows) command to find a tool on PATH.
 * On Windows `$PATH:` stops `where` from searching the current directory, and
 * any relative or current-directory result is dropped.
 */
export async function which(name: string): Promise<string | null> {
  const windows = process.platform === 'win32';
  // Absolute `where.exe`: a bare name would be searched in the current directory first.
  const cmd = windows
    ? path.join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'where.exe')
    : 'which';
  const query = windows ? `$PATH:${name}` : name;
  return new Promise((resolve) => {
    execFile(cmd, [query], (error, stdout) => {
      if (error || !stdout.trim()) {
        resolve(null);
        return;
      }
      // `where` on Windows can return multiple lines; take the first safe one.
      const cwd = path.resolve(process.cwd());
      const match = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line && path.isAbsolute(line) && path.resolve(path.dirname(line)) !== cwd);
      resolve(match ?? null);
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
