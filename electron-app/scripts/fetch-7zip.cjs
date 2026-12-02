#!/usr/bin/env node
// Downloads the pinned official 7-Zip release archives listed in 7zip-manifest.json,
// verifies each SHA-256 and extracts the console binary into vendor/7zip/<platform>-<arch>/.
//
// Usage: node scripts/fetch-7zip.cjs [--platform darwin|linux|win32[,...]]
// Default: the host platform. Fails on any hash mismatch.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const projectDir = path.resolve(__dirname, '..');
const manifest = require('./7zip-manifest.json');
const vendorDir = path.join(projectDir, 'vendor', '7zip');
const cacheDir = path.join(vendorDir, '.cache');

function parsePlatforms(argv) {
  const index = argv.indexOf('--platform');
  const raw = index >= 0 ? argv[index + 1] : process.platform;
  if (!raw) throw new Error('--platform needs a value');
  return raw.split(',').map((value) => value.trim()).filter(Boolean);
}

function targetsForPlatform(platform) {
  const targets = Object.keys(manifest.targets).filter((name) => name.startsWith(`${platform}-`));
  if (targets.length === 0) throw new Error(`No 7-Zip targets for platform "${platform}"`);
  return targets;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function download(name) {
  const expected = manifest.archives[name];
  if (!expected) throw new Error(`${name} is not pinned in 7zip-manifest.json`);
  const file = path.join(cacheDir, name);

  if (fs.existsSync(file)) {
    if (sha256(file) === expected) return file;
    fs.rmSync(file);
  }

  const url = `${manifest.baseUrl}/${name}`;
  console.log(`Downloading ${url}`);
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`Download failed (${response.status}) for ${url}`);
  const data = Buffer.from(await response.arrayBuffer());
  const actual = crypto.createHash('sha256').update(data).digest('hex');
  if (actual !== expected) {
    throw new Error(`SHA-256 mismatch for ${name}: expected ${expected}, got ${actual}`);
  }
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(file, data);
  return file;
}

/** A host-runnable 7-Zip that can unpack the Windows installers (7z SFX). */
async function installerExtractor() {
  if (process.platform === 'win32') {
    return download(manifest.windowsExtractor);
  }
  const hostTarget = `${process.platform}-${process.arch}`;
  if (!manifest.targets[hostTarget]) {
    throw new Error(`Cannot unpack Windows 7-Zip on ${hostTarget}`);
  }
  await fetchTarget(hostTarget);
  return path.join(vendorDir, hostTarget, '7zz');
}

async function fetchTarget(target) {
  const spec = manifest.targets[target];
  const outDir = path.join(vendorDir, target);
  const stampFile = path.join(outDir, '.stamp');
  const stamp = `${manifest.version} ${spec.archive} ${manifest.archives[spec.archive]}\n`;

  if (fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8') === stamp
    && spec.files.every((name) => fs.existsSync(path.join(outDir, name)))) {
    return;
  }

  const archive = await download(spec.archive);
  const tmpDir = path.join(vendorDir, `.tmp-${target}`);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  if (spec.archive.endsWith('.tar.xz')) {
    execFileSync('tar', ['-xJf', archive, '-C', tmpDir, ...spec.files], { stdio: 'inherit' });
  } else {
    const extractor = await installerExtractor();
    // -t7z: the installer is a 7z SFX; this also works with the 7z-only 7zr.exe.
    execFileSync(extractor, ['x', '-t7z', '-y', '-bso0', '-bsp0', `-o${tmpDir}`, '--', archive, ...spec.files], {
      stdio: 'inherit',
    });
  }

  for (const name of spec.files) {
    const file = path.join(tmpDir, name);
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`${spec.archive} did not contain ${name}`);
    }
    if (name === '7zz') fs.chmodSync(file, 0o755);
  }

  fs.writeFileSync(path.join(tmpDir, '.stamp'), stamp);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.renameSync(tmpDir, outDir);
  console.log(`7-Zip ${manifest.version} ready in ${path.relative(projectDir, outDir)}`);
}

async function main() {
  for (const platform of parsePlatforms(process.argv.slice(2))) {
    for (const target of targetsForPlatform(platform)) {
      await fetchTarget(target);
    }
  }
}

main().catch((error) => {
  console.error(`fetch-7zip: ${error.message}`);
  process.exit(1);
});
