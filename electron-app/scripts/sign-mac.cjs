// electron-builder `mac.sign` hook.
//
// electron-builder never signs anything under Contents/PlugIns (its signer
// ignores that folder) and would give nested code the app's
// entitlementsInherit anyway. The Finder and Quick Look extensions need their
// own sandbox entitlements, so this signs them first, inside out, with the
// same identity, hardened runtime and timestamp, then runs electron-builder's
// normal signing for the app. Notarization runs after this hook.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { sign } = require('app-builder-lib/out/codeSign/macCodeSign');

const repoDir = path.resolve(__dirname, '..', '..');

// Inside out: helpers before the bundle that contains them.
const nestedCode = [
  ['PlugIns/ZipOrZoomQuickLook.appex/Contents/MacOS/7zz', 'QuickLookExtension/SevenZipHelper.entitlements', 'com.ziporzoom.app.quicklook.7zz'],
  ['PlugIns/ZipOrZoomQuickLook.appex', 'QuickLookExtension/QuickLook.entitlements'],
  ['PlugIns/ZipOrZoomFinder.appex', 'FinderExtension/FinderExtension.entitlements'],
];

module.exports = async function signMac(opts) {
  // With a custom sign hook electron-builder does not fall back to ad-hoc
  // itself when no certificate is found, so do it here.
  const identity = opts.identity || '-';
  const adHoc = identity === '-';
  const contents = path.join(opts.app, 'Contents');
  if (!fs.existsSync(path.join(contents, 'PlugIns'))) {
    console.warn('sign-mac: no Contents/PlugIns; packaging without the Finder and Quick Look extensions (run npm run build:mac-extensions).');
    await sign({ ...opts, identity });
    return;
  }

  for (const [relative, entitlements, identifier] of nestedCode) {
    const target = path.join(contents, relative);
    if (!fs.existsSync(target)) {
      throw new Error(`Missing ${relative}; run npm run build:mac-extensions before packaging.`);
    }
    const args = ['--sign', identity, '--force', '--options', 'runtime', '--entitlements', path.join(repoDir, entitlements)];
    if (identifier) args.push('--identifier', identifier);
    if (!adHoc) args.push('--timestamp');
    if (opts.keychain) args.push('--keychain', opts.keychain);
    args.push(target);
    execFileSync('codesign', args, { stdio: 'inherit' });
  }

  await sign({ ...opts, identity });
};
