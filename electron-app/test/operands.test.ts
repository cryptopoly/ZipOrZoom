// Operands that start with `-` must never be read as tool options.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { ArchiveWorkflowService } from '../src/main/services/archiveWorkflowService';
import type { ArchiveFormat } from '../src/main/services/types';
import { listFiles, needs, needsSevenZip, tempDir, writeTree } from './helpers';

const DASH_NAMES = ['-sdel', '-x', '-C'];

const cases: Array<{ format: ArchiveFormat; ext: string; skip: string | false }> = [
  { format: 'zip', ext: 'zip', skip: needs('zip', 'unzip') },
  { format: 'sevenZip', ext: '7z', skip: needsSevenZip() },
  { format: 'tar', ext: 'tar', skip: false },
  { format: 'tarGz', ext: 'tar.gz', skip: false },
  { format: 'tarZst', ext: 'tar.zst', skip: needs('zstd') },
  { format: 'rar', ext: 'rar', skip: needs('rar', 'unrar') },
];

const opts = (destination: string, extra: Record<string, unknown> = {}) => ({
  destination,
  overwriteExisting: true,
  preservePermissions: true,
  ...extra,
});

for (const { format, ext, skip } of cases) {
  test(`${format}: create with dash-named sources keeps them as files`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'src');
    writeTree(src, { 'notes.txt': 'notes', ...Object.fromEntries(DASH_NAMES.map((n) => [n, n])) });
    const archive = path.join(root, `out.${ext}`);

    await ArchiveService.create(
      archive,
      ['notes.txt', ...DASH_NAMES].map((name) => path.join(src, name)),
      { format, compressionLevel: 6 }
    );

    assert.equal(fs.readFileSync(path.join(src, 'notes.txt'), 'utf-8'), 'notes', 'source deleted or changed');
    for (const name of DASH_NAMES) {
      assert.ok(fs.existsSync(path.join(src, name)), `source ${name} deleted`);
    }

    const listed = (await ArchiveService.listContents(archive)).map((item) => item.path).sort();
    assert.deepEqual(listed, ['notes.txt', ...DASH_NAMES].sort());
  });

  test(`${format}: selective extract of dash-named entries`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'src');
    writeTree(src, { 'keep.txt': 'keep', ...Object.fromEntries(DASH_NAMES.map((n) => [n, n])) });
    const archive = path.join(root, `out.${ext}`);
    await ArchiveService.create(
      archive,
      ['keep.txt', ...DASH_NAMES].map((name) => path.join(src, name)),
      { format, compressionLevel: 6 }
    );

    const dest = path.join(root, 'out');
    await ArchiveService.extract(archive, opts(dest, { selectedPaths: DASH_NAMES }));
    assert.deepEqual(listFiles(dest), [...DASH_NAMES].sort());
    assert.equal(fs.readFileSync(path.join(dest, '-x'), 'utf-8'), '-x');
  });
}

test('recompress zip with dash-named entries to 7z keeps entries as files', { skip: needs('zip', 'unzip') || needsSevenZip() }, async () => {
  const root = tempDir();
  const src = path.join(root, 'src');
  writeTree(src, { 'a.txt': 'a', '-sdel': 'x', '-r': 'r' });
  const archive = path.join(root, 'in.zip');
  await ArchiveService.create(archive, ['a.txt', '-sdel', '-r'].map((n) => path.join(src, n)), { format: 'zip', compressionLevel: 6 });

  const output = await ArchiveWorkflowService.recompressArchive(archive, 'sevenZip');
  const listed = (await ArchiveService.listContents(output)).map((item) => item.path).sort();
  assert.deepEqual(listed, ['-r', '-sdel', 'a.txt']);
});

test('recompress zip with dash-named entries to tar keeps entries as files', { skip: needs('zip', 'unzip') }, async () => {
  const root = tempDir();
  const src = path.join(root, 'src');
  writeTree(src, { 'a.txt': 'a', '-C': 'c', '-T': 't' });
  const archive = path.join(root, 'in.zip');
  await ArchiveService.create(archive, ['a.txt', '-C', '-T'].map((n) => path.join(src, n)), { format: 'zip', compressionLevel: 6 });

  const output = await ArchiveWorkflowService.recompressArchive(archive, 'tar');
  const listed = (await ArchiveService.listContents(output)).map((item) => item.path).sort();
  assert.deepEqual(listed, ['-C', '-T', 'a.txt']);
});

test('zip delete of a dash-named entry', { skip: needs('zip', 'unzip') }, async () => {
  const root = tempDir();
  const src = path.join(root, 'src');
  writeTree(src, { 'a.txt': 'a', '-x': 'x' });
  const archive = path.join(root, 'in.zip');
  await ArchiveService.create(archive, ['a.txt', '-x'].map((n) => path.join(src, n)), { format: 'zip', compressionLevel: 6 });

  await ArchiveWorkflowService.deleteItemsFromArchive(archive, ['-x']);
  const listed = (await ArchiveService.listContents(archive)).map((item) => item.path);
  assert.deepEqual(listed, ['a.txt']);
});

test('zip password starting with "-" round trips', { skip: needs('zip', 'unzip') || needsSevenZip() }, async () => {
  const root = tempDir();
  const src = path.join(root, 'secret.txt');
  fs.writeFileSync(src, 'secret');
  const archive = path.join(root, 'pw.zip');
  const password = '-pw-x';

  await ArchiveService.create(archive, [src], { format: 'zip', compressionLevel: 6, password });
  const listed = await ArchiveService.listContents(archive, password);
  assert.deepEqual(listed.map((item) => item.path), ['secret.txt']);

  const tested = await ArchiveService.test(archive, password);
  assert.equal(tested.success, true, tested.output);

  const dest = path.join(root, 'out');
  await ArchiveService.extract(archive, opts(dest, { password }));
  assert.equal(fs.readFileSync(path.join(dest, 'secret.txt'), 'utf-8'), 'secret');
});
