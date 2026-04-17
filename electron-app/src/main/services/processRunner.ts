import { spawn, execFile } from 'child_process';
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
 * Cross-platform process runner — Node.js equivalent of Swift ProcessRunner.
 * Wraps child_process.spawn with Promise-based API.
 */
export async function run(
  executable: string,
  args: string[],
  options?: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    stdinData?: Buffer;
  }
): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn(executable, args, {
      cwd: options?.cwd,
      env: options?.env ?? process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutChunks.push(chunk);
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderrChunks.push(chunk);
    });

    proc.on('error', (err) => {
      reject(err);
    });

    proc.on('close', (code) => {
      const exitCode = code ?? 1;
      const stdout = Buffer.concat(stdoutChunks).toString('utf-8');
      const stderr = Buffer.concat(stderrChunks).toString('utf-8');
      resolve({
        exitCode,
        stdout,
        stderr,
        succeeded: exitCode === 0,
      });
    });

    if (options?.stdinData) {
      proc.stdin.write(options.stdinData);
      proc.stdin.end();
    } else {
      proc.stdin.end();
    }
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
  }
): Promise<RawProcessResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn(executable, args, {
      cwd: options?.cwd,
      env: options?.env ?? process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutChunks.push(chunk);
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderrChunks.push(chunk);
    });

    proc.on('error', (err) => {
      reject(err);
    });

    proc.on('close', (code) => {
      const exitCode = code ?? 1;
      const stdoutBuffer = Buffer.concat(stdoutChunks);
      const stderr = Buffer.concat(stderrChunks).toString('utf-8');
      resolve({
        exitCode,
        stdoutBuffer,
        stderr,
        succeeded: exitCode === 0,
      });
    });

    proc.stdin.end();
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
