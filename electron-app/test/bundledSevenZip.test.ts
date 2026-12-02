import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { bundledSevenZipDirs, findSevenZip, findTool, resolveSevenZip } from '../src/main/services/processRunner';
import { ArchiveService } from '../src/main/services/archiveService';
import { listFiles, tempDir, writeTree } from './helpers';

function fakeBinary(dir: string, name: string): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, '#!/bin/sh\n');
  fs.chmodSync(file, 0o755);
  return file;
}

function withPlatform<T>(value: NodeJS.Platform, fn: () => T): T {
  const original = Object.getOwnPropertyDescriptor(process, 'platform')!;
  Object.defineProperty(process, 'platform', { ...original, value });
  try {
    return fn();
  } finally {
    Object.defineProperty(process, 'platform', original);
  }
}

test('bundled 7-Zip wins over a system copy', () => {
  const root = tempDir();
  const bundled = fakeBinary(path.join(root, 'resources', '7zip'), '7zz');
  const system = fakeBinary(path.join(root, 'usr', 'bin'), '7zz');
  const resolved = resolveSevenZip({
    bundledDirs: [path.join(root, 'missing'), path.dirname(bundled)],
    bundledName: '7zz',
    systemNames: ['7zz', '7z'],
    findSystemTool: () => system,
  });
  assert.equal(resolved, bundled);
});

test('system 7-Zip is used when no bundled copy exists', () => {
  const root = tempDir();
  const system = fakeBinary(path.join(root, 'usr', 'bin'), '7z');
  const asked: string[] = [];
  const resolved = resolveSevenZip({
    bundledDirs: [path.join(root, 'resources', '7zip')],
    bundledName: '7zz',
    systemNames: ['7zz', '7z'],
    findSystemTool: (name) => {
      asked.push(name);
      return name === '7z' ? system : null;
    },
  });
  assert.equal(resolved, system);
  assert.deepEqual(asked, ['7zz', '7z']);
});

test('relative bundled dirs and relative system results are ignored', () => {
  const root = tempDir();
  const cwd = process.cwd();
  process.chdir(root);
  try {
    fakeBinary(path.join(root, 'rel'), '7zz');
    const resolved = resolveSevenZip({
      bundledDirs: ['rel'],
      bundledName: '7zz',
      systemNames: ['7z'],
      findSystemTool: () => '7z.exe',
    });
    assert.equal(resolved, null);
  } finally {
    process.chdir(cwd);
  }
});

test('Windows findTool never returns a cwd-relative 7z.exe', () => {
  const root = tempDir();
  const cwd = process.cwd();
  const saved = { ProgramFiles: process.env.ProgramFiles, LOCALAPPDATA: process.env.LOCALAPPDATA };
  process.chdir(root);
  try {
    fakeBinary(root, '7z.exe');
    process.env.ProgramFiles = path.join(root, 'pf');
    delete process.env.LOCALAPPDATA;
    assert.equal(withPlatform('win32', () => findTool('7z')), null);

    const installed = fakeBinary(path.join(root, 'pf', '7-Zip'), '7z.exe');
    assert.equal(withPlatform('win32', () => findTool('7z')), installed);
    assert.equal(withPlatform('win32', () => findTool('7z.exe')), installed);
  } finally {
    process.chdir(cwd);
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('bundled 7-Zip search dirs are absolute', () => {
  for (const dir of bundledSevenZipDirs()) {
    assert.ok(path.isAbsolute(dir), dir);
  }
});

// Integration: the binary fetched by scripts/fetch-7zip.cjs (npm run fetch:7zip).
const vendorBinary = bundledSevenZipDirs()
  .map((dir) => path.join(dir, process.platform === 'win32' ? '7z.exe' : '7zz'))
  .find((file) => fs.existsSync(file));
const skipVendor = vendorBinary ? false : 'skipped: bundled 7-Zip not fetched (run npm run fetch:7zip)';

test('findSevenZip resolves to the fetched vendor binary in dev', { skip: skipVendor }, () => {
  assert.equal(findSevenZip(), vendorBinary);
  assert.match(vendorBinary!, /vendor[\\/]7zip[\\/]/);
});

for (const format of ['sevenZip', 'zip'] as const) {
  test(`bundled 7-Zip round trips a ${format} archive`, { skip: skipVendor }, async () => {
    const root = tempDir('zoz-bundled');
    const src = path.join(root, 'src');
    writeTree(src, { 'a.txt': 'alpha', 'dir/b.txt': 'beta' });
    const archive = path.join(root, format === 'zip' ? 'out.zip' : 'out.7z');

    // A password forces the 7-Zip path for ZIP too (AES-256).
    await ArchiveService.create(
      archive,
      [path.join(src, 'a.txt'), path.join(src, 'dir')],
      { format, compressionLevel: 5, password: 'pw' }
    );
    assert.ok(fs.existsSync(archive));

    const dest = path.join(root, 'dest');
    await ArchiveService.extract(archive, { destination: dest, overwriteExisting: true, preservePermissions: true, password: 'pw' });
    assert.deepEqual(listFiles(dest).sort(), ['a.txt', 'dir/b.txt']);
    assert.equal(fs.readFileSync(path.join(dest, 'dir', 'b.txt'), 'utf8'), 'beta');
  });
}
