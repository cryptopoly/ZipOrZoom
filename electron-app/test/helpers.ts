import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
import { execFileSync } from 'child_process';

import * as processRunner from '../src/main/services/processRunner';

// Captured at load: some tests swap these on the module to force fallbacks.
const appFindTool = processRunner.findTool;
const appFindSevenZip = processRunner.findSevenZip;

/**
 * Absolute path of a CLI tool, or null when it is not installed. Uses the
 * app's own lookup, so a test skips exactly when the app cannot use the tool.
 */
export function tool(name: string): string | null {
  return appFindTool(name);
}

/** The system tar the app runs (bsdtar on macOS and Windows, usually GNU tar on Linux). */
export function systemTar(): string {
  return process.platform === 'win32'
    ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
    : '/usr/bin/tar';
}

/**
 * Windows tar.exe (bsdtar) exits with an access violation when it archives
 * files with non-ASCII names, so tar creation with such names cannot pass there.
 */
export const windowsTarUnicode: string | false = process.platform === 'win32'
  ? 'skipped: Windows tar.exe crashes archiving non-ASCII file names'
  : false;

/** node:test `skip` value: false when every tool exists, otherwise a clear message. */
export function needs(...names: string[]): string | false {
  const missing = names.filter((name) => !tool(name));
  return missing.length ? `skipped: missing tool(s) ${missing.join(', ')}` : false;
}

export function sevenZip(): string | null {
  return appFindSevenZip();
}

export function needsSevenZip(): string | false {
  return sevenZip() ? false : 'skipped: missing tool 7zz/7z';
}

/** Fresh temp dir, removed when the process exits. */
export function tempDir(label = 'zoz'): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `${label}-`)));
  process.on('exit', () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  });
  return dir;
}

/** Write a tree of files: { 'a.txt': 'x', 'dir/b.txt': 'y' }. */
export function writeTree(root: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
}

export function exec(file: string, args: string[], cwd?: string): string {
  return execFileSync(file, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf-8');
}

/** List every file (relative, '/'-separated) below root. */
export function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(root, full).split(path.sep).join('/'));
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out.sort();
}

/**
 * Minimal stored (uncompressed) ZIP writer, used to craft archives that the
 * zip CLI refuses to build (e.g. entries named `../evil.txt`).
 */
export function writeRawZip(target: string, entries: Array<{ name: string; data: string }>): void {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf-8');
    const data = Buffer.from(entry.data, 'utf-8');
    const crc = (zlib as unknown as { crc32(input: Buffer): number }).crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + data.length;
  }

  const centralBuffer = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);

  fs.writeFileSync(target, Buffer.concat([...locals, centralBuffer, end]));
}
