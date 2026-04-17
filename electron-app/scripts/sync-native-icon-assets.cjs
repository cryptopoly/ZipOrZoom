const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const electronRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(electronRoot, '..');
const swiftIconPath = path.join(repoRoot, 'ZipOrZoom.app', 'Contents', 'Resources', 'AppIcon.icns');
const buildDir = path.join(electronRoot, 'build');
const linuxIconsDir = path.join(buildDir, 'icons');
const rendererIconPath = path.join(electronRoot, 'src', 'renderer', 'assets', 'ziporzoom-icon.png');
const buildPngPath = path.join(buildDir, 'icon.png');
const buildIcnsPath = path.join(buildDir, 'icon.icns');
const buildIcoPath = path.join(buildDir, 'icon.ico');

if (process.platform !== 'darwin') {
  throw new Error('sync-native-icon-assets.cjs currently requires macOS because it uses iconutil and sips.');
}

if (!fs.existsSync(swiftIconPath)) {
  throw new Error(`Swift app icon not found at ${swiftIconPath}. Build the native app first so the AppIcon.icns exists.`);
}

ensureDir(buildDir);
ensureDir(linuxIconsDir);

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ziporzoom-icon-sync-'));
const iconsetDir = path.join(tempRoot, 'AppIcon.iconset');

try {
  run('iconutil', ['-c', 'iconset', swiftIconPath, '-o', iconsetDir]);

  const masterPngPath = preferExisting([
    path.join(iconsetDir, 'icon_512x512@2x.png'),
    path.join(iconsetDir, 'icon_512x512.png'),
  ]);

  if (!masterPngPath) {
    throw new Error(`Could not extract a master PNG from ${swiftIconPath}.`);
  }

  fs.copyFileSync(swiftIconPath, buildIcnsPath);
  fs.copyFileSync(masterPngPath, buildPngPath);
  fs.copyFileSync(masterPngPath, rendererIconPath);

  const linuxSizes = [16, 32, 48, 64, 128, 256, 512, 1024];
  for (const size of linuxSizes) {
    run('sips', ['-z', String(size), String(size), masterPngPath, '--out', path.join(linuxIconsDir, `${size}x${size}.png`)]);
  }

  const icoSizes = [16, 32, 48, 64, 128, 256];
  const icoPngPaths = icoSizes.map((size) => path.join(linuxIconsDir, `${size}x${size}.png`));
  createIco(icoPngPaths, buildIcoPath);

  console.log('Synchronized Electron icon assets from the native Swift AppIcon.icns.');
  console.log(`macOS: ${buildIcnsPath}`);
  console.log(`Windows: ${buildIcoPath}`);
  console.log(`Linux: ${linuxIconsDir}`);
  console.log(`Renderer: ${rendererIconPath}`);
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

function ensureDir(targetPath) {
  fs.mkdirSync(targetPath, { recursive: true });
}

function preferExisting(paths) {
  return paths.find((candidate) => fs.existsSync(candidate)) ?? null;
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'pipe' });
  if (result.status !== 0) {
    const stderr = result.stderr?.toString('utf8').trim();
    const stdout = result.stdout?.toString('utf8').trim();
    throw new Error(`Command failed: ${command} ${args.join(' ')}\n${stderr || stdout}`);
  }
}

function createIco(pngPaths, outputPath) {
  const pngBuffers = pngPaths.map((pngPath) => fs.readFileSync(pngPath));
  const count = pngBuffers.length;
  const header = Buffer.alloc(6 + count * 16);

  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  let offset = header.length;
  pngBuffers.forEach((pngBuffer, index) => {
    const { width, height } = readPngDimensions(pngBuffer);
    const entryOffset = 6 + index * 16;

    header.writeUInt8(width >= 256 ? 0 : width, entryOffset + 0);
    header.writeUInt8(height >= 256 ? 0 : height, entryOffset + 1);
    header.writeUInt8(0, entryOffset + 2);
    header.writeUInt8(0, entryOffset + 3);
    header.writeUInt16LE(1, entryOffset + 4);
    header.writeUInt16LE(32, entryOffset + 6);
    header.writeUInt32LE(pngBuffer.length, entryOffset + 8);
    header.writeUInt32LE(offset, entryOffset + 12);

    offset += pngBuffer.length;
  });

  fs.writeFileSync(outputPath, Buffer.concat([header, ...pngBuffers]));
}

function readPngDimensions(buffer) {
  if (buffer.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error('Expected PNG data while creating .ico file.');
  }

  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}
