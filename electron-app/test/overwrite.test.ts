// overwriteExisting:false must never replace an existing file.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { SkippedExistingFilesError } from '../src/main/services/processError';
import type { ArchiveFormat } from '../src/main/services/types';
import { needs, needsCompressor, needsSevenZip, tempDir, writeTree } from './helpers';

const cases: Array<{ name: string; format: ArchiveFormat; ext: string; password?: string; skip: string | false; reportsSkipped?: boolean }> = [
  { name: 'zip', format: 'zip', ext: 'zip', skip: needs('zip', 'unzip'), reportsSkipped: true },
  { name: 'zip (AES, via 7-Zip)', format: 'zip', ext: 'zip', password: 'pw', skip: needs('zip', 'unzip') || needsSevenZip() },
  { name: 'tar', format: 'tar', ext: 'tar', skip: false },
  { name: 'tar.gz', format: 'tarGz', ext: 'tar.gz', skip: false },
  { name: 'tar.zst', format: 'tarZst', ext: 'tar.zst', skip: needs('zstd') },
  { name: '7z', format: 'sevenZip', ext: '7z', skip: needsSevenZip() },
  { name: 'rar (bsdtar)', format: 'rar', ext: 'rar', skip: needs('rar') },
  { name: 'rar (unrar, encrypted)', format: 'rar', ext: 'rar', password: 'pw', skip: needs('rar', 'unrar') },
];

for (const { name, format, ext, password, skip, reportsSkipped } of cases) {
  test(`${name}: overwriteExisting:false keeps existing files and adds missing ones`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'src');
    writeTree(src, { 'a.txt': 'original-a', 'b.txt': 'original-b' });
    const archive = path.join(root, `ow.${ext}`);
    await ArchiveService.create(archive, [path.join(src, 'a.txt'), path.join(src, 'b.txt')], {
      format, compressionLevel: 6, password,
    });

    const dest = path.join(root, 'out');
    const base = { destination: dest, preservePermissions: true, password };
    await ArchiveService.extract(archive, { ...base, overwriteExisting: true });

    fs.writeFileSync(path.join(dest, 'a.txt'), 'CHANGED');
    fs.rmSync(path.join(dest, 'b.txt'));

    const second = ArchiveService.extract(archive, { ...base, overwriteExisting: false });
    if (reportsSkipped) {
      await assert.rejects(second, (err: unknown) => {
        assert.ok(err instanceof SkippedExistingFilesError, `got ${String(err)}`);
        assert.deepEqual(err.skipped, ['a.txt']);
        return true;
      });
    } else {
      await second;
    }
    assert.equal(fs.readFileSync(path.join(dest, 'a.txt'), 'utf-8'), 'CHANGED', 'existing file overwritten');
    assert.equal(fs.readFileSync(path.join(dest, 'b.txt'), 'utf-8'), 'original-b', 'missing file not extracted');

    await ArchiveService.extract(archive, { ...base, overwriteExisting: true });
    assert.equal(fs.readFileSync(path.join(dest, 'a.txt'), 'utf-8'), 'original-a', 'overwrite:true did not replace');
  });
}

for (const { format, skip } of [
  { format: 'gz' as ArchiveFormat, skip: needsCompressor('gzip') },
  { format: 'zst' as ArchiveFormat, skip: needs('zstd') },
]) {
  test(`${format}: overwriteExisting:false refuses to replace the output file`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'data.txt');
    fs.writeFileSync(src, 'original');
    const archive = path.join(root, `data.txt.${format}`);
    await ArchiveService.create(archive, [src], { format, compressionLevel: 6 });

    const dest = path.join(root, 'out');
    writeTree(dest, { 'data.txt': 'CHANGED' });

    await assert.rejects(
      ArchiveService.extract(archive, { destination: dest, preservePermissions: true, overwriteExisting: false }),
      /already exists/
    );
    assert.equal(fs.readFileSync(path.join(dest, 'data.txt'), 'utf-8'), 'CHANGED');

    await ArchiveService.extract(archive, { destination: dest, preservePermissions: true, overwriteExisting: true });
    assert.equal(fs.readFileSync(path.join(dest, 'data.txt'), 'utf-8'), 'original');
  });
}
