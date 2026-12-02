// electron-store is a CommonJS module
// eslint-disable-next-line @typescript-eslint/no-var-requires
let Store: any;
try {
  Store = require('electron-store');
} catch {
  // Graceful fallback if electron-store is not available
}

const STORE_KEY = 'preferences';

export interface Preferences {
  defaultFormat: string;
  compressionLevel: number;
  showHiddenFiles: boolean;
  extractToSubfolder: boolean;
  overwriteExisting: boolean;
  confirmBeforeOverwrite: boolean;
  deleteArchiveAfterExtraction: boolean;
  preservePermissions: boolean;
  openAfterExtract: boolean;
  autoCheckUpdates: boolean;
  theme: 'system' | 'dark' | 'light';
}

const DEFAULT_PREFERENCES: Preferences = {
  defaultFormat: 'zip',
  compressionLevel: 6,
  showHiddenFiles: true,
  extractToSubfolder: true,
  overwriteExisting: false,
  confirmBeforeOverwrite: true,
  deleteArchiveAfterExtraction: false,
  preservePermissions: true,
  openAfterExtract: true,
  autoCheckUpdates: true,
  theme: 'system',
};

type PreferencesStoreInstance = {
  get(key: string, defaultValue?: Preferences): Preferences;
  set(key: string, value: Preferences): void;
};

let storeInstance: PreferencesStoreInstance | null = null;

function getStore(): PreferencesStoreInstance {
  if (storeInstance) return storeInstance;

  if (Store) {
    const s = new Store({
      name: 'preferences',
      defaults: { [STORE_KEY]: DEFAULT_PREFERENCES },
    });
    storeInstance = s as unknown as PreferencesStoreInstance;
  } else {
    let prefs = { ...DEFAULT_PREFERENCES };
    storeInstance = {
      get(_key: string, defaultValue?: Preferences) {
        return prefs ?? defaultValue ?? { ...DEFAULT_PREFERENCES };
      },
      set(_key: string, value: Preferences) {
        prefs = value;
      },
    };
  }

  return storeInstance;
}

export const PreferencesStore = {
  get(): Preferences {
    // Drop the retired updateServerURL setting from older installs.
    const { updateServerURL: _legacy, ...stored } = getStore().get(STORE_KEY, DEFAULT_PREFERENCES) as Preferences & {
      updateServerURL?: string;
    };
    return {
      ...DEFAULT_PREFERENCES,
      ...stored,
    };
  },

  save(next: Partial<Preferences>): Preferences {
    const merged = {
      ...PreferencesStore.get(),
      ...next,
    };
    getStore().set(STORE_KEY, merged);
    return merged;
  },
};
