// Run with: npm run test:ipc (compiles src/main to dist first)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  run,
  runRaw,
  runWithOperation,
  killAllChildren,
  withSevenZipProgressArgs,
  parseProgressPercent,
} = require('../dist/main/services/processRunner.js');

const posix = process.platform !== 'win32';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitFor(predicate, timeoutMs = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return true;
    await delay(25);
  }
  return predicate();
}

function readPid(pidFile) {
  return fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8').trim() : '';
}

// sh backgrounds a grandchild sleep, writes its pid, then waits for it.
function treeScript(pidFile) {
  return ['-c', `sleep 30 & echo $! > "${pidFile}"; wait`];
}

test('stdin EPIPE does not crash the process', { skip: !posix }, async () => {
  const uncaught = [];
  const onUncaught = (err) => uncaught.push(err);
  process.on('uncaughtException', onUncaught);
  try {
    const result = await run('/usr/bin/true', [], { stdinData: Buffer.alloc(4 * 1024 * 1024) });
    assert.equal(result.exitCode, 0);
    await delay(100);
    assert.deepEqual(uncaught, []);
  } finally {
    process.off('uncaughtException', onUncaught);
  }
});

test('abort kills the whole child tree and rejects', { skip: !posix }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoz-runner-test-'));
  const pidFile = path.join(dir, 'pid');
  try {
    const controller = new AbortController();
    const pending = runWithOperation({ signal: controller.signal }, () => run('/bin/sh', treeScript(pidFile)));
    assert.ok(await waitFor(() => readPid(pidFile) !== ''));
    const grandchild = Number(readPid(pidFile));
    assert.ok(isAlive(grandchild));

    controller.abort();
    await assert.rejects(pending, /Operation cancelled/);
    assert.ok(await waitFor(() => !isAlive(grandchild)), 'grandchild still running');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('explicit signal option works and a pre-aborted signal never spawns', { skip: !posix }, async () => {
  const controller = new AbortController();
  const pending = runRaw('/bin/sleep', ['30'], { signal: controller.signal });
  await delay(100);
  controller.abort();
  await assert.rejects(pending, /Operation cancelled/);

  await assert.rejects(
    runWithOperation({ signal: controller.signal }, () => run('/bin/sleep', ['30'])),
    /Operation cancelled/
  );
});

test('killAllChildren stops running children (app quit)', { skip: !posix }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoz-runner-test-'));
  const pidFile = path.join(dir, 'pid');
  try {
    const pending = run('/bin/sh', treeScript(pidFile));
    assert.ok(await waitFor(() => readPid(pidFile) !== ''));
    const grandchild = Number(readPid(pidFile));
    killAllChildren();
    const result = await pending;
    assert.notEqual(result.exitCode, 0);
    assert.ok(await waitFor(() => !isAlive(grandchild)), 'grandchild still running');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('normal runs still return output', { skip: !posix }, async () => {
  const result = await run('/bin/sh', ['-c', 'cat; echo err >&2'], { stdinData: Buffer.from('hello') });
  assert.equal(result.succeeded, true);
  assert.equal(result.stdout, 'hello');
  assert.equal(result.stderr, 'err\n');
});

test('7-Zip progress flag is added only for add/extract commands', () => {
  assert.deepEqual(withSevenZipProgressArgs('/opt/homebrew/bin/7zz', ['x', '-y', 'a.7z']), ['x', '-bsp1', '-y', 'a.7z']);
  assert.deepEqual(withSevenZipProgressArgs('7z.exe', ['a', 'out.7z', 'f']), ['a', '-bsp1', 'out.7z', 'f']);
  const listArgs = ['l', '-slt', 'a.7z'];
  assert.equal(withSevenZipProgressArgs('/usr/bin/7z', listArgs), listArgs);
  const zipArgs = ['-r', 'a.zip', 'x'];
  assert.equal(withSevenZipProgressArgs('/usr/bin/zip', zipArgs), zipArgs);
});

test('progress percent parsing', () => {
  assert.equal(parseProgressPercent('  0%\b\b\b\b    \b\b\b\b 81% + big.bin'), 81);
  assert.equal(parseProgressPercent('100%'), 100);
  assert.equal(parseProgressPercent('Everything is Ok'), null);
});

test('7-Zip progress is reported and stripped from stdout', { skip: !posix }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoz-runner-test-'));
  const fake = path.join(dir, '7zz');
  fs.writeFileSync(fake, '#!/bin/sh\necho "args:$*"\nprintf "  5%%\\b\\b\\b\\b 50%%\\b\\b\\b\\b\\n"\necho "Everything is Ok"\n');
  fs.chmodSync(fake, 0o755);
  try {
    const seen = [];
    const result = await runWithOperation({ onProgress: (p) => seen.push(p) }, () => run(fake, ['x', 'a.7z']));
    assert.ok(seen.includes(50), `progress seen: ${seen}`);
    assert.match(result.stdout, /args:x -bsp1 a\.7z/);
    assert.match(result.stdout, /Everything is Ok/);
    assert.doesNotMatch(result.stdout, /%/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
