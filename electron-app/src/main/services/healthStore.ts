import * as fs from 'fs';

let Store: any;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Store = require('electron-store');
} catch {
  // fallback below
}

const STORE_KEY = 'healthEntries';

export interface StoredHealthEntry {
  path: string;
  name: string;
  status: 'ok' | 'failed' | 'unchecked';
  enabled: boolean;
  lastChecked?: string;
  message?: string;
}

type HealthStoreInstance = {
  get(key: string, defaultValue?: StoredHealthEntry[]): StoredHealthEntry[];
  set(key: string, value: StoredHealthEntry[]): void;
};

let storeInstance: HealthStoreInstance | null = null;

function getStore(): HealthStoreInstance {
  if (storeInstance) return storeInstance;

  if (Store) {
    const store = new Store({
      name: 'health-dashboard',
      defaults: { [STORE_KEY]: [] },
    });
    storeInstance = store as HealthStoreInstance;
  } else {
    let entries: StoredHealthEntry[] = [];
    storeInstance = {
      get(_key: string, defaultValue?: StoredHealthEntry[]) {
        return entries.length ? entries : (defaultValue ?? []);
      },
      set(_key: string, value: StoredHealthEntry[]) {
        entries = value;
      },
    };
  }

  return storeInstance;
}

export const HealthStore = {
  getAll(seedPaths: string[] = []): StoredHealthEntry[] {
    const stored = getStore()
      .get(STORE_KEY, [])
      .filter((entry) => fs.existsSync(entry.path));

    if (stored.length > 0) {
      return stored;
    }

    if (seedPaths.length === 0) {
      return [];
    }

    const seeded = seedPaths
      .filter((entryPath, index, all) => all.indexOf(entryPath) === index)
      .map((entryPath) => createEntry(entryPath));
    getStore().set(STORE_KEY, seeded);
    return seeded;
  },

  addMany(paths: string[]): StoredHealthEntry[] {
    const current = HealthStore.getAll();
    const next = [...current];

    for (const entryPath of paths) {
      if (!fs.existsSync(entryPath) || next.some((entry) => entry.path === entryPath)) continue;
      next.push(createEntry(entryPath));
    }

    getStore().set(STORE_KEY, next);
    return next;
  },

  remove(entryPath: string): StoredHealthEntry[] {
    const next = HealthStore.getAll().filter((entry) => entry.path !== entryPath);
    getStore().set(STORE_KEY, next);
    return next;
  },

  toggle(entryPath: string, enabled?: boolean): StoredHealthEntry[] {
    const next = HealthStore.getAll().map((entry) => (
      entry.path === entryPath
        ? { ...entry, enabled: typeof enabled === 'boolean' ? enabled : !entry.enabled }
        : entry
    ));
    getStore().set(STORE_KEY, next);
    return next;
  },

  update(entryPath: string, patch: Partial<StoredHealthEntry>): StoredHealthEntry[] {
    const existing = HealthStore.getAll();
    const found = existing.find((entry) => entry.path === entryPath);
    const next = found
      ? existing.map((entry) => entry.path === entryPath ? { ...entry, ...patch } : entry)
      : [...existing, { ...createEntry(entryPath), ...patch }];
    getStore().set(STORE_KEY, next);
    return next;
  },
};

function createEntry(entryPath: string): StoredHealthEntry {
  return {
    path: entryPath,
    name: entryPath.split(/[\\/]/).filter(Boolean).pop() ?? entryPath,
    status: 'unchecked',
    enabled: true,
  };
}
