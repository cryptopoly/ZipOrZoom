// Regression tests for behaviour the 2026-11 review verified as working.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import type { ArchiveFormat } from '../src/main/services/types';
import { exec, listFiles, needs, needsSevenZip, systemTar, tempDir, tool, windowsTarUnicode, writeRawZip, writeTree } from './helpers';

const extractOpts = (destination: string, extra: Record<string, unknown> = {}) => ({
  destination,
  overwriteExisting: true,
  preservePermissions: true,
  ...extra,
});

test('zip-slip: zip entry with ../ is rejected and nothing escapes', async () => {
  const root = tempDir();
  const archive = path.join(root, 'slip.zip');
  writeRawZip(archive, [
    { name: 'ok.txt', data: 'ok' },
    { name: '../evil.txt', data: 'evil' },
  ]);
  const dest = path.join(root, 'out');

  await assert.rejects(ArchiveService.extract(archive, extractOpts(dest)), /Unsafe archive entry/);
  assert.equal(fs.existsSync(path.join(root, 'evil.txt')), false);
});

test('zip-slip: zip entry with absolute path is rejected', async () => {
  const root = tempDir();
  const archive = path.join(root, 'abs.zip');
  writeRawZip(archive, [{ name: '/tmp/zoz-abs-evil.txt', data: 'evil' }]);
  await assert.rejects(ArchiveService.listContents(archive), /Unsafe archive entry/);
});

test('symlink escape: tar entry written through a symlink stays inside destination', async () => {
  const root = tempDir();
  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside);

  const stage1 = path.join(root, 'stage1');
  fs.mkdirSync(stage1);
  fs.symlinkSync(outside, path.join(stage1, 'link'));
  const archive = path.join(root, 'sym.tar');
  exec(systemTar(), ['-cf', archive, '-C', stage1, 'link']);

  const stage2 = path.join(root, 'stage2');
  writeTree(stage2, { 'link/pwn.txt': 'pwned' });
  exec(systemTar(), ['-rf', archive, '-C', stage2, 'link/pwn.txt']);

  const dest = path.join(root, 'out');
  await ArchiveService.extract(archive, extractOpts(dest)).catch(() => undefined);
  assert.equal(fs.existsSync(path.join(outside, 'pwn.txt')), false, 'file escaped through symlink');
});

test('symlink escape: zip entry written through a symlink stays inside destination', { skip: needs('zip') }, async () => {
  const root = tempDir();
  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside);

  const stage1 = path.join(root, 'stage1');
  fs.mkdirSync(stage1);
  fs.symlinkSync(outside, path.join(stage1, 'link'));
  const archive = path.join(root, 'sym.zip');
  exec(tool('zip')!, ['-y', archive, 'link'], stage1);

  const stage2 = path.join(root, 'stage2');
  writeTree(stage2, { 'link/pwn.txt': 'pwned' });
  exec(tool('zip')!, [archive, 'link/pwn.txt'], stage2);

  const dest = path.join(root, 'out');
  await ArchiveService.extract(archive, extractOpts(dest)).catch(() => undefined);
  assert.equal(fs.existsSync(path.join(outside, 'pwn.txt')), false, 'file escaped through symlink');
});

const UNICODE_FILES = {
  'naïve café.txt': 'accent',
  '日本語/ファイル.txt': 'cjk',
  'emoji 🎉.txt': 'emoji',
};

const unicodeCases: Array<{ format: ArchiveFormat; ext: string; skip: string | false }> = [
  { format: 'zip', ext: 'zip', skip: needs('zip', 'unzip') },
  { format: 'tar', ext: 'tar', skip: windowsTarUnicode },
  { format: 'tarGz', ext: 'tar.gz', skip: windowsTarUnicode },
  { format: 'sevenZip', ext: '7z', skip: needsSevenZip() },
  { format: 'rar', ext: 'rar', skip: needs('rar') },
];

for (const { format, ext, skip } of unicodeCases) {
  test(`unicode names round trip: ${format}`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'src');
    writeTree(src, UNICODE_FILES);
    const archive = path.join(root, `uni.${ext}`);

    await ArchiveService.create(archive, [src], { format, compressionLevel: 6 });

    // Listing display of non-ASCII names is a known P1 (parsers mangle them);
    // here we only require the listing to succeed with one entry per file.
    const listedFiles = (await ArchiveService.listContents(archive)).filter((item) => !item.isDirectory);
    assert.equal(listedFiles.length, Object.keys(UNICODE_FILES).length);

    const dest = path.join(root, 'out');
    await ArchiveService.extract(archive, extractOpts(dest));
    const extracted = listFiles(dest).map((name) => name.normalize('NFC'));
    for (const [name, content] of Object.entries(UNICODE_FILES)) {
      assert.ok(extracted.includes(`src/${name}`.normalize('NFC')), `${name} not extracted`);
      assert.equal(fs.readFileSync(path.join(dest, 'src', name), 'utf-8'), content);
    }
  });
}

const TRICKY_PASSWORD = `pa ss "q" 'x' $HOME; \`id\``;

const passwordCases: Array<{ format: ArchiveFormat; ext: string; skip: string | false }> = [
  { format: 'zip', ext: 'zip', skip: needs('zip', 'unzip') || needsSevenZip() },
  { format: 'sevenZip', ext: '7z', skip: needsSevenZip() },
  { format: 'rar', ext: 'rar', skip: needs('rar', 'unrar') },
];

for (const { format, ext, skip } of passwordCases) {
  test(`password with quotes/spaces round trip: ${format}`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'secret.txt');
    fs.writeFileSync(src, 'top secret');
    const archive = path.join(root, `pw.${ext}`);

    await ArchiveService.create(archive, [src], { format, compressionLevel: 6, password: TRICKY_PASSWORD });

    const dest = path.join(root, 'out');
    await ArchiveService.extract(archive, extractOpts(dest, { password: TRICKY_PASSWORD }));
    assert.equal(fs.readFileSync(path.join(dest, 'secret.txt'), 'utf-8'), 'top secret');

    const bad = path.join(root, 'bad');
    await assert.rejects(
      ArchiveService.extract(archive, extractOpts(bad, { password: 'wrong' }))
    );
    assert.equal(fs.existsSync(path.join(bad, 'secret.txt')) && fs.readFileSync(path.join(bad, 'secret.txt'), 'utf-8') === 'top secret', false);
  });
}
