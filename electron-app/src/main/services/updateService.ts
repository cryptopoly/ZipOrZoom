import * as https from 'https';
import * as http from 'http';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { app } from 'electron';
import type { UpdateManifest } from './types';

type PendingInstall =
  | { kind: 'appBundle'; path: string }
  | { kind: 'installer'; path: string };

let pendingInstall: PendingInstall | null = null;

/**
 * Auto-update service — checks for updates, downloads with progress, verifies checksum.
 * Equivalent of Swift UpdateService.
 */
export const UpdateService = {

  /**
   * Check for an available update by fetching the manifest from the server.
   * Returns the manifest if a newer version is available, null otherwise.
   */
  async checkForUpdate(serverURL: string): Promise<UpdateManifest | null> {
    const baseURL = normalizeSecureUpdateURL(serverURL, 'update server');
    const manifestURL = new URL('update/latest.json', ensureTrailingSlash(baseURL)).toString();

    const data = await fetchJSON(manifestURL);
    const manifest = data as UpdateManifest;

    const currentVersion = app.getVersion();
    if (compareVersions(manifest.version, currentVersion) > 0) {
      return manifest;
    }

    return null;
  },

  /**
   * Download the update package with progress reporting.
   * Returns the path to the downloaded file.
   */
  async downloadUpdate(
    manifest: UpdateManifest,
    onProgress: (fraction: number) => void
  ): Promise<string> {
    const downloadURL = normalizeSecureUpdateURL(manifest.downloadURL, 'update download');
    const tempDir = path.join(os.tmpdir(), `ziporzoom-update-${Date.now()}`);
    fs.mkdirSync(tempDir, { recursive: true });

    const fileName = downloadFileName(downloadURL);
    const downloadPath = path.join(tempDir, fileName);

    await downloadWithProgress(downloadURL, downloadPath, onProgress);

    // Verify SHA-256 checksum
    const fileBuffer = fs.readFileSync(downloadPath);
    const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    if (!manifest.sha256) {
      throw new Error('Update manifest is missing a SHA-256 checksum.');
    }

    if (hash.toLowerCase() !== manifest.sha256.toLowerCase()) {
      fs.unlinkSync(downloadPath);
      throw new Error('Downloaded file checksum does not match (possible corruption)');
    }

    if (process.platform === 'darwin' && downloadPath.toLowerCase().endsWith('.zip')) {
      const appBundlePath = await extractMacAppBundle(downloadPath, tempDir);
      pendingInstall = { kind: 'appBundle', path: appBundlePath };
    } else {
      pendingInstall = { kind: 'installer', path: downloadPath };
    }

    return pendingInstall.path;
  },

  async installDownloadedUpdate(): Promise<void> {
    if (!pendingInstall) {
      throw new Error('No downloaded update is ready to install yet.');
    }

    if (pendingInstall.kind === 'appBundle') {
      installMacAppBundle(pendingInstall.path);
      return;
    }

    const installerPath = pendingInstall.path;
    if (process.platform === 'win32' || process.platform === 'linux') {
      const { shell } = await import('electron');
      const openResult = await shell.openPath(installerPath);
      if (openResult) {
        throw new Error(openResult);
      }

      setTimeout(() => {
        app.quit();
      }, 500);
      return;
    }

    throw new Error('Unsupported update install flow for this platform.');
  },

  /**
   * Compare two semantic version strings.
   * Returns positive if a > b, negative if a < b, 0 if equal.
   */
  compareVersions,
};

// ──────────────────────────────────────────────────────────
//  Version comparison
// ──────────────────────────────────────────────────────────

function compareVersions(a: string, b: string): number {
  const aParts = a.split('.').map(Number);
  const bParts = b.split('.').map(Number);
  const maxLen = Math.max(aParts.length, bParts.length);

  for (let i = 0; i < maxLen; i++) {
    const aVal = i < aParts.length ? (aParts[i] || 0) : 0;
    const bVal = i < bParts.length ? (bParts[i] || 0) : 0;
    if (aVal > bVal) return 1;
    if (aVal < bVal) return -1;
  }
  return 0;
}

