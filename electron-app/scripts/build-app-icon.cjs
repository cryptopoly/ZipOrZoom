#!/usr/bin/env node
// Rebuild all app-icon artifacts from src/renderer/assets/ziporzoom-mark.svg.
// Outputs: build/icon.icns, build/icon.ico, build/icon.png, build/icons/*.png,
//          src/renderer/assets/ziporzoom-icon.png, and the Swift app's AppIcon.icns.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

if (process.platform !== 'darwin') {
  throw new Error('build-app-icon.cjs requires macOS (qlmanage, sips, iconutil).');
}

const electronRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(electronRoot, '..');
const markSvg = path.join(electronRoot, 'src', 'renderer', 'assets', 'ziporzoom-mark.svg');
const buildDir = path.join(electronRoot, 'build');
const iconsDir = path.join(buildDir, 'icons');
const rendererPng = path.join(electronRoot, 'src', 'renderer', 'assets', 'ziporzoom-icon.png');
const swiftIcns = path.join(repoRoot, 'ZipOrZoom.app', 'Contents', 'Resources', 'AppIcon.icns');

if (!fs.existsSync(markSvg)) {
  throw new Error(`Mark SVG not found at ${markSvg}.`);
}

fs.mkdirSync(iconsDir, { recursive: true });

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ziporzoom-icon-'));
try {
  run('qlmanage', ['-t', '-s', '1024', '-o', work, markSvg], { quiet: true });
  const master = path.join(work, path.basename(markSvg) + '.png');
  if (!fs.existsSync(master)) {
    throw new Error('qlmanage did not produce the master PNG.');
  }

  const sizes = [16, 32, 48, 64, 128, 256, 512, 1024];
  for (const size of sizes) {
    run('sips', ['-z', String(size), String(size), master, '--out', path.join(work, `icon_${size}.png`)], { quiet: true });
  }

  const iconset = path.join(work, 'AppIcon.iconset');
  fs.mkdirSync(iconset);
  const mapping = [
    [16,  'icon_16x16.png'],
    [32,  'icon_16x16@2x.png'],
    [32,  'icon_32x32.png'],
    [64,  'icon_32x32@2x.png'],
    [128, 'icon_128x128.png'],
    [256, 'icon_128x128@2x.png'],
    [256, 'icon_256x256.png'],
    [512, 'icon_256x256@2x.png'],
    [512, 'icon_512x512.png'],
    [1024,'icon_512x512@2x.png'],
  ];
  for (const [size, name] of mapping) {
    fs.copyFileSync(path.join(work, `icon_${size}.png`), path.join(iconset, name));
  }

  const icnsOut = path.join(work, 'AppIcon.icns');
  run('iconutil', ['-c', 'icns', iconset, '-o', icnsOut]);

  for (const size of sizes) {
    fs.copyFileSync(path.join(work, `icon_${size}.png`), path.join(iconsDir, `${size}x${size}.png`));
  }
  fs.copyFileSync(path.join(work, 'icon_1024.png'), path.join(buildDir, 'icon.png'));
  fs.copyFileSync(path.join(work, 'icon_1024.png'), rendererPng);
  fs.copyFileSync(icnsOut, path.join(buildDir, 'icon.icns'));
  if (fs.existsSync(path.dirname(swiftIcns))) {
    fs.copyFileSync(icnsOut, swiftIcns);
  }

  writeIco([16, 32, 48, 64, 128, 256].map(s => path.join(work, `icon_${s}.png`)), path.join(buildDir, 'icon.ico'));

  console.log('Icon artifacts rebuilt from', markSvg);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

function run(command, args, opts = {}) {
  const result = spawnSync(command, args, { stdio: opts.quiet ? 'pipe' : 'inherit' });
  if (result.status !== 0) {
    const err = result.stderr ? result.stderr.toString('utf8').trim() : '';
    throw new Error(`${command} ${args.join(' ')} failed: ${err}`);
  }
}

function writeIco(pngPaths, outPath) {
  const buffers = pngPaths.map(p => fs.readFileSync(p));
  const count = buffers.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  let offset = header.length;
  buffers.forEach((buf, i) => {
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    const eo = 6 + i * 16;
    header.writeUInt8(w >= 256 ? 0 : w, eo);
    header.writeUInt8(h >= 256 ? 0 : h, eo + 1);
    header.writeUInt8(0, eo + 2);
    header.writeUInt8(0, eo + 3);
    header.writeUInt16LE(1, eo + 4);
    header.writeUInt16LE(32, eo + 6);
    header.writeUInt32LE(buf.length, eo + 8);
    header.writeUInt32LE(offset, eo + 12);
    offset += buf.length;
  });
  fs.writeFileSync(outPath, Buffer.concat([header, ...buffers]));
}
