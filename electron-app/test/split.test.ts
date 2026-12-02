// Split into `.partNNN` volumes, clean up only our own stale parts, and join them back.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { SplitArchiveService } from '../src/main/services/splitArchiveService';
import { tempDir } from './helpers';

function makeFile(root: string, name: string, size: number): { file: string; data: Buffer } {
  const file = path.join(root, name);
  const data = crypto.randomBytes(size);
  fs.writeFileSync(file, data);
  return { file, data };
}

test('split names volumes <name>.part001, .part002, ...', async () => {
  const root = tempDir();
  const { file } = makeFile(root, 'a.zip', 2500);
  const parts = await SplitArchiveService.split(file, 1000);
  assert.deepEqual(parts.map((p) => path.basename(p)), ['a.zip.part001', 'a.zip.part002', 'a.zip.part003']);
  assert.deepEqual(parts.map((p) => fs.statSync(p).size), [1000, 1000, 500]);
});

test('split removes stale parts but leaves unrelated files alone', async () => {
  const root = tempDir();
  const { file } = makeFile(root, 'a.zip', 2500);
  const unrelated = ['a.zip.partial', 'a.zip.part1', 'a.zip.part0001', 'a.zip.part001.txt', 'a.zip.parts', 'b.zip.part001'];
  for (const name of unrelated) fs.writeFileSync(path.join(root, name), 'keep');
  fs.writeFileSync(path.join(root, 'a.zip.part009'), 'stale');

  await SplitArchiveService.split(file, 1000);

  for (const name of unrelated) {
    assert.equal(fs.readFileSync(path.join(root, name), 'utf-8'), 'keep', `${name} was touched`);
  }
  assert.equal(fs.existsSync(path.join(root, 'a.zip.part009')), false, 'stale part kept');
});

test('join rebuilds the original byte for byte from any part of the set', async () => {
  const root = tempDir();
  const { file, data } = makeFile(root, 'a.zip', 2_500_000);
  const parts = await SplitArchiveService.split(file, 1_000_000);
  fs.rmSync(file);

  const joined = await SplitArchiveService.join(parts[1]);
  assert.equal(joined, file);
  assert.ok(fs.readFileSync(joined).equals(data));
});

test('join writes to an explicit output path', async () => {
  const root = tempDir();
  const { file, data } = makeFile(root, 'a.zip', 3000);
  const parts = await SplitArchiveService.split(file, 1000);
  const output = path.join(root, 'out', 'rebuilt.zip');
  assert.equal(await SplitArchiveService.join(parts[0], output), output);
  assert.ok(fs.readFileSync(output).equals(data));
});

test('join refuses a set with a missing part', async () => {
  const root = tempDir();
  const { file } = makeFile(root, 'a.zip', 3000);
  const parts = await SplitArchiveService.split(file, 1000);
  fs.rmSync(file);
  fs.rmSync(parts[1]);
  await assert.rejects(SplitArchiveService.join(parts[0]), /part002 is missing/);
  assert.equal(fs.existsSync(file), false);
});

test('join refuses to overwrite an existing file', async () => {
  const root = tempDir();
  const { file } = makeFile(root, 'a.zip', 3000);
  const parts = await SplitArchiveService.split(file, 1000);
  await assert.rejects(SplitArchiveService.join(parts[0]), /already exists/);
});

test('join rejects a path that is not a .partNNN volume', async () => {
  const root = tempDir();
  const { file } = makeFile(root, 'a.zip', 10);
  await assert.rejects(SplitArchiveService.join(file), /not a split volume/i);
});

test('splitVolumeBase recognises .partNNN names only', () => {
  const dir = path.resolve('/x');
  assert.equal(SplitArchiveService.splitVolumeBase(path.join(dir, 'a.zip.part001')), path.join(dir, 'a.zip'));
  assert.equal(SplitArchiveService.splitVolumeBase(path.join(dir, 'a.zip.part1')), null);
  assert.equal(SplitArchiveService.splitVolumeBase(path.join(dir, 'a.zip')), null);
});
