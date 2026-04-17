// =============================================================================
// IPC Channel Constants & Window API Type
// =============================================================================

import type {
  ArchiveItem,
  ArchiveMetadata,
  CreateArchiveOptions,
  ExtractOptions,
} from './archive';

// ---------------------------------------------------------------------------
// IPC Channel Names
// ---------------------------------------------------------------------------

export const IPC_CHANNELS = {
  // Archive operations
  ARCHIVE_LIST_CONTENTS: 'archive:list-contents',
  ARCHIVE_EXTRACT: 'archive:extract',
  ARCHIVE_CREATE: 'archive:create',
  ARCHIVE_TEST: 'archive:test',

  // Dialog operations
  DIALOG_OPEN_FILE: 'dialog:open-file',
  DIALOG_OPEN_DIRECTORY: 'dialog:open-directory',
  DIALOG_SAVE_FILE: 'dialog:save-file',

  // Shell operations
  SHELL_OPEN_PATH: 'shell:open-path',
  SHELL_SHOW_ITEM_IN_FOLDER: 'shell:show-item-in-folder',

  // App info
  APP_GET_VERSION: 'app:get-version',
  APP_GET_PLATFORM: 'app:get-platform',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

// ---------------------------------------------------------------------------
// Dialog Types
// ---------------------------------------------------------------------------

export interface OpenFileOptions {
  title?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
  multiple?: boolean;
}

export interface SaveFileOptions {
  title?: string;
  defaultPath?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
}

// ---------------------------------------------------------------------------
// IPC Result Wrapper
// ---------------------------------------------------------------------------

export interface IpcResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

// ---------------------------------------------------------------------------
// Window API exposed via contextBridge (preload)
// ---------------------------------------------------------------------------

export interface ElectronApi {
  archive: {
    listContents(
      archivePath: string,
      password?: string,
    ): Promise<IpcResult<{ items: ArchiveItem[]; metadata: ArchiveMetadata }>>;

    extract(
      archivePath: string,
      options: ExtractOptions,
    ): Promise<IpcResult<void>>;

    create(
      outputPath: string,
      sourcePaths: string[],
      options: CreateArchiveOptions,
    ): Promise<IpcResult<void>>;

    test(
      archivePath: string,
      password?: string,
    ): Promise<IpcResult<{ passed: boolean; output: string }>>;
  };

  dialog: {
    openFile(options?: OpenFileOptions): Promise<string[] | null>;
    openDirectory(): Promise<string | null>;
    saveFile(options?: SaveFileOptions): Promise<string | null>;
  };

  shell: {
    openPath(path: string): Promise<string>;
    showItemInFolder(path: string): void;
  };

  app: {
    getVersion(): Promise<string>;
    getPlatform(): Promise<NodeJS.Platform>;
  };
}

// Window.api type augmentation is in types/index.ts (authoritative, flat API)
