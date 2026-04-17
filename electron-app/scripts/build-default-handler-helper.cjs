const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

if (process.platform !== 'darwin') {
  process.exit(0);
}

const root = path.resolve(__dirname, '..');
const sourcePath = path.join(root, 'src', 'native', 'SetDefaultArchiveHandler.swift');
const outputDir = path.join(root, 'build', 'native');
const outputPath = path.join(outputDir, 'ziporzoom-default-handler-helper');

fs.mkdirSync(outputDir, { recursive: true });

execFileSync('xcrun', [
  'swiftc',
  sourcePath,
  '-O',
  '-o',
  outputPath,
], { stdio: 'inherit' });

fs.chmodSync(outputPath, 0o755);
console.log(`Built ${outputPath}`);
