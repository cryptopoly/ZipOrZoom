import * as fs from 'fs';
import * as path from 'path';
import { pipeline } from 'stream/promises';

/** Volumes are named `<archive>.part001`, `<archive>.part002`, ... */
const PART_PATTERN = /^(.*)\.part(\d{3})$/;
const MAX_PARTS = 999;

export const SplitArchiveService = {
  async split(archivePath: string, chunkSizeBytes: number): Promise<string[]> {
    if (!Number.isFinite(chunkSizeBytes) || chunkSizeBytes <= 0) {
      throw new Error('Split size must be greater than zero.');
    }

    const stats = fs.statSync(archivePath);
    if (!stats.isFile()) {
      throw new Error('Only files can be split into volumes.');
    }
    if (Math.ceil(stats.size / chunkSizeBytes) > MAX_PARTS) {
      throw new Error(`Split size is too small: more than ${MAX_PARTS} parts would be needed.`);
    }

    removeExistingParts(archivePath);

    const readHandle = await fs.promises.open(archivePath, 'r');
    const parts: string[] = [];
    let offset = 0;
    let partIndex = 0;

    try {
      while (offset < stats.size) {
        const partSize = Math.min(chunkSizeBytes, stats.size - offset);
        const partPath = buildPartPath(archivePath, partIndex);
        const writeHandle = await fs.promises.open(partPath, 'w');

        try {
          let written = 0;
          while (written < partSize) {
            const nextChunkSize = Math.min(1_048_576, partSize - written);
            const buffer = Buffer.allocUnsafe(nextChunkSize);
            const { bytesRead } = await readHandle.read(buffer, 0, nextChunkSize, offset);
            if (bytesRead === 0) break;
            await writeHandle.write(buffer.subarray(0, bytesRead));
            offset += bytesRead;
            written += bytesRead;
          }
        } finally {
          await writeHandle.close();
        }

        parts.push(partPath);
        partIndex += 1;
      }
    } finally {
      await readHandle.close();
    }

    return parts;
  },

  /** `/dir/a.zip` for `/dir/a.zip.part001`, or null when not a split volume. */
  splitVolumeBase(partPath: string): string | null {
    const match = PART_PATTERN.exec(path.basename(partPath));
    return match ? path.join(path.dirname(partPath), match[1]) : null;
  },

  /**
   * Concatenate every volume of the set that `partPath` belongs to into
   * `outputPath` (default: the original name next to the parts). Refuses
   * gaps in the numbering and never overwrites an existing file.
   */
  async join(partPath: string, outputPath?: string): Promise<string> {
    const base = SplitArchiveService.splitVolumeBase(partPath);
    if (!base) {
      throw new Error(`${path.basename(partPath)} is not a split volume (expected a .part001-style name).`);
    }

    const parts = listParts(base);
    if (parts.length === 0 || parts[0].index !== 1) {
      throw new Error(`Split volume ${path.basename(base)}.part001 is missing.`);
    }
    for (let i = 0; i < parts.length; i += 1) {
      if (parts[i].index !== i + 1) {
        throw new Error(`Split volume ${path.basename(buildPartPath(base, i))} is missing.`);
      }
    }

    const target = outputPath ?? base;
    if (fs.existsSync(target)) {
      throw new Error(`${target} already exists. Move it away or choose another output path.`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });

    try {
      // 'wx' fails instead of overwriting a file that appeared meanwhile.
      const out = fs.createWriteStream(target, { flags: 'wx' });
      await new Promise<void>((resolve, reject) => {
        out.once('open', () => resolve());
        out.once('error', reject);
      });
      for (const part of parts) {
        await pipeline(fs.createReadStream(part.path), out, { end: false });
      }
      await new Promise<void>((resolve, reject) => {
        out.end(() => resolve());
        out.once('error', reject);
      });
    } catch (err) {
      fs.rmSync(target, { force: true });
      throw err;
    }

    return target;
  },
};

function listParts(base: string): Array<{ index: number; path: string }> {
  const directory = path.dirname(base);
  const baseName = path.basename(base);
  const parts: Array<{ index: number; path: string }> = [];
  for (const entry of fs.readdirSync(directory)) {
    const match = PART_PATTERN.exec(entry);
    if (match && match[1] === baseName) {
      parts.push({ index: Number(match[2]), path: path.join(directory, entry) });
    }
  }
  return parts.sort((a, b) => a.index - b.index);
}

/** Delete only our own volumes (`<name>.partNNN`) left over from an earlier split. */
function removeExistingParts(archivePath: string): void {
  for (const part of listParts(archivePath)) {
    fs.rmSync(part.path, { force: true });
  }
}

function buildPartPath(archivePath: string, index: number): string {
  return `${archivePath}.part${String(index + 1).padStart(3, '0')}`;
}
