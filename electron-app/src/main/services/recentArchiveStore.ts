import * as fs from 'fs';

// electron-store is a CommonJS module
// eslint-disable-next-line @typescript-eslint/no-var-requires
let Store: any;
try {
  Store = require('electron-store');
} catch {
  // Graceful fallback if electron-store is not available
}

const STORE_KEY = 'recentArchives';
const MAX_RECENTS = 10;

type RecentStoreInstance = {
  get(key: string, defaultValue?: string[]): string[];
  set(key: string, value: string[]): void;
};

let storeInstance: RecentStoreInstance | null = null;

function getStore(): RecentStoreInstance {
  if (storeInstance) return storeInstance;

  if (Store) {
    const s = new Store({
      name: 'recent-archives',
      defaults: { [STORE_KEY]: [] },
    });
    storeInstance = s as unknown as RecentStoreInstance;
  } else {
    let recents: string[] = [];
    storeInstance = {
      get(_key: string, defaultValue?: string[]) {
        return recents.length ? recents : (defaultValue ?? []);
      },
      set(_key: string, value: string[]) {
        recents = value;
      },
    };
  }

  return storeInstance;
}

export const RecentArchiveStore = {
  getAll(): string[] {
    return getStore()
      .get(STORE_KEY, [])
      .filter((archivePath) => fs.existsSync(archivePath));
  },

  recordOpen(archivePath: string): void {
    const next = [
      archivePath,
      ...RecentArchiveStore.getAll().filter((existing) => existing !== archivePath),
    ].slice(0, MAX_RECENTS);

    getStore().set(STORE_KEY, next);
  },

  remove(archivePath: string): void {
    const next = RecentArchiveStore.getAll().filter((existing) => existing !== archivePath);
    getStore().set(STORE_KEY, next);
  },

  clear(): void {
    getStore().set(STORE_KEY, []);
  },
};
