// Batch: every archive is processed and reported; shared destinations get per-archive folders.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { ArchiveWorkflowService } from '../src/main/services/archiveWorkflowService';
import { listFiles, tempDir, writeTree } from './helpers';

async function makeTar(root: string, name: string, files: Record<string, string>): Promise<string> {
  const src = path.join(root, `src-${name}`);
  writeTree(src, files);
  const archive = path.join(root, name);
  await ArchiveService.create(archive, Object.keys(files).map((f) => path.join(src, f)), { format: 'tar', compressionLevel: 6 });
  return archive;
}

function makeBroken(root: string, name: string): string {
  const archive = path.join(root, name);
  fs.writeFileSync(archive, 'this is not an archive');
  return archive;
}

test('batch test checks every archive and reports all results', async () => {
  const root = tempDir();
  const good1 = await makeTar(root, 'good1.tar', { 'a.txt': 'a' });
  const bad = makeBroken(root, 'bad.tar.gz');
  const good2 = await makeTar(root, 'good2.tar', { 'b.txt': 'b' });

  const err = await ArchiveWorkflowService.runBatchOperation('test', [good1, bad, good2]).then(
    () => assert.fail('expected the batch to report a failure'),
    (e: unknown) => e as Error & { results?: Array<{ archivePath: string; success: boolean }> }
  );
  assert.deepEqual(
    err.results?.map((r) => [path.basename(r.archivePath), r.success]),
    [['good1.tar', true], ['bad.tar.gz', false], ['good2.tar', true]]
  );
  assert.match(err.message, /1 of 3/);
  assert.match(err.message, /bad\.tar\.gz/);
});

test('batch test resolves with all results when everything passes', async () => {
  const root = tempDir();
  const a = await makeTar(root, 'a.tar', { 'a.txt': 'a' });
  const b = await makeTar(root, 'b.tar', { 'b.txt': 'b' });
  const results = await ArchiveWorkflowService.runBatchOperation('test', [a, b]);
  assert.deepEqual(results.map((r) => r.success), [true, true]);
});

test('batch extract into a shared destination uses one folder per archive', async () => {
  const root = tempDir();
  const a = await makeTar(root, 'first.tar', { 'same.txt': 'from first' });
  const b = await makeTar(root, 'second.tar', { 'same.txt': 'from second' });
  const dest = path.join(root, 'out');

  await ArchiveWorkflowService.runBatchOperation('extract', [a, b], dest);

  assert.deepEqual(listFiles(dest), ['first/same.txt', 'second/same.txt']);
  assert.equal(fs.readFileSync(path.join(dest, 'first', 'same.txt'), 'utf-8'), 'from first');
  assert.equal(fs.readFileSync(path.join(dest, 'second', 'same.txt'), 'utf-8'), 'from second');
});

test('batch extract keeps archives with the same base name apart', async () => {
  const root = tempDir();
  const tarA = await makeTar(root, 'same.tar', { 'x.txt': 'tar' });
  const srcZip = path.join(root, 'zsrc');
  writeTree(srcZip, { 'x.txt': 'tgz' });
  const tgz = path.join(root, 'same.tar.gz');
  await ArchiveService.create(tgz, [path.join(srcZip, 'x.txt')], { format: 'tarGz', compressionLevel: 6 });
  const dest = path.join(root, 'out');

  await ArchiveWorkflowService.runBatchOperation('extract', [tarA, tgz], dest);

  const files = listFiles(dest);
  assert.equal(files.length, 2, `expected two separate folders, got ${files.join(', ')}`);
  const contents = files.map((f) => fs.readFileSync(path.join(dest, f), 'utf-8')).sort();
  assert.deepEqual(contents, ['tar', 'tgz']);
});

test('batch extract continues after a failure', async () => {
  const root = tempDir();
  const bad = makeBroken(root, 'bad.tar.gz');
  const good = await makeTar(root, 'good.tar', { 'g.txt': 'g' });
  const dest = path.join(root, 'out');

  await assert.rejects(ArchiveWorkflowService.runBatchOperation('extract', [bad, good], dest), /1 of 2/);
  assert.equal(fs.readFileSync(path.join(dest, 'good', 'g.txt'), 'utf-8'), 'g');
});
