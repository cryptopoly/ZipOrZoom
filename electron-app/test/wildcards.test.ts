// Entry names containing glob characters must be matched literally.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { ArchiveWorkflowService } from '../src/main/services/archiveWorkflowService';
import * as processRunner from '../src/main/services/processRunner';
import type { ArchiveFormat } from '../src/main/services/types';
import { listFiles, needs, needsSevenZip, sevenZip, tempDir, writeTree } from './helpers';

const FILES = {
  'file1.txt': '1',
  'file?.txt': 'q',
  'a.txt': 'a',
  'b.txt': 'b',
  '[ab].txt': 'bracket',
  '*.txt': 'star',
  'back\\slash.txt': 'bs',
};

async function makeArchive(root: string, format: ArchiveFormat, ext: string): Promise<string> {
  const src = path.join(root, 'src');
  writeTree(src, FILES);
  const archive = path.join(root, `glob.${ext}`);
  await ArchiveService.create(archive, Object.keys(FILES).map((n) => path.join(src, n)), { format, compressionLevel: 6 });
  return archive;
}

// The fixture files themselves cannot exist on Windows.
const noGlobNames = process.platform === 'win32' ? 'skipped: Windows file names cannot contain ? * or \\' : false;

const extractCases: Array<{ format: ArchiveFormat; ext: string; skip: string | false }> = [
  { format: 'zip', ext: 'zip', skip: noGlobNames || needs('zip', 'unzip') },
  { format: 'tar', ext: 'tar', skip: noGlobNames },
  { format: 'tarXz', ext: 'tar.xz', skip: noGlobNames },
  { format: 'sevenZip', ext: '7z', skip: noGlobNames || needsSevenZip() },
];

for (const { format, ext, skip } of extractCases) {
  for (const selected of ['file?.txt', '[ab].txt', '*.txt']) {
    test(`${format}: selective extract of "${selected}" is literal`, { skip }, async () => {
      const root = tempDir();
      const archive = await makeArchive(root, format, ext);
      const dest = path.join(root, 'out');
      await ArchiveService.extract(archive, {
        destination: dest,
        overwriteExisting: true,
        preservePermissions: true,
        selectedPaths: [selected],
      });
      assert.deepEqual(listFiles(dest), [selected]);
      assert.equal(fs.readFileSync(path.join(dest, selected), 'utf-8'), FILES[selected as keyof typeof FILES]);
    });
  }
}

test('zip delete of "file?.txt" removes only that entry', { skip: needs('zip', 'unzip') }, async () => {
  const root = tempDir();
  const archive = await makeArchive(root, 'zip', 'zip');
  await ArchiveWorkflowService.deleteItemsFromArchive(archive, ['file?.txt', '[ab].txt', '*.txt']);
  const listed = (await ArchiveService.listContents(archive)).map((item) => item.path).sort();
  assert.deepEqual(listed, ['a.txt', 'b.txt', 'back\\slash.txt', 'file1.txt'].sort());
});

test('zip delete 7-Zip fallback (no zip tool) removes only that entry', { skip: needs('zip', 'unzip') || needsSevenZip() }, async () => {
  const root = tempDir();
  const archive = await makeArchive(root, 'zip', 'zip');

  // Force the fallback: pretend to be Windows without zip.exe so 7-Zip is used.
  // Resolve the host 7-Zip first: under a faked win32 the lookup wants 7z.exe.
  const hostSevenZip = sevenZip();
  const realFindTool = processRunner.findTool;
  const realFindSevenZip = processRunner.findSevenZip;
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  (processRunner as { findTool: typeof realFindTool }).findTool = (name: string) =>
    name === 'zip' ? null : realFindTool(name);
  (processRunner as { findSevenZip: typeof realFindSevenZip }).findSevenZip = () => hostSevenZip;
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  let usedSevenZip = false;
  try {
    const realRun = processRunner.run;
    (processRunner as { run: typeof realRun }).run = (exe, args, options) => {
      if (/7zz?$/.test(exe)) usedSevenZip = true;
      return realRun(exe, args, options);
    };
    try {
      await ArchiveWorkflowService.deleteItemsFromArchive(archive, ['file?.txt', '*.txt']);
    } finally {
      (processRunner as { run: typeof realRun }).run = realRun;
    }
  } finally {
    Object.defineProperty(process, 'platform', platform);
    (processRunner as { findTool: typeof realFindTool }).findTool = realFindTool;
    (processRunner as { findSevenZip: typeof realFindSevenZip }).findSevenZip = realFindSevenZip;
  }

  assert.equal(usedSevenZip, true, '7-Zip fallback was not used');
  const listed = (await ArchiveService.listContents(archive)).map((item) => item.path).sort();
  assert.deepEqual(listed, ['[ab].txt', 'a.txt', 'b.txt', 'back\\slash.txt', 'file1.txt'].sort());
});
