// Windows creates and reads tar, gzip, bzip2 and xz with the bundled 7-Zip
// (its tar.exe crashes on non-ASCII names; gzip/bzip2/xz are not installed).
// The Windows code path is forced here so every OS exercises it.
import { after, before, test } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { setWindowsArchiveTools } from '../src/main/services/windowsArchiveTools';
import type { ArchiveFormat } from '../src/main/services/types';
import { exec, listFiles, needs, needsSevenZip, sevenZip, systemTar, tempDir, tool, writeTree } from './helpers';

const skip = needsSevenZip();
const windows = process.platform === 'win32';

before(() => setWindowsArchiveTools(true));
after(() => setWindowsArchiveTools(undefined));

const FILES: Record<string, string> = {
  'naïve café.txt': 'accent',
  '日本語/ファイル.txt': 'cjk',
  'emoji 🎉.txt': 'emoji',
  '-dash.txt': 'dash',
  '@at.txt': 'at',
  'plain/a.txt': 'a',
};

const opts = (destination: string, extra: Record<string, unknown> = {}) => ({
  destination,
  overwriteExisting: true,
  preservePermissions: true,
  ...extra,
});

function makeSource(root: string): string {
  const src = path.join(root, 'src');
  writeTree(src, FILES);
  fs.mkdirSync(path.join(src, 'empty'));
  return src;
}

function nfc(names: string[]): string[] {
  return names.map((name) => name.normalize('NFC')).sort();
}

const EXPECTED_FILES = nfc(Object.keys(FILES).map((name) => `src/${name}`));

const tarCases: Array<{ format: ArchiveFormat; ext: string; tarFlag: string }> = [
  { format: 'tar', ext: 'tar', tarFlag: '' },
  { format: 'tarGz', ext: 'tar.gz', tarFlag: 'z' },
  { format: 'tarBz2', ext: 'tar.bz2', tarFlag: 'j' },
  { format: 'tarXz', ext: 'tar.xz', tarFlag: 'J' },
];

for (const { format, ext, tarFlag } of tarCases) {
  for (const level of [0, 6, 9]) {
    test(`7-Zip ${format} (level ${level}) round trips non-ASCII names, dash operands and empty dirs`, { skip }, async () => {
      const root = tempDir();
      const src = makeSource(root);
      const archive = path.join(root, `uni.${ext}`);
      await ArchiveService.create(archive, [src], { format, compressionLevel: level });

      const listed = await ArchiveService.listContents(archive);
      assert.deepEqual(nfc(listed.filter((item) => !item.isDirectory).map((item) => item.path)), EXPECTED_FILES);
      assert.ok(listed.some((item) => item.isDirectory && item.path === 'src/empty/'), 'empty dir not stored');

      const tested = await ArchiveService.test(archive);
      assert.equal(tested.success, true, tested.output);

      const dest = path.join(root, 'out');
      await ArchiveService.extract(archive, opts(dest));
      assert.deepEqual(nfc(listFiles(dest)), EXPECTED_FILES);
      assert.ok(fs.statSync(path.join(dest, 'src', 'empty')).isDirectory());
      for (const [name, content] of Object.entries(FILES)) {
        assert.equal(fs.readFileSync(path.join(dest, 'src', name), 'utf-8'), content);
      }
    });
  }

  // The system tar must read 7-Zip's names back (Windows tar.exe mangles non-ASCII).
  test(`7-Zip ${format} names read back with the system tar`, { skip: skip || (windows ? 'skipped: Windows tar.exe mangles non-ASCII names' : false) }, async () => {
    const root = tempDir();
    const src = makeSource(root);
    const archive = path.join(root, `uni.${ext}`);
    await ArchiveService.create(archive, [src], { format, compressionLevel: 6 });

    const dest = path.join(root, 'out');
    fs.mkdirSync(dest);
    exec(systemTar(), [`-x${tarFlag}f`, archive, '-C', dest]);
    assert.deepEqual(nfc(listFiles(dest)), EXPECTED_FILES);
    assert.ok(fs.statSync(path.join(dest, 'src', 'empty')).isDirectory());
  });

  test(`7-Zip ${format}: selective extract matches ./-prefixed names and keeps existing files`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'src');
    writeTree(src, { 'a.txt': 'a', 'b.txt': 'b', 'dir/c.txt': 'c' });
    const archive = path.join(root, `dot.${ext}`);
    const plain = path.join(root, 'dot.tar');
    tarCreate(['-cf', plain, '-C', src, '.']);
    if (format === 'tar') {
      fs.renameSync(plain, archive);
    } else {
      // Compress with 7-Zip (the only compressor Windows has) through the app itself.
      const type = { tarGz: 'gzip', tarBz2: 'bzip2', tarXz: 'xz' }[format as 'tarGz' | 'tarBz2' | 'tarXz'];
      fs.writeFileSync(archive, exec7zBinary(['a', `-t${type}`, '-an', '-so', '--', plain]));
    }

    const dest = path.join(root, 'out');
    await ArchiveService.extract(archive, opts(dest, { selectedPaths: ['a.txt', 'dir/'] }));
    assert.deepEqual(listFiles(dest), ['a.txt', 'dir/c.txt']);

    fs.writeFileSync(path.join(dest, 'a.txt'), 'CHANGED');
    await ArchiveService.extract(archive, opts(dest, { overwriteExisting: false }));
    assert.equal(fs.readFileSync(path.join(dest, 'a.txt'), 'utf-8'), 'CHANGED');
    assert.deepEqual(listFiles(dest), ['a.txt', 'b.txt', 'dir/c.txt']);
  });
}

