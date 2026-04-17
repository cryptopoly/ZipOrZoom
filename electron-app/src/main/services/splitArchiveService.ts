import * as fs from 'fs';
import * as path from 'path';

export const SplitArchiveService = {
  async split(archivePath: string, chunkSizeBytes: number): Promise<string[]> {
    if (!Number.isFinite(chunkSizeBytes) || chunkSizeBytes <= 0) {
      throw new Error('Split size must be greater than zero.');
    }

    const stats = fs.statSync(archivePath);
    if (!stats.isFile()) {
      throw new Error('Only files can be split into volumes.');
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
};

function removeExistingParts(archivePath: string): void {
  const directory = path.dirname(archivePath);
  const prefix = `${path.basename(archivePath)}.part`;

  for (const entry of fs.readdirSync(directory)) {
    if (entry.startsWith(prefix)) {
      fs.rmSync(path.join(directory, entry), { force: true });
    }
  }
}

function buildPartPath(archivePath: string, index: number): string {
  const directory = path.dirname(archivePath);
  const baseName = path.basename(archivePath);
  return path.join(directory, `${baseName}.part${partSuffix(index)}`);
}

function partSuffix(index: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz';
  let value = index;
  let suffix = '';

  do {
    suffix = alphabet[value % 26] + suffix;
    value = Math.floor(value / 26);
  } while (value > 0);

  return suffix.length >= 2 ? suffix : suffix.padStart(2, 'a');
}
