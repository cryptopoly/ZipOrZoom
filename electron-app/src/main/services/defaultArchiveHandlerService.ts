import { execFile } from 'child_process';
import { promises as fs, constants as fsConstants } from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { app } from 'electron';

const execFileAsync = promisify(execFile);
const APP_BUNDLE_ID = 'com.ziporzoom.app';

const ARCHIVE_EXTENSIONS = [
  'zip',
  'tar',
  'gz',
  'tgz',
  'bz2',
  'tbz2',
  'tbz',
  'xz',
  'txz',
  'rar',
  '7z',
  'zst',
  'tzst',
  'br',
  'lz4',
] as const;

interface HelperResponse {
  bundleID: string;
  updated: Record<string, string>;
  unresolved: string[];
  failures: Array<{ extension: string; code: number }>;
}

export interface DefaultArchiveHandlerResult {
  message: string;
  updatedExtensions: string[];
  unresolvedExtensions: string[];
}

export const DefaultArchiveHandlerService = {
  isSupported(): boolean {
    return process.platform === 'darwin';
  },

  async setAsDefault(): Promise<DefaultArchiveHandlerResult> {
    if (!this.isSupported()) {
      throw new Error('Setting default archive handlers is currently supported on macOS only.');
    }

    const helperPath = await resolveHelperPath();
    const { stdout } = await execFileAsync(helperPath, [APP_BUNDLE_ID, ...ARCHIVE_EXTENSIONS]);
    const response = JSON.parse(stdout) as HelperResponse;

    if (response.failures.length > 0 && Object.keys(response.updated).length === 0) {
      throw new Error('macOS did not accept the default archive handler update.');
    }

    return {
      message: buildResultMessage(response),
      updatedExtensions: Object.keys(response.updated),
      unresolvedExtensions: response.unresolved,
    };
  },
};

async function resolveHelperPath(): Promise<string> {
  const helperPath = app.isPackaged
    ? path.join(process.resourcesPath, 'ziporzoom-default-handler-helper')
    : path.join(app.getAppPath(), 'build', 'native', 'ziporzoom-default-handler-helper');

  await fs.access(helperPath, fsConstants.X_OK);
  return helperPath;
}

function buildResultMessage(response: HelperResponse): string {
  const updatedCount = Object.keys(response.updated).length;
  const unresolvedCount = response.unresolved.length;

  if (updatedCount === 0) {
    return 'ZipOrZoom could not update any archive associations.';
  }

  if (unresolvedCount === 0) {
    return `ZipOrZoom is now the default archive app for ${updatedCount} registered file types.`;
  }

  return `ZipOrZoom updated ${updatedCount} file types. ${unresolvedCount} extensions still need Finder’s Open With > Change All… fallback.`;
}