/** System tar without macOS AppleDouble (`._name`) entries. */
function tarCreate(args: string[]): void {
  execFileSync(systemTar(), args, { stdio: 'ignore', env: { ...process.env, COPYFILE_DISABLE: '1' } });
}

function exec7zBinary(args: string[]): Buffer {
  return execFileSync(sevenZip()!, args, { stdio: ['ignore', 'pipe', 'pipe'] });
}

const standaloneCases: Array<{ format: ArchiveFormat; ext: string; toolName: string }> = [
  { format: 'gz', ext: 'gz', toolName: 'gzip' },
  { format: 'bz2', ext: 'bz2', toolName: 'bzip2' },
  { format: 'xz', ext: 'xz', toolName: 'xz' },
];

const CONTENT = Array.from({ length: 20_000 }, (_, i) => `${i + 1}`).join('\n') + '\n';

for (const { format, ext, toolName } of standaloneCases) {
  for (const level of [0, 6, 9]) {
    test(`7-Zip standalone ${format} (level ${level}) creates, tests and extracts`, { skip }, async () => {
      const root = tempDir();
      const input = path.join(root, 'naïve data.txt');
      fs.writeFileSync(input, CONTENT);
      const archive = path.join(root, `naïve data.txt.${ext}`);
      await ArchiveService.create(archive, [input], { format, compressionLevel: level });
      assert.ok(fs.statSync(archive).size < Buffer.byteLength(CONTENT));

      const tested = await ArchiveService.test(archive);
      assert.equal(tested.success, true, tested.output);

      const dest = path.join(root, 'out');
      await ArchiveService.extract(archive, opts(dest));
      assert.equal(fs.readFileSync(path.join(dest, 'naïve data.txt'), 'utf-8'), CONTENT);

      // The real compressor reads 7-Zip's output (where it is installed).
      const real = tool(toolName);
      if (real) {
        assert.equal(exec(real, ['-d', '-c', archive]), CONTENT);
      }
    });
  }

  test(`7-Zip standalone ${format}: a corrupt file fails the test and extraction leaves nothing`, { skip }, async () => {
    const root = tempDir();
    const input = path.join(root, 'data.txt');
    fs.writeFileSync(input, CONTENT);
    const archive = path.join(root, `data.txt.${ext}`);
    await ArchiveService.create(archive, [input], { format, compressionLevel: 6 });
    const bytes = fs.readFileSync(archive);
    fs.writeFileSync(archive, bytes.subarray(0, Math.floor(bytes.length / 2)));

    assert.equal((await ArchiveService.test(archive)).success, false);
    const dest = path.join(root, 'out');
    await assert.rejects(ArchiveService.extract(archive, opts(dest)));
    assert.equal(fs.existsSync(path.join(dest, 'data.txt')), false);
  });
}

