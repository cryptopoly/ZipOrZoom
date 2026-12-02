import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { PasswordRequiredError, IncorrectPasswordError } from '../src/main/services/processError';
import { exec, needsSevenZip, sevenZip, tempDir, writeTree } from './helpers';

const skip = needsSevenZip();

function make7z(root: string, extraArgs: string[] = []): string {
  const src = path.join(root, 'src');
  writeTree(src, { 'a.txt': 'alpha', 'dir/b.txt': 'beta' });
  fs.mkdirSync(path.join(src, 'empty'));
  const archive = path.join(root, 'test.7z');
  exec(sevenZip()!, ['a', ...extraArgs, archive, 'a.txt', 'dir', 'empty'], src);
  return archive;
}

test('7z listing ignores the archive header block', { skip }, async () => {
  const root = tempDir();
  const archive = make7z(root);
  const items = await ArchiveService.listContents(archive);
  const paths = items.map((item) => item.path).sort();
  assert.deepEqual(paths, ['a.txt', 'dir/', 'dir/b.txt', 'empty/']);
});

test('7z listing detects directories from Attributes', { skip }, async () => {
  const root = tempDir();
  const archive = make7z(root);
  const items = await ArchiveService.listContents(archive);
  const byPath = new Map(items.map((item) => [item.path, item]));
  assert.equal(byPath.get('dir/')?.isDirectory, true);
  assert.equal(byPath.get('empty/')?.isDirectory, true);
  assert.equal(byPath.get('a.txt')?.isDirectory, false);
  assert.equal(byPath.get('a.txt')?.size, 5);
});

test('7z extract works end to end', { skip }, async () => {
  const root = tempDir();
  const archive = make7z(root);
  const dest = path.join(root, 'out');
  await ArchiveService.extract(archive, { destination: dest, overwriteExisting: true, preservePermissions: true });
  assert.equal(fs.readFileSync(path.join(dest, 'dir/b.txt'), 'utf-8'), 'beta');
  assert.ok(fs.statSync(path.join(dest, 'empty')).isDirectory());
});

test('7z test reports success', { skip }, async () => {
  const root = tempDir();
  const archive = make7z(root);
  const result = await ArchiveService.test(archive);
  assert.equal(result.success, true);
});

test('7z header-encrypted archive without password gives password-required error', { skip }, async () => {
  const root = tempDir();
  const archive = make7z(root, ['-psecret', '-mhe=on']);
  await assert.rejects(ArchiveService.listContents(archive), (err: unknown) => {
    assert.ok(err instanceof PasswordRequiredError, `got ${String(err)}`);
    return true;
  });
});

test('7z header-encrypted archive with wrong password gives incorrect-password error', { skip }, async () => {
  const root = tempDir();
  const archive = make7z(root, ['-psecret', '-mhe=on']);
  await assert.rejects(ArchiveService.listContents(archive, 'nope'), IncorrectPasswordError);
  const items = await ArchiveService.listContents(archive, 'secret');
  assert.ok(items.some((item) => item.path === 'a.txt'));
});

test('7z data-encrypted archive extract without password gives password-required error', { skip }, async () => {
  const root = tempDir();
  const archive = make7z(root, ['-psecret']);
  const dest = path.join(root, 'out');
  await assert.rejects(
    ArchiveService.extract(archive, { destination: dest, overwriteExisting: true, preservePermissions: true }),
    PasswordRequiredError
  );
});
