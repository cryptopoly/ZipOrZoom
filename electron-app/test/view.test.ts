// Previews: temp folders are cleaned up, and encrypted archives can be previewed.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { ArchiveWorkflowService } from '../src/main/services/archiveWorkflowService';
import { needsSevenZip, tempDir, writeTree } from './helpers';

async function makeArchive(root: string, ext: 'tar' | '7z', password?: string): Promise<string> {
  const src = path.join(root, 'src');
  writeTree(src, { 'a.txt': 'alpha', 'dir/b.txt': 'beta' });
  const archive = path.join(root, `view.${ext}`);
  await ArchiveService.create(
    archive,
    [path.join(src, 'a.txt'), path.join(src, 'dir')],
    { format: ext === 'tar' ? 'tar' : 'sevenZip', compressionLevel: 6, password }
  );
  return archive;
}

/** The temp folder a preview was extracted into (`ziporzoom-view-*`). */
function viewRoot(extracted: string): string {
  let dir = path.dirname(extracted);
  while (!path.basename(dir).startsWith('ziporzoom-view-')) {
    const parent = path.dirname(dir);
    assert.notEqual(parent, dir, `no view folder above ${extracted}`);
    dir = parent;
  }
  return dir;
}

test('a newer preview removes the previous preview folder', async () => {
  const root = tempDir();
  const archive = await makeArchive(root, 'tar');

  const first = await ArchiveWorkflowService.extractItemForViewing(archive, 'a.txt');
  assert.equal(fs.readFileSync(first, 'utf-8'), 'alpha');
  const firstRoot = viewRoot(first);

  const second = await ArchiveWorkflowService.extractItemForViewing(archive, 'dir/b.txt');
  assert.equal(fs.readFileSync(second, 'utf-8'), 'beta');
  assert.equal(fs.existsSync(firstRoot), false, 'previous preview folder kept');

  ArchiveWorkflowService.cleanupTemporaryViews();
  assert.equal(fs.existsSync(viewRoot(second)), false, 'preview folder kept after cleanup');
});

test('a failed preview leaves no temp folder behind', async () => {
  const root = tempDir();
  const archive = await makeArchive(root, 'tar');
  const before = new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('ziporzoom-view-')));
  await assert.rejects(ArchiveWorkflowService.extractItemForViewing(archive, 'missing.txt'));
  const after = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('ziporzoom-view-') && !before.has(n));
  assert.deepEqual(after, []);
});

test('preview of an encrypted archive uses the password', { skip: needsSevenZip() }, async () => {
  const root = tempDir();
  const archive = await makeArchive(root, '7z', 'pw 123');
  const extracted = await ArchiveWorkflowService.extractItemForViewing(archive, 'dir/b.txt', 'pw 123');
  assert.equal(fs.readFileSync(extracted, 'utf-8'), 'beta');
  ArchiveWorkflowService.cleanupTemporaryViews();
});
