import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pipeline } from 'stream/promises';
import { ArchiveService } from './archiveService';
import { findSevenZip, run } from './processRunner';
import { detectFormat } from './types';

export const SfxService = {
  async createSfx(archivePath: string, title = 'ZipOrZoom Archive', outputPath?: string): Promise<string> {
    if (detectFormat(archivePath) !== 'zip') {
      throw new Error('SFX creation is only supported for ZIP archives.');
    }

    if (process.platform === 'win32') {
      return createWindowsSfx(archivePath, outputPath);
    }

    const safeTitle = sanitizeTitle(title);
    const targetPath = outputPath ?? buildSfxPath(archivePath, 'sh');
    const scriptHeader = `#!/bin/bash
# Self-extracting archive created by ZipOrZoom
set -e
SFX_TITLE='${safeTitle}'
echo ""
echo "=== $SFX_TITLE ==="
echo "Self-Extracting Archive created by ZipOrZoom"
echo ""

DEST="\${1:-.}"
echo "Extracting to: $DEST"
echo ""

ARCHIVE_START=$(awk '/^__ARCHIVE_BELOW__$/ {print NR + 1; exit 0; }' "$0")
TEMP_DIR=$(mktemp -d)
trap 'rm -rf "$TEMP_DIR"' EXIT

tail -n+$ARCHIVE_START "$0" > "$TEMP_DIR/archive.zip"
unzip -o "$TEMP_DIR/archive.zip" -d "$DEST"

echo ""
echo "Extraction complete."
exit 0
__ARCHIVE_BELOW__
`;

    // Stream the archive after the header; never hold it in memory.
    fs.writeFileSync(targetPath, scriptHeader, 'utf8');
    await pipeline(fs.createReadStream(archivePath), fs.createWriteStream(targetPath, { flags: 'a' }));
    fs.chmodSync(targetPath, 0o755);

    return targetPath;
  },
};

function sanitizeTitle(title: string): string {
  return title
    .replace(/[\\"'`$\n;|&()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200) || 'ZipOrZoom Archive';
}

function buildSfxPath(archivePath: string, extension: 'exe' | 'sh'): string {
  const directory = path.dirname(archivePath);
  const baseName = path.basename(archivePath, path.extname(archivePath));
  return path.join(directory, `${baseName}.${extension}`);
}

async function createWindowsSfx(archivePath: string, outputPath?: string): Promise<string> {
  const toolPath = findSevenZip();
  if (!toolPath) {
    throw new Error('Windows SFX creation requires 7-Zip. Install 7-Zip and try again.');
  }

  const targetPath = outputPath ?? buildSfxPath(archivePath, 'exe');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ziporzoom-sfx-'));
  const extractDir = path.join(tempDir, 'payload');
  fs.mkdirSync(extractDir, { recursive: true });

  try {
    await ArchiveService.extract(archivePath, {
      destination: extractDir,
      overwriteExisting: true,
      preservePermissions: true,
    });

    const entries = fs
      .readdirSync(extractDir)
      .filter((name) => fs.existsSync(path.join(extractDir, name)));

    if (entries.length === 0) {
      throw new Error('Cannot create a Windows SFX from an empty archive.');
    }

    const result = await run(
      toolPath,
      ['a', '-t7z', '-mx=9', '-sfx', '--', targetPath, ...entries],
      { cwd: extractDir }
    );

    if (!result.succeeded || !fs.existsSync(targetPath)) {
      throw new Error(formatWindowsSfxError(result.stderr || result.stdout));
    }

    return targetPath;
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures
    }
  }
}

function formatWindowsSfxError(output: string): string {
  const normalized = output.trim();
  if (normalized.includes('No such file or directory')) {
    return '7-Zip could not find its SFX module. Install the full 7-Zip package and try again.';
  }
  return normalized || 'Failed to create Windows SFX archive.';
}
