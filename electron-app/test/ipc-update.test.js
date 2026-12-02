// Run with: npm run test:ipc (compiles src/main to dist first)
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getUpdateSupport,
  releaseNotesToText,
  registerUpdateHandlers,
} = require('../dist/main/updateSupport.js');

test('updates are off in unpackaged builds', () => {
  for (const platform of ['darwin', 'win32', 'linux']) {
    assert.equal(getUpdateSupport({ platform, isPackaged: false, env: { APPIMAGE: '/x.AppImage' } }).supported, false);
  }
});

test('macOS and Windows NSIS installs are supported', () => {
  assert.equal(getUpdateSupport({ platform: 'darwin', isPackaged: true, env: {} }).supported, true);
  assert.equal(getUpdateSupport({ platform: 'win32', isPackaged: true, env: {} }).supported, true);
});

test('Windows portable is not supported', () => {
  const result = getUpdateSupport({ platform: 'win32', isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: 'C:\\x.exe' } });
  assert.equal(result.supported, false);
  assert.match(result.reason, /portable/i);
});

test('Linux updates only when running from an AppImage', () => {
  assert.equal(getUpdateSupport({ platform: 'linux', isPackaged: true, env: { APPIMAGE: '/home/u/ZipOrZoom.AppImage' } }).supported, true);
  const deb = getUpdateSupport({ platform: 'linux', isPackaged: true, env: {} });
  assert.equal(deb.supported, false);
  assert.match(deb.reason, /package manager/);
  assert.equal(getUpdateSupport({ platform: 'linux', isPackaged: true, env: { APPIMAGE: '' } }).supported, false);
});

test('other platforms are not supported', () => {
  assert.equal(getUpdateSupport({ platform: 'freebsd', isPackaged: true, env: {} }).supported, false);
});

test('release notes become plain text', () => {
  assert.equal(releaseNotesToText(null), undefined);
  assert.equal(releaseNotesToText('<p>Fixes &amp; <b>speed</b></p><ul><li>One</li></ul>'), 'Fixes & speed\nOne');
  assert.equal(releaseNotesToText([{ version: '1.0.1', note: 'A' }, { version: '1.0.0', note: null }, { version: '0.9', note: 'B' }]), 'A\n\nB');
  assert.equal(releaseNotesToText('<script>alert(1)</script>'), 'alert(1)');
});

test('update IPC handlers ignore renderer-supplied URLs and manifests', async () => {
  const handlers = new Map();
  const calls = [];
  const controller = {
    getStatus: (...args) => { calls.push(['getStatus', args]); return { state: 'idle' }; },
    check: async (...args) => { calls.push(['check', args]); return { state: 'not-available' }; },
    download: async (...args) => { calls.push(['download', args]); return { state: 'downloading' }; },
    install: (...args) => { calls.push(['install', args]); return { state: 'downloaded' }; },
  };
  registerUpdateHandlers((channel, listener) => handlers.set(channel, listener), controller);

  assert.deepEqual([...handlers.keys()].sort(), ['update:check', 'update:download', 'update:getStatus', 'update:install']);

  const fakeEvent = { sender: {} };
  const evil = 'https://evil.example/update/latest.json';
  const manifest = { version: '99.0.0', downloadURL: evil, sha256: 'x' };
  await handlers.get('update:getStatus')(fakeEvent, evil);
  await handlers.get('update:check')(fakeEvent, evil);
  await handlers.get('update:download')(fakeEvent, manifest, { url: evil });
  await handlers.get('update:install')(fakeEvent, evil);

  assert.deepEqual(calls.map(([name]) => name), ['getStatus', 'check', 'download', 'install']);
  for (const [name, args] of calls) {
    assert.deepEqual(args, [], `${name} must not receive renderer input`);
  }
});
