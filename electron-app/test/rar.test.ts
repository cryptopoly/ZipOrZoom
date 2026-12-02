// RAR: encrypted listing, password-aware and strict testing, literal selective extract.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { listRarWithUnrar } from '../src/main/services/rarHandler';
import { exec, listFiles, needs, tempDir, tool, writeTree } from './helpers';

const skip = needs('rar');
const PASSWORD = 'secret pw';
const NAMES = ['two  spaces.txt', 'naïve café.txt', 'plain.txt'];

function makeRar(root: string, name: string, files: Record<string, string>, extraArgs: string[] = []): string {
  const src = path.join(root, `src-${name}`);
  writeTree(src, files);
  const archive = path.join(root, name);
  exec(tool('rar')!, ['a', '-idq', ...extraArgs, '--', archive, ...Object.keys(files)], src);
  return archive;
}

const filesOf = (names: string[]) => Object.fromEntries(names.map((n) => [n, `content of ${n}`]));
const sortedNfc = (values: string[]) => values.map((v) => v.normalize('NFC')).sort();

test('rar with encrypted headers lists real names with the password', { skip }, async () => {
  const root = tempDir();
  const archive = makeRar(root, 'hp.rar', filesOf(NAMES), [`-hp${PASSWORD}`]);
  const items = await ArchiveService.listContents(archive, PASSWORD);
  assert.deepEqual(sortedNfc(items.map((i) => i.path)), sortedNfc(NAMES));
});

test('rar with encrypted headers: no password / wrong password give typed errors', { skip }, async () => {
  const root = tempDir();
  const archive = makeRar(root, 'hp.rar', filesOf(NAMES), [`-hp${PASSWORD}`]);
  await assert.rejects(ArchiveService.listContents(archive), { code: 'passwordRequired' });
  await assert.rejects(ArchiveService.listContents(archive, 'wrong'), { code: 'incorrectPassword' });
});

for (const flag of ['-p', '-hp']) {
  test(`rar test honours the password (${flag})`, { skip }, async () => {
    const root = tempDir();
    const archive = makeRar(root, 'enc.rar', filesOf(NAMES), [`${flag}${PASSWORD}`]);
    assert.equal((await ArchiveService.test(archive, PASSWORD)).success, true, 'right password');
    assert.equal((await ArchiveService.test(archive, 'wrong')).success, false, 'wrong password');
  });
}

test('rar test fails on a truncated archive', { skip }, async () => {
  const root = tempDir();
  const archive = makeRar(root, 'ok.rar', { 'data.bin': 'x'.repeat(50_000) }, ['-m0']);
  const truncated = path.join(root, 'truncated.rar');
  const bytes = fs.readFileSync(archive);
  fs.writeFileSync(truncated, bytes.subarray(0, bytes.length - 8));
  assert.equal((await ArchiveService.test(archive)).success, true);
  assert.equal((await ArchiveService.test(truncated)).success, false);
});

test('rar test fails on corrupted data', { skip }, async () => {
  const root = tempDir();
  const archive = makeRar(root, 'ok.rar', { 'data.txt': 'hello '.repeat(20_000), 'b.txt': 'b' }, ['-m3']);
  const bytes = fs.readFileSync(archive);
  bytes.write('XXXX', Math.floor(bytes.length / 2), 'latin1');
  const corrupted = path.join(root, 'corrupted.rar');
  fs.writeFileSync(corrupted, bytes);
  assert.equal((await ArchiveService.test(corrupted)).success, false);
});

const GLOB_FILES = {
  'file1.txt': '1',
  'file?.txt': 'q',
  'a.txt': 'a',
  'b.txt': 'b',
  '[ab].txt': 'bracket',
  '*.txt': 'star',
};

for (const selected of ['file?.txt', '[ab].txt', '*.txt']) {
  test(`rar: selective extract of "${selected}" is literal`, { skip }, async () => {
    const root = tempDir();
    const archive = makeRar(root, 'glob.rar', GLOB_FILES);
    const dest = path.join(root, 'out');
    await ArchiveService.extract(archive, {
      destination: dest,
      overwriteExisting: true,
      preservePermissions: true,
      selectedPaths: [selected],
    });
    assert.deepEqual(listFiles(dest), [selected]);
    assert.equal(fs.readFileSync(path.join(dest, selected), 'utf-8'), GLOB_FILES[selected as keyof typeof GLOB_FILES]);
  });
}

test('rar: unrar fallback listing keeps exact names and handles encrypted headers', { skip: needs('rar', 'unrar') }, async () => {
  const root = tempDir();
  const plain = makeRar(root, 'plain.rar', { ...filesOf(NAMES), 'dir/inner.txt': 'x' });
  const plainItems = await listRarWithUnrar(plain, tool('unrar')!);
  assert.deepEqual(
    sortedNfc(plainItems.map((i) => i.path)),
    sortedNfc([...NAMES, 'dir/inner.txt'])
  );

  const encrypted = makeRar(root, 'hp.rar', filesOf(NAMES), [`-hp${PASSWORD}`]);
  const encItems = await listRarWithUnrar(encrypted, tool('unrar')!, PASSWORD);
  assert.deepEqual(sortedNfc(encItems.map((i) => i.path)), sortedNfc(NAMES));
  await assert.rejects(listRarWithUnrar(encrypted, tool('unrar')!), { code: 'passwordRequired' });
  await assert.rejects(listRarWithUnrar(encrypted, tool('unrar')!, 'wrong'), { code: 'incorrectPassword' });
});
