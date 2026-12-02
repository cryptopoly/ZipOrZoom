import { after, test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from '../src/main/services/archiveService';
import { WatchFolderService } from '../src/main/services/watchFolderService';
import type { WatchRule } from '../src/main/services/types';
import { tempDir } from './helpers';

// Private members exercised directly so tests do not wait on chokidar debounce timers.
type WatchInternals = {
  triggerArchive(ruleId: string): Promise<void>;
  isIgnoredPath(filePath: string): boolean;
};
const internals = WatchFolderService as unknown as WatchInternals;

after(() => WatchFolderService.stopAll());

function rule(folderPath: string, destinationPath: string | undefined, isEnabled = true): WatchRule {
  return {
    id: `rule-${Math.random().toString(36).slice(2)}`,
    folderPath,
    destinationPath,
    outputFormat: 'zip',
    compressionLevel: 6,
    isEnabled,
  };
}

test('refuses a destination inside the watched folder', () => {
  const root = tempDir();
  const watched = path.join(root, 'watched');
  fs.mkdirSync(path.join(watched, 'out'), { recursive: true });

  for (const destination of [watched, path.join(watched, 'out'), path.join(watched, 'out', 'deeper')]) {
    const r = rule(watched, destination);
    assert.throws(() => WatchFolderService.addRule(r), /inside the watched folder/);
    assert.equal(WatchFolderService.getRules().some((x) => x.id === r.id), false);
  }
});

test('refuses updating a rule to a destination inside the watched folder', () => {
  const root = tempDir();
  const watched = path.join(root, 'watched');
  fs.mkdirSync(watched);
  const r = rule(watched, path.join(root, 'archives'), false);
  WatchFolderService.addRule(r);
  try {
    assert.throws(
      () => WatchFolderService.updateRule({ ...r, destinationPath: path.join(watched, 'x') }),
      /inside the watched folder/
    );
    assert.equal(WatchFolderService.getRules().find((x) => x.id === r.id)?.destinationPath, path.join(root, 'archives'));
  } finally {
    WatchFolderService.deleteRule(r.id);
  }
});

test('accepts a sibling destination whose name shares a prefix', () => {
  const root = tempDir();
  const watched = path.join(root, 'watched');
  fs.mkdirSync(watched);
  const r = rule(watched, path.join(root, 'watched-archives'), false);
  WatchFolderService.addRule(r);
  WatchFolderService.deleteRule(r.id);
});

test('runs for one rule never overlap and changes during a run are picked up once', async () => {
  const root = tempDir();
  const watched = path.join(root, 'watched');
  fs.mkdirSync(watched);
  const r = rule(watched, path.join(root, 'archives'));
  fs.mkdirSync(path.join(root, 'archives'));

  const realCreate = ArchiveService.create;
  let active = 0;
  let maxActive = 0;
  let calls = 0;
  const releases: Array<() => void> = [];
  ArchiveService.create = async () => {
    calls += 1;
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise<void>((resolve) => releases.push(resolve));
    active -= 1;
  };

  WatchFolderService.addRule(r);
  try {
    const first = internals.triggerArchive(r.id);
    await new Promise((resolve) => setImmediate(resolve));
    void internals.triggerArchive(r.id);
    void internals.triggerArchive(r.id);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 1, 'second run started while the first was in flight');

    releases.shift()!();
    await first;
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(calls, 2, 'queued change did not trigger exactly one follow-up run');
    releases.shift()!();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(calls, 2);
    assert.equal(maxActive, 1);
  } finally {
    ArchiveService.create = realCreate;
    WatchFolderService.deleteRule(r.id);
  }
});

test('ignores events for archives it wrote itself', async () => {
  const root = tempDir();
  const watched = path.join(root, 'watched');
  const archives = path.join(root, 'archives');
  fs.mkdirSync(watched);
  fs.mkdirSync(archives);
  fs.writeFileSync(path.join(watched, 'a.txt'), 'a');
  const r = rule(watched, archives);

  WatchFolderService.addRule(r);
  try {
    await internals.triggerArchive(r.id);
    const activity = WatchFolderService.recentActivity.find((a) => a.ruleId === r.id);
    assert.equal(activity?.status, 'success', activity?.errorMessage);
    assert.ok(activity?.outputPath && fs.existsSync(activity.outputPath));
    assert.equal(internals.isIgnoredPath(activity!.outputPath!), true);
    assert.equal(internals.isIgnoredPath(path.join(watched, 'a.txt')), false);
  } finally {
    WatchFolderService.deleteRule(r.id);
  }
});
