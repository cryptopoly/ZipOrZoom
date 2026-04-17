import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import type { FileHashResult } from './types';

/**
 * Hash/checksum service using Node's crypto module.
 * Supports md5, sha1, sha256, sha512, crc32.
 * Equivalent of Swift HashChecksumService, but uses native Node instead of 7z CLI.
 */
export const HashService = {

  /**
   * Compute hashes for the given files using the specified algorithms.
   * Uses streaming file reads for memory efficiency on large files.
   */
  async computeHashes(
    filePaths: string[],
    algorithms: string[]
  ): Promise<FileHashResult[]> {
    if (!filePaths.length || !algorithms.length) return [];

    const results: FileHashResult[] = [];

    for (const filePath of filePaths) {
      for (const algorithm of algorithms) {
        const hash = await computeSingleHash(filePath, algorithm);
        results.push({
          filePath,
          fileName: path.basename(filePath),
          algorithm,
          hash,
        });
      }
    }

    return results;
  },
};

/**
 * Compute a single hash for a single file using streaming reads.
 */
async function computeSingleHash(filePath: string, algorithm: string): Promise<string> {
  const normalizedAlg = algorithm.toLowerCase();

  if (normalizedAlg === 'crc32') {
    return computeCrc32(filePath);
  }

  // Map algorithm names to Node crypto names
  const cryptoAlgorithm = normalizeCryptoAlgorithm(normalizedAlg);

  return new Promise((resolve, reject) => {
    const hash = crypto.createHash(cryptoAlgorithm);
    const stream = fs.createReadStream(filePath);

    stream.on('data', (chunk) => {
      hash.update(chunk);
    });

    stream.on('end', () => {
      resolve(hash.digest('hex').toUpperCase());
    });

    stream.on('error', (err) => {
      reject(new Error(`Failed to hash ${filePath}: ${err.message}`));
    });
  });
}

/**
 * Compute CRC32 using zlib.crc32.
 */
async function computeCrc32(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    let crc = 0;

    stream.on('data', (chunk: Buffer | string) => {
      if (typeof chunk === 'string') chunk = Buffer.from(chunk);
      crc = zlib.crc32(chunk, crc);
    });

    stream.on('end', () => {
      // Convert to unsigned 32-bit and format as uppercase hex
      const unsigned = crc >>> 0;
      resolve(unsigned.toString(16).toUpperCase().padStart(8, '0'));
    });

    stream.on('error', (err) => {
      reject(new Error(`Failed to compute CRC32 for ${filePath}: ${err.message}`));
    });
  });
}

/**
 * Normalize algorithm name to what Node's crypto module expects.
 */
function normalizeCryptoAlgorithm(alg: string): string {
  switch (alg) {
    case 'md5': return 'md5';
    case 'sha1': return 'sha1';
    case 'sha256': return 'sha256';
    case 'sha512': return 'sha512';
    default: return alg;
  }
}
