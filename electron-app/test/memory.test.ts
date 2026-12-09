// Large outputs must stream to disk, never be buffered whole in the main process.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { exec, needs, needsCompressor, tempDir, tool } from './helpers';
// Compiled into .test-dist for the child processes below.
import '../src/main/services/archiveService';
import '../src/main/services/sfxService';

const SIZE = 300 * 1024 * 1024;
// Loose (GC is lazy), but buffering the output would add at least SIZE.
const MAX_GROWTH = 150 * 1024 * 1024;
const SERVICES = path.join(__dirname, '..', 'src', 'main', 'services');

let shared: { root: string; input: string } | undefined;

/** One 300 MB incompressible file shared by every test in this file. */
function bigInput(): { root: string; input: string } {
  if (shared) return shared;
  const root = tempDir('zoz-mem');
  const input = path.join(root, 'big.bin');
  const fd = fs.openSync(input, 'w');
  const chunk = 8 * 1024 * 1024;
  for (let written = 0; written < SIZE; written += chunk) {
    fs.writeSync(fd, crypto.randomBytes(Math.min(chunk, SIZE - written)));
  }
  fs.closeSync(fd);
  shared = { root, input };
  return shared;
}

/**
 * Peak RSS growth (bytes) of a fresh Node process while it runs `call`
 * (an expression using `ArchiveService` or `SfxService`). A fresh process
 * keeps earlier tests' heap out of the measurement.
 */
function peakRssGrowth(call: string): number {
  const script = `
    const { ArchiveService } = require(${JSON.stringify(path.join(SERVICES, 'archiveService.js'))});
    const { SfxService } = require(${JSON.stringify(path.join(SERVICES, 'sfxService.js'))});
    (async () => {
      const before = process.memoryUsage().rss;
      let peak = before;
      const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 5);
      await ${call};
      clearInterval(timer);
      peak = Math.max(peak, process.memoryUsage().rss);
      process.stdout.write(String(peak - before));
    })().catch((err) => { console.error(err); process.exit(1); });
  `;
  return Number(execFileSync(process.execPath, ['-e', script], { encoding: 'utf-8' }));
}

const q = (value: unknown) => JSON.stringify(value);

function report(label: string, growth: number): void {
  console.log(`# ${label}: peak RSS growth ${(growth / 1024 / 1024).toFixed(1)} MB for ${SIZE / 1024 / 1024} MB`);
}

test('gz create and extract of 300 MB stream to disk', { skip: needsCompressor('gzip'), timeout: 180_000 }, () => {
  const { root, input } = bigInput();
  const archive = path.join(root, 'big.bin.gz');

  const createGrowth = peakRssGrowth(
    `ArchiveService.create(${q(archive)}, [${q(input)}], { format: 'gz', compressionLevel: 1 })`
  );
  report('gz create', createGrowth);
  assert.ok(fs.statSync(archive).size > SIZE * 0.9);

  const dest = path.join(root, 'gz-out');
  const extractGrowth = peakRssGrowth(
    `ArchiveService.extract(${q(archive)}, { destination: ${q(dest)}, overwriteExisting: true, preservePermissions: true })`
  );
  report('gz extract', extractGrowth);
  assert.equal(fs.statSync(path.join(dest, 'big.bin')).size, SIZE);

  assert.ok(createGrowth < MAX_GROWTH, `gz create grew RSS by ${createGrowth}`);
  assert.ok(extractGrowth < MAX_GROWTH, `gz extract grew RSS by ${extractGrowth}`);
});

test('tar.gz create at a non-default level streams to disk', { skip: needsCompressor('gzip'), timeout: 180_000 }, () => {
  const { root, input } = bigInput();
  const archive = path.join(root, 'big.tar.gz');
  const growth = peakRssGrowth(
    `ArchiveService.create(${q(archive)}, [${q(input)}], { format: 'tarGz', compressionLevel: 1 })`
  );
  report('tar.gz create (level 1)', growth);
  assert.ok(fs.statSync(archive).size > SIZE * 0.9);
  assert.ok(growth < MAX_GROWTH, `tar.gz create grew RSS by ${growth}`);
});

test('SFX of a 300 MB zip streams to disk', { skip: process.platform === 'win32' || needs('zip'), timeout: 180_000 }, () => {
  const { root, input } = bigInput();
  const archive = path.join(root, 'big.zip');
  exec(tool('zip')!, ['-0', '-q', '-j', archive, input]);
  const target = path.join(root, 'big.sh');
  const growth = peakRssGrowth(`SfxService.createSfx(${q(archive)}, 'Big', ${q(target)})`);
  report('sfx', growth);
  assert.ok(fs.statSync(target).size > fs.statSync(archive).size);
  assert.ok(growth < MAX_GROWTH, `sfx grew RSS by ${growth}`);
});
