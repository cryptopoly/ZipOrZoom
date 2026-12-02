// Run with: npm run test:ipc (compiles src/main to dist first)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { isTrustedAppUrl, isLaunchablePath } = require('../dist/main/security.js');

const indexFilePath = path.join(os.tmpdir(), 'zoz app', 'renderer', 'index.html');
const prod = { isDev: false, devServerURL: 'http://localhost:5173', indexFilePath };
const dev = { isDev: true, devServerURL: 'http://localhost:5173', indexFilePath };

test('production trusts only the packaged index.html', () => {
  const indexUrl = pathToFileURL(indexFilePath).href;
  assert.equal(isTrustedAppUrl(indexUrl, prod), true);
  assert.equal(isTrustedAppUrl(`${indexUrl}#/settings`, prod), true);
  assert.equal(isTrustedAppUrl(`${indexUrl}?x=1`, prod), true);
  assert.equal(isTrustedAppUrl(pathToFileURL(path.join(path.dirname(indexFilePath), 'other.html')).href, prod), false);
  assert.equal(isTrustedAppUrl('file:///etc/passwd', prod), false);
  assert.equal(isTrustedAppUrl(`file://evil-host${pathToFileURL(indexFilePath).pathname}`, prod), false);
  assert.equal(isTrustedAppUrl('https://example.com/', prod), false);
  assert.equal(isTrustedAppUrl('http://localhost:5173/', prod), false);
  assert.equal(isTrustedAppUrl('about:blank', prod), false);
  assert.equal(isTrustedAppUrl('', prod), false);
  assert.equal(isTrustedAppUrl(undefined, prod), false);
  assert.equal(isTrustedAppUrl('not a url', prod), false);
});

test('dev trusts only the dev server origin', () => {
  assert.equal(isTrustedAppUrl('http://localhost:5173/', dev), true);
  assert.equal(isTrustedAppUrl('http://localhost:5173/index.html#x', dev), true);
  assert.equal(isTrustedAppUrl('http://localhost:5174/', dev), false);
  assert.equal(isTrustedAppUrl('http://127.0.0.1:5173/', dev), false);
  assert.equal(isTrustedAppUrl('https://example.com/', dev), false);
  assert.equal(isTrustedAppUrl(pathToFileURL(indexFilePath).href, dev), false);
});

test('launchable extensions are detected anywhere in the path', () => {
  for (const name of [
    'Evil.app', 'run.command', 'x.sh', 'setup.EXE', 'a.bat', 'a.cmd', 'a.msi', 'a.scr',
    'a.jar', 'a.pkg', 'a.dmg', 'a.terminal', 'a.desktop', 'a.ps1', 'a.vbs', 'a.lnk',
  ]) {
    assert.equal(isLaunchablePath(`/nonexistent/dir/${name}`), true, name);
  }
  assert.equal(isLaunchablePath('/nonexistent/Evil.app/Contents/MacOS/Evil'), true);
  assert.equal(isLaunchablePath('/nonexistent/readme.txt'), false);
  assert.equal(isLaunchablePath('/nonexistent/photo.app.png'), false);
});

test('files with an exec bit are launchable (POSIX)', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoz-ipc-test-'));
  try {
    const plain = path.join(dir, 'notes');
    const script = path.join(dir, 'tool');
    fs.writeFileSync(plain, 'hello');
    fs.writeFileSync(script, '#!/bin/sh\necho hi\n');
    fs.chmodSync(plain, 0o644);
    fs.chmodSync(script, 0o755);
    assert.equal(isLaunchablePath(plain), false);
    assert.equal(isLaunchablePath(script), true);
    // Directories with the x bit are not files to launch.
    assert.equal(isLaunchablePath(dir), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