function downloadFileName(downloadURL: string): string {
  try {
    const parsed = new URL(downloadURL);
    const candidate = path.basename(parsed.pathname);
    return candidate || 'ZipOrZoom-update.zip';
  } catch {
    return 'ZipOrZoom-update.zip';
  }
}

function ensureTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

function normalizeSecureUpdateURL(rawURL: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawURL);
  } catch {
    throw new Error(`Invalid ${label} URL.`);
  }

  const hostname = parsed.hostname.toLowerCase();
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';

  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocalhost)) {
    return parsed.toString();
  }

  if (parsed.protocol === 'http:') {
    parsed.protocol = 'https:';
    return parsed.toString();
  }

  throw new Error(`${label} must use HTTP or HTTPS.`);
}

async function extractMacAppBundle(zipPath: string, tempDir: string): Promise<string> {
  const unzipDir = path.join(tempDir, 'app');
  fs.mkdirSync(unzipDir, { recursive: true });

  await new Promise<void>((resolve, reject) => {
    const { spawn } = require('child_process') as typeof import('child_process');
    const proc = spawn('/usr/bin/ditto', ['-xk', zipPath, unzipDir]);
    proc.on('error', reject);
    proc.on('close', (code: number | null) => {
      if ((code ?? 1) === 0) {
        resolve();
      } else {
        reject(new Error('Failed to unzip the downloaded update.'));
      }
    });
  });

  const entries = fs.readdirSync(unzipDir).map((name) => path.join(unzipDir, name));
  const appBundle = entries.find((entry) => entry.toLowerCase().endsWith('.app'));
  if (!appBundle) {
    throw new Error('The downloaded update did not contain an app bundle.');
  }

  return appBundle;
}

function installMacAppBundle(newAppPath: string): void {
  const currentAppPath = app.getPath('exe');
  const currentBundlePath = path.resolve(currentAppPath, '..', '..', '..');
  if (!currentBundlePath.toLowerCase().endsWith('.app')) {
    throw new Error('Cannot install an update while running outside a packaged app bundle.');
  }

  const { spawn } = require('child_process') as typeof import('child_process');
  const launcher = spawn('/bin/bash', [
    '-c',
    'sleep 2; rm -rf "$1"; cp -R "$2" "$1"; open "$1"',
    '--',
    currentBundlePath,
    newAppPath,
  ], {
    detached: true,
    stdio: 'ignore',
  });
  launcher.unref();

  setTimeout(() => {
    app.quit();
  }, 250);
}

// ──────────────────────────────────────────────────────────
//  HTTP helpers
// ──────────────────────────────────────────────────────────

function fetchJSON(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    client.get(url, (res) => {
      // Follow redirects
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        fetchJSON(res.headers.location).then(resolve).catch(reject);
        return;
      }

      if (res.statusCode && res.statusCode >= 400) {
        reject(new Error(`HTTP ${res.statusCode} fetching ${url}`));
        return;
      }

      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        try {
          const body = Buffer.concat(chunks).toString('utf-8');
          resolve(JSON.parse(body));
        } catch (err) {
          reject(err);
        }
      });
      res.on('error', reject);
    }).on('error', reject);
  });
}

function downloadWithProgress(
  url: string,
  destPath: string,
  onProgress: (fraction: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    client.get(url, (res) => {
      // Follow redirects
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        downloadWithProgress(res.headers.location, destPath, onProgress)
          .then(resolve)
          .catch(reject);
        return;
      }

      if (res.statusCode && res.statusCode >= 400) {
        reject(new Error(`HTTP ${res.statusCode} downloading update`));
        return;
      }

      const expectedLength = parseInt(res.headers['content-length'] ?? '0', 10);
      const writeStream = fs.createWriteStream(destPath);
      let received = 0;

      res.on('data', (chunk: Buffer) => {
        received += chunk.length;
        writeStream.write(chunk);
        if (expectedLength > 0) {
          onProgress(Math.min(received / expectedLength, 1.0));
        }
      });

      res.on('end', () => {
        writeStream.end();
        writeStream.on('finish', () => resolve());
      });

      res.on('error', (err) => {
        writeStream.destroy();
        reject(err);
      });
    }).on('error', reject);
  });
}
