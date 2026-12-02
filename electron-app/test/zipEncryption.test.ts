// Encrypted ZIP must be AES-256, never ZipCrypto.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import * as processRunner from '../src/main/services/processRunner';
import { exec, needs, needsSevenZip, sevenZip, tempDir, writeTree } from './helpers';

const skip = needs('zip', 'unzip') || needsSevenZip();

function makeSource(root: string): string {
  const src = path.join(root, 'src');
  writeTree(src, { 'a.txt': 'alpha', 'dir/b.txt': 'beta' });
  return src;
}

test('encrypted zip uses AES-256 for every file entry', { skip }, async () => {
  const root = tempDir();
  const archive = path.join(root, 'aes.zip');
  await ArchiveService.create(archive, [makeSource(root)], { format: 'zip', compressionLevel: 6, password: 'pw' });

  const listing = exec(sevenZip()!, ['l', '-slt', '-ppw', archive]);
  const blocks = listing.split(/^-{10}$/m)[1].split('\n\n');
  const encrypted = blocks.filter((block) => /^Encrypted = \+$/m.test(block));
  assert.equal(encrypted.length, 2, listing);
  for (const block of encrypted) {
    assert.match(block, /^Method = .*AES-256/m, `entry not AES-256:\n${block}`);
  }
  assert.doesNotMatch(listing, /ZipCrypto/);
});

test('encrypted zip round trips and rejects a wrong password', { skip }, async () => {
  const root = tempDir();
  const archive = path.join(root, 'aes.zip');
  await ArchiveService.create(archive, [makeSource(root)], { format: 'zip', compressionLevel: 6, password: 'pw' });

  const listed = (await ArchiveService.listContents(archive, 'pw')).map((item) => item.path).sort();
  assert.ok(listed.includes('src/a.txt') && listed.includes('src/dir/b.txt'), listed.join(', '));

  assert.equal((await ArchiveService.test(archive, 'pw')).success, true);
  assert.equal((await ArchiveService.test(archive, 'bad')).success, false);

  const dest = path.join(root, 'out');
  await ArchiveService.extract(archive, { destination: dest, overwriteExisting: true, preservePermissions: true, password: 'pw' });
  assert.equal(fs.readFileSync(path.join(dest, 'src/dir/b.txt'), 'utf-8'), 'beta');

  const sel = path.join(root, 'sel');
  await ArchiveService.extract(archive, {
    destination: sel, overwriteExisting: true, preservePermissions: true, password: 'pw', selectedPaths: ['src/dir/'],
  });
  assert.equal(fs.readFileSync(path.join(sel, 'src/dir/b.txt'), 'utf-8'), 'beta');
  assert.equal(fs.existsSync(path.join(sel, 'src/a.txt')), false);
});

test('encrypted zip keeps an archive comment', { skip }, async () => {
  const root = tempDir();
  const archive = path.join(root, 'aes.zip');
  await ArchiveService.create(archive, [makeSource(root)], {
    format: 'zip', compressionLevel: 6, password: 'pw', archiveComment: 'hello comment',
  });
  const comment = exec('/usr/bin/unzip', ['-z', archive]);
  assert.match(comment, /hello comment/);
  assert.match(exec(sevenZip()!, ['l', '-slt', '-ppw', archive]), /AES-256/);
});

test('encrypted zip without 7-Zip fails clearly instead of using ZipCrypto', { skip: needs('zip') }, async () => {
  const root = tempDir();
  const archive = path.join(root, 'aes.zip');
  const realFindTool = processRunner.findTool;
  (processRunner as { findTool: typeof realFindTool }).findTool = (name: string) =>
    /^7z/.test(name) ? null : realFindTool(name);
  try {
    await assert.rejects(
      ArchiveService.create(archive, [makeSource(root)], { format: 'zip', compressionLevel: 6, password: 'pw' }),
      /AES-256.*7-Zip|7-Zip.*AES-256/
    );
  } finally {
    (processRunner as { findTool: typeof realFindTool }).findTool = realFindTool;
  }
  assert.equal(fs.existsSync(archive), false, 'an archive was written anyway');
});
