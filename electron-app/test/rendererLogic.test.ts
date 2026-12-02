// Pure renderer logic: listing index, natural sort, windowing, formatting.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  buildListingIndex,
  compareNames,
  displayedItems,
  rangeIds,
  scrollToRow,
  sortItems,
  visibleRange,
  type ListItem,
} from '../src/renderer/utils/listing';
import { formatShortcut, formatSize, sizeBaseFor } from '../src/renderer/utils/format';
import { toolbarFit, TOOLBAR_BUTTON_WIDTH, TOOLBAR_DIVIDER_WIDTH } from '../src/renderer/utils/toolbarFit';
import { isArchivePath, planDrop } from '../src/renderer/utils/archivePaths';
import { ACCELERATORS } from '../src/renderer/utils/shortcuts';
import * as fs from 'fs';
import * as path from 'path';

test('shortcut hints match the real menu accelerators', () => {
  const menu = fs.readFileSync(path.join(process.cwd(), 'src/main/index.ts'), 'utf8');
  const real = new Set([...menu.matchAll(/accelerator: '([^']+)'/g)].map((match) => match[1]));
  assert.deepEqual([...new Set(Object.values(ACCELERATORS))].sort(), [...real].sort());
});

function item(path: string, extra: Partial<ListItem> = {}): ListItem {
  const isDirectory = path.endsWith('/');
  const clean = path.replace(/\/$/, '');
  return {
    id: clean,
    name: clean.split('/').pop() ?? clean,
    path: clean,
    size: 0,
    compressedSize: 0,
    modified: '',
    isDirectory,
    ratio: 0,
    ...extra,
  };
}

test('natural sort puts file2 before file10', () => {
  const names = ['file10.txt', 'File2.txt', 'file1.txt', 'file1a.txt'];
  assert.deepEqual([...names].sort(compareNames), ['file1.txt', 'file1a.txt', 'File2.txt', 'file10.txt']);
});

test('folders stay first in both directions', () => {
  const items = [item('b.txt'), item('z/'), item('a.txt'), item('a/')];
  assert.deepEqual(sortItems(items, 'name', 'asc').map((i) => i.name), ['a', 'z', 'a.txt', 'b.txt']);
  assert.deepEqual(sortItems(items, 'name', 'desc').map((i) => i.name), ['z', 'a', 'b.txt', 'a.txt']);
});

test('dates sort as dates, not strings', () => {
  const items = [
    item('a', { modified: '2024-02-01T10:00:00Z' }),
    item('b', { modified: 'Mon, 05 Jan 2023 10:00:00 GMT' }),
    item('c', { modified: '2025-01-01T00:00:00+05:00' }),
    item('d', { modified: '' }),
  ];
  assert.deepEqual(sortItems(items, 'modified', 'asc').map((i) => i.name), ['d', 'b', 'a', 'c']);
});

test('sizes sort numerically with name as tie-break', () => {
  const items = [item('b', { size: 10 }), item('a', { size: 10 }), item('c', { size: 9 })];
  assert.deepEqual(sortItems(items, 'size', 'asc').map((i) => i.name), ['c', 'a', 'b']);
});

test('index lists direct children per folder and files for the flat view', () => {
  const items = [item('docs/'), item('docs/a.md'), item('docs/deep/'), item('docs/deep/b.md'), item('root.txt'), item('.hidden')];
  const index = buildListingIndex(items);
  assert.deepEqual(index.children.get('')?.map((i) => i.name), ['docs', 'root.txt', '.hidden']);
  assert.deepEqual(index.children.get('docs')?.map((i) => i.name), ['a.md', 'deep']);
  assert.deepEqual(index.files.map((i) => i.path), ['docs/a.md', 'docs/deep/b.md', 'root.txt', '.hidden']);

  assert.deepEqual(displayedItems(index, '', '', false, false, 'name', 'asc').map((i) => i.name), ['docs', 'root.txt']);
  assert.deepEqual(displayedItems(index, 'docs/', 'B', true, true, 'name', 'asc').map((i) => i.path), ['docs/deep/b.md']);
  assert.deepEqual(displayedItems(index, 'missing', '', false, true, 'name', 'asc'), []);
});

test('windowing renders only visible rows plus overscan', () => {
  assert.deepEqual(visibleRange(0, 280, 28, 50000, 5), { start: 0, end: 16 });
  assert.deepEqual(visibleRange(28 * 1000, 280, 28, 50000, 5), { start: 995, end: 1016 });
  assert.deepEqual(visibleRange(28 * 49995, 280, 28, 50000, 5), { start: 49990, end: 50000 });
  assert.deepEqual(visibleRange(0, 280, 28, 0), { start: 0, end: 0 });
  assert.deepEqual(visibleRange(-50, 100, 28, 3, 0), { start: 0, end: 3 });
});

test('scrollToRow only scrolls when the row is out of view', () => {
  assert.equal(scrollToRow(5, 0, 280, 28), null);
  assert.equal(scrollToRow(20, 0, 280, 28), 21 * 28 - 280);
  assert.equal(scrollToRow(2, 280, 280, 28), 56);
});

test('rangeIds covers both directions', () => {
  const items = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  assert.deepEqual(rangeIds(items, 1, 3), ['b', 'c', 'd']);
  assert.deepEqual(rangeIds(items, 3, 1), ['b', 'c', 'd']);
  assert.deepEqual(rangeIds(items, 0, 9), ['a', 'b', 'c', 'd']);
});

test('sizes use 1000 on macOS and 1024 elsewhere', () => {
  assert.equal(sizeBaseFor('darwin'), 1000);
  assert.equal(sizeBaseFor('win32'), 1024);
  assert.equal(formatSize(0), '0 B');
  assert.equal(formatSize(-1), '--');
  assert.equal(formatSize(999, 1000), '999 B');
  assert.equal(formatSize(1500, 1000), '1.5 KB');
  assert.equal(formatSize(1500, 1024), '1.5 KB');
  assert.equal(formatSize(1_000_000, 1000), '1.0 MB');
  assert.equal(formatSize(1_048_576, 1024), '1.0 MB');
  assert.equal(formatSize(1_000_000, 1024), '976.6 KB');
  assert.equal(formatSize(5e12, 1000), '5.00 TB');
});

test('shortcut hints use platform glyphs', () => {
  assert.equal(formatShortcut('CmdOrCtrl+O', true), '⌘O');
  assert.equal(formatShortcut('Shift+CmdOrCtrl+R', true), '⇧⌘R');
  assert.equal(formatShortcut('CmdOrCtrl+,', true), '⌘,');
  assert.equal(formatShortcut('CmdOrCtrl+O', false), 'Ctrl+O');
  assert.equal(formatShortcut('Shift+CmdOrCtrl+/', false), 'Ctrl+Shift+/');
  assert.equal(formatShortcut('Alt+CmdOrCtrl+E', true), '⌥⌘E');
});

test('drops: archives extract, files compress, a mix asks', () => {
  assert.equal(planDrop(['/a/x.zip', '/a/y.tar.gz']), 'extract');
  assert.equal(planDrop(['/a/notes.txt', '/a/dir']), 'compress');
  assert.equal(planDrop(['/a/x.ZIP', '/a/notes.txt']), 'ask');
  assert.equal(isArchivePath('/a/photo.zip.png'), false);
});

test('toolbar drops low-priority buttons first and keeps room for More', () => {
  const slots = [
    { key: 'open', priority: 0, groupStart: false },
    { key: 'add', priority: 1, groupStart: false },
    { key: 'about', priority: 9, groupStart: true },
    { key: 'hash', priority: 5, groupStart: false },
  ];
  const all = 4 * TOOLBAR_BUTTON_WIDTH + TOOLBAR_DIVIDER_WIDTH;
  assert.deepEqual([...toolbarFit(slots, all)], ['open', 'add', 'about', 'hash']);
  // One px short: About goes, More (divider + button) needs room too.
  const fit = toolbarFit(slots, all - 1);
  assert.equal(fit.has('about'), false);
  assert.equal(fit.has('open') && fit.has('add'), true);
  const widthUsed = [...fit].length * TOOLBAR_BUTTON_WIDTH + 2 * TOOLBAR_DIVIDER_WIDTH + TOOLBAR_BUTTON_WIDTH;
  assert.ok(widthUsed <= all - 1);
  assert.deepEqual([...toolbarFit(slots, 0)], []);
});