test('7-Zip standalone gz: overwriteExisting:false refuses to replace the output file', { skip }, async () => {
  const root = tempDir();
  const input = path.join(root, 'data.txt');
  fs.writeFileSync(input, 'original');
  const archive = path.join(root, 'data.txt.gz');
  await ArchiveService.create(archive, [input], { format: 'gz', compressionLevel: 6 });
  const dest = path.join(root, 'out');
  writeTree(dest, { 'data.txt': 'CHANGED' });
  await assert.rejects(ArchiveService.extract(archive, opts(dest, { overwriteExisting: false })), /already exists/);
  assert.equal(fs.readFileSync(path.join(dest, 'data.txt'), 'utf-8'), 'CHANGED');
});

test('7-Zip reads tar.zst and .zst (no zstd tool on Windows)', { skip: skip || needs('zstd') }, async () => {
  const root = tempDir();
  const src = path.join(root, 'src');
  writeTree(src, { 'a.txt': 'alpha', 'dir/b.txt': 'beta' });
  const plain = path.join(root, 'plain.tar');
  tarCreate(['-cf', plain, '-C', root, 'src']);
  const tarZst = path.join(root, 'fixture.tar.zst');
  exec(tool('zstd')!, ['-q', '-f', '-o', tarZst, plain]);
  const zst = path.join(root, 'plain.tar.zst.copy.zst');
  exec(tool('zstd')!, ['-q', '-f', '-o', zst, plain]);

  assert.equal((await ArchiveService.test(tarZst)).success, true);
  await ArchiveService.extract(tarZst, opts(path.join(root, 'out')));
  assert.deepEqual(listFiles(path.join(root, 'out')), ['src/a.txt', 'src/dir/b.txt']);

  assert.equal((await ArchiveService.test(zst)).success, true);
  await ArchiveService.extract(zst, opts(path.join(root, 'single')));
  assert.deepEqual(fs.readFileSync(path.join(root, 'single', 'plain.tar.zst.copy')), fs.readFileSync(plain));
});

for (const format of ['tarZst', 'tarBr', 'tarLz4', 'zst', 'br', 'lz4'] as ArchiveFormat[]) {
  test(`${format} creation on Windows fails with a typed unsupported error`, async () => {
    const root = tempDir();
    const input = path.join(root, 'data.txt');
    fs.writeFileSync(input, 'data');
    const output = path.join(root, `data.${format}`);
    await assert.rejects(
      ArchiveService.create(output, [input], { format, compressionLevel: 6 }),
      (err: Error & { code?: string }) => {
        assert.equal(err.code, 'unsupportedFormat');
        assert.match(err.message, /is not supported on Windows yet/);
        return true;
      }
    );
    assert.equal(fs.existsSync(output), false);
  });
}

for (const { format, ext } of [
  { format: 'tarBr', ext: 'tar.br' },
  { format: 'tarLz4', ext: 'tar.lz4' },
  { format: 'br', ext: 'br' },
  { format: 'lz4', ext: 'lz4' },
]) {
  test(`${format} reading on Windows fails with a typed unsupported error`, async () => {
    const root = tempDir();
    const archive = path.join(root, `data.${ext}`);
    fs.writeFileSync(archive, 'not really compressed');
    const unsupported = { code: 'unsupportedFormat', message: /is not supported on Windows yet/ };
    await assert.rejects(ArchiveService.listContents(archive), unsupported);
    await assert.rejects(ArchiveService.extract(archive, opts(path.join(root, 'out'))), unsupported);
    await assert.rejects(ArchiveService.test(archive), unsupported);
  });
}
