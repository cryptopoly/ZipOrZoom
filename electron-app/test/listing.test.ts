// Listings must report the real entry names: no `?` for non-ASCII, no octal
// escapes, no collapsed or trimmed spaces, no symlink/hardlink suffixes.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import type { ArchiveFormat } from '../src/main/services/types';
import { exec, needs, tempDir, tool, windowsTarUnicode, writeRawZip, writeTree } from './helpers';

const TRICKY = ['two  spaces.txt', ' lead.txt', 'trail .txt', 'naïve café.txt', '日本語.txt'];

/** Sorted file/dir paths, ignoring macOS AppleDouble entries. */
function paths(items: Array<{ path: string; isDirectory: boolean }>): string[] {
  return items
    .map((item) => item.path.normalize('NFC'))
    .map((p, i) => (items[i].isDirectory && !p.endsWith('/') ? `${p}/` : p))
    .filter((p) => !/(^|\/)\._/.test(p))
    .sort();
}

test('zip listing keeps exact names', async () => {
  const root = tempDir();
  const archive = path.join(root, 'names.zip');
  writeRawZip(archive, TRICKY.map((name) => ({ name, data: name })));
  const items = await ArchiveService.listContents(archive);
  assert.deepEqual(paths(items), [...TRICKY].sort());
  const naive = items.find((item) => item.path.normalize('NFC') === 'naïve café.txt');
  assert.equal(naive?.size, Buffer.byteLength('naïve café.txt'));
});

test('zip listing rejects an entry whose real name escapes with a leading space', async () => {
  const root = tempDir();
  const archive = path.join(root, 'space-slip.zip');
  writeRawZip(archive, [{ name: 'ok.txt', data: 'ok' }, { name: ' ../evil.txt', data: 'evil' }]);
  await assert.rejects(ArchiveService.listContents(archive), /Unsafe archive entry/);
});

function makeTreeWithLinks(src: string): void {
  writeTree(src, Object.fromEntries(TRICKY.map((name) => [name, name])));
  writeTree(src, { 'd/f.txt': 'f' });
  fs.symlinkSync('../f.txt', path.join(src, 'd', 'link'));
  fs.linkSync(path.join(src, 'two  spaces.txt'), path.join(src, 'hard.txt'));
}

const EXPECTED_TAR = [
  'src/', 'src/d/', 'src/d/f.txt', 'src/d/link', 'src/hard.txt',
  ...TRICKY.map((name) => `src/${name}`),
].map((p) => p.normalize('NFC')).sort();

const tarCases: Array<{ format: ArchiveFormat; ext: string; skip: string | false }> = [
  { format: 'tar', ext: 'tar', skip: windowsTarUnicode },
  { format: 'tarGz', ext: 'tar.gz', skip: windowsTarUnicode },
  { format: 'tarBz2', ext: 'tar.bz2', skip: windowsTarUnicode },
  { format: 'tarXz', ext: 'tar.xz', skip: windowsTarUnicode },
  { format: 'tarZst', ext: 'tar.zst', skip: windowsTarUnicode || needs('zstd') },
  { format: 'tarLz4', ext: 'tar.lz4', skip: windowsTarUnicode || needs('lz4') },
  { format: 'tarBr', ext: 'tar.br', skip: windowsTarUnicode || needs('brotli') },
];

for (const { format, ext, skip } of tarCases) {
  test(`${format} listing keeps exact names and strips link suffixes`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'src');
    makeTreeWithLinks(src);
    const archive = path.join(root, `names.${ext}`);
    await ArchiveService.create(archive, [src], { format, compressionLevel: 6 });

    const items = await ArchiveService.listContents(archive);
    assert.deepEqual(paths(items), EXPECTED_TAR);
    for (const item of items) {
      assert.doesNotMatch(item.path, / -> | link to /);
    }
  });
}

test('rar listing keeps exact names', { skip: needs('rar') }, async () => {
  const root = tempDir();
  const src = path.join(root, 'src');
  writeTree(src, Object.fromEntries(TRICKY.map((name) => [name, name])));
  const archive = path.join(root, 'names.rar');
  exec(tool('rar')!, ['a', '-idq', '-r', '--', archive, 'src'], root);

  const items = await ArchiveService.listContents(archive);
  assert.deepEqual(
    paths(items).filter((p) => p !== 'src/'),
    TRICKY.map((name) => `src/${name}`.normalize('NFC')).sort()
  );
});
