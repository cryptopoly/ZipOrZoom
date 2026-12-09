// Compression level validation, single-file sizes, RAR comments, exit-code based errors.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { RarHandler } from '../src/main/services/rarHandler';
import type { ArchiveFormat } from '../src/main/services/types';
import { exec, needs, needsCompressor, needsSevenZip, tempDir, tool, writeTree } from './helpers';

const CONTENT = Array.from({ length: 20_000 }, (_, i) => `${i + 1}`).join('\n') + '\n';

function source(root: string): string {
  writeTree(root, { 'data.txt': CONTENT });
  return path.join(root, 'data.txt');
}

for (const level of [10, -1, 2.5, Number.NaN]) {
  for (const format of ['gz', 'zip', 'tarXz'] as ArchiveFormat[]) {
    test(`${format}: compression level ${level} is rejected`, { skip: format === 'zip' ? needs('zip') : false }, async () => {
      const root = tempDir();
      const output = path.join(root, `out.${format}`);
      await assert.rejects(
        ArchiveService.create(output, [source(root)], { format, compressionLevel: level }),
        /compression level/i
      );
      assert.equal(fs.existsSync(output), false);
    });
  }
}

const levelZeroCases: Array<{ format: ArchiveFormat; ext: string; skip: string | false }> = [
  { format: 'bz2', ext: 'bz2', skip: needsCompressor('bzip2') },
  { format: 'tarBz2', ext: 'tar.bz2', skip: needsCompressor('bzip2') },
  { format: 'gz', ext: 'gz', skip: needsCompressor('gzip') },
  { format: 'zst', ext: 'zst', skip: needs('zstd') },
  { format: 'lz4', ext: 'lz4', skip: needs('lz4') },
];

for (const { format, ext, skip } of levelZeroCases) {
  test(`${format}: compression level 0 works`, { skip }, async () => {
    const root = tempDir();
    const output = path.join(root, `data.txt.${ext}`);
    await ArchiveService.create(output, [source(root)], { format, compressionLevel: 0 });
    assert.equal((await ArchiveService.test(output)).success, true);
  });
}

const sizeCases: Array<{ format: ArchiveFormat; ext: string; skip: string | false }> = [
  { format: 'gz', ext: 'gz', skip: needsCompressor('gzip') },
  { format: 'xz', ext: 'xz', skip: needsCompressor('xz') },
  { format: 'zst', ext: 'zst', skip: needs('zstd') },
];

for (const { format, ext, skip } of sizeCases) {
  test(`${format}: single-file listing reports the uncompressed size`, { skip }, async () => {
    const root = tempDir();
    const output = path.join(root, `data.txt.${ext}`);
    await ArchiveService.create(output, [source(root)], { format, compressionLevel: 6 });
    const [item] = await ArchiveService.listContents(output);
    assert.equal(item.path, 'data.txt');
    assert.equal(item.size, Buffer.byteLength(CONTENT));
    assert.equal(item.compressedSize, fs.statSync(output).size);
  });
}

test('rar archive comment round trips', { skip: needs('rar') }, async () => {
  const root = tempDir();
  const output = path.join(root, 'c.rar');
  await ArchiveService.create(output, [source(root)], { format: 'rar', compressionLevel: 6, archiveComment: 'hello comment' });
  assert.equal(await RarHandler.readComment(output), 'hello comment');

  const multi = path.join(root, 'multi.rar');
  await ArchiveService.create(multi, [path.join(root, 'data.txt')], { format: 'rar', compressionLevel: 6, archiveComment: 'line one\nline two' });
  assert.equal(await RarHandler.readComment(multi), 'line one\nline two');
});

test('zip (ZipCrypto) extract without a password gives a password-required error', { skip: needs('zip', 'unzip') }, async () => {
  const root = tempDir();
  const archive = path.join(root, 'zc.zip');
  source(root);
  exec(tool('zip')!, ['-q', '-P', 'pw', archive, 'data.txt'], root);
  const dest = path.join(root, 'out');
  const opts = { destination: dest, overwriteExisting: true, preservePermissions: true };
  await assert.rejects(ArchiveService.extract(archive, opts), { code: 'passwordRequired' });
  await assert.rejects(ArchiveService.extract(archive, { ...opts, password: 'wrong' }), { code: 'incorrectPassword' });
});

test('zip (AES) extract without a password gives a password-required error', { skip: needsSevenZip() }, async () => {
  const root = tempDir();
  const archive = path.join(root, 'aes.zip');
  await ArchiveService.create(archive, [source(root)], { format: 'zip', compressionLevel: 6, password: 'pw' });
  const dest = path.join(root, 'out');
  await assert.rejects(
    ArchiveService.extract(archive, { destination: dest, overwriteExisting: true, preservePermissions: true }),
    { code: 'passwordRequired' }
  );
});
