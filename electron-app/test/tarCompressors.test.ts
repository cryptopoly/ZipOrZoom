// tar.zst / tar.lz4 / tar.br must open (list, extract, test), and creation must keep working.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import type { ArchiveFormat } from '../src/main/services/types';
import { exec, listFiles, needs, systemTar, tempDir, tool, writeTree } from './helpers';

const cases: Array<{ format: ArchiveFormat; ext: string; toolName: string; compressArgs: string[] }> = [
  { format: 'tarZst', ext: 'tar.zst', toolName: 'zstd', compressArgs: ['-q', '-f', '-o'] },
  { format: 'tarLz4', ext: 'tar.lz4', toolName: 'lz4', compressArgs: ['-q', '-f'] },
  { format: 'tarBr', ext: 'tar.br', toolName: 'brotli', compressArgs: ['-f', '-o'] },
];

for (const { format, ext, toolName, compressArgs } of cases) {
  const skip = needs(toolName);

  test(`${format}: externally created archive lists, extracts and tests`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'src');
    writeTree(src, { 'a.txt': 'alpha', 'dir/b.txt': 'beta' });
    const plainTar = path.join(root, 'plain.tar');
    exec(systemTar(), ['-cf', plainTar, '-C', src, 'a.txt', 'dir']);
    const archive = path.join(root, `fixture.${ext}`);
    // zstd/brotli: -o OUT IN ; lz4: IN OUT
    const args = toolName === 'lz4'
      ? [...compressArgs, plainTar, archive]
      : [...compressArgs, archive, plainTar];
    exec(tool(toolName)!, args);

    const listed = (await ArchiveService.listContents(archive)).map((item) => item.path).sort();
    assert.ok(listed.includes('a.txt') && listed.includes('dir/b.txt'), listed.join(', '));

    const tested = await ArchiveService.test(archive);
    assert.equal(tested.success, true, tested.output);

    const dest = path.join(root, 'out');
    await ArchiveService.extract(archive, { destination: dest, overwriteExisting: true, preservePermissions: true });
    assert.deepEqual(listFiles(dest), ['a.txt', 'dir/b.txt']);
    assert.equal(fs.readFileSync(path.join(dest, 'dir/b.txt'), 'utf-8'), 'beta');
  });

  test(`${format}: create then round trip`, { skip }, async () => {
    const root = tempDir();
    const src = path.join(root, 'src');
    writeTree(src, { 'a.txt': 'alpha', 'dir/b.txt': 'beta' });
    const archive = path.join(root, `made.${ext}`);
    await ArchiveService.create(archive, [src], { format, compressionLevel: 6 });

    const dest = path.join(root, 'out');
    await ArchiveService.extract(archive, { destination: dest, overwriteExisting: true, preservePermissions: true });
    assert.deepEqual(listFiles(dest), ['src/a.txt', 'src/dir/b.txt']);
  });
}
