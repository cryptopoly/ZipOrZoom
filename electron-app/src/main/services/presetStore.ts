import type { CompressionPreset, ArchiveFormat } from './types';

// electron-store is a CommonJS module
// eslint-disable-next-line @typescript-eslint/no-var-requires
let Store: any;
try {
  Store = require('electron-store');
} catch {
  // Graceful fallback if electron-store is not available
}

const STORE_KEY = 'compressionPresets';

/**
 * Default presets matching the Swift version's CompressionPreset.defaultPresets.
 */
const DEFAULT_PRESETS: CompressionPreset[] = [
  {
    id: 'default-quick-zip',
    name: 'Quick ZIP',
    format: 'zip' as ArchiveFormat,
    compressionLevel: 3,
    solidArchive: false,
    updateMode: 'add',
  },
  {
    id: 'default-best-7z',
    name: 'Best Compression (7z)',
    format: 'sevenZip' as ArchiveFormat,
    compressionLevel: 9,
    solidArchive: true,
    sevenZipMethod: 'LZMA2',
    dictionarySize: '256m',
    updateMode: 'add',
  },
  {
    id: 'default-email',
    name: 'Email Attachment',
    format: 'zip' as ArchiveFormat,
    compressionLevel: 6,
    solidArchive: false,
    splitSizeBytes: 25 * 1024 * 1024,
    updateMode: 'add',
  },
  {
    id: 'default-secure-rar',
    name: 'Secure RAR',
    format: 'rar' as ArchiveFormat,
    compressionLevel: 5,
    solidArchive: true,
    recoveryRecordPercent: 3,
    updateMode: 'add',
  },
  {
    id: 'default-photo-backup',
    name: 'Photo Backup',
    format: 'zip' as ArchiveFormat,
    compressionLevel: 0,
    solidArchive: false,
    updateMode: 'add',
  },
];

type PresetStoreInstance = {
  get(key: string, defaultValue?: CompressionPreset[]): CompressionPreset[];
  set(key: string, value: CompressionPreset[]): void;
};

let storeInstance: PresetStoreInstance | null = null;

function getStore(): PresetStoreInstance {
  if (storeInstance) return storeInstance;

  if (Store) {
    const s = new Store({
      name: 'compression-presets',
      defaults: {
        [STORE_KEY]: DEFAULT_PRESETS,
      },
    });
    storeInstance = s as unknown as PresetStoreInstance;
  } else {
    // In-memory fallback
    let presets = [...DEFAULT_PRESETS];
    storeInstance = {
      get(_key: string, defaultValue?: CompressionPreset[]) {
        return presets.length ? presets : (defaultValue ?? []);
      },
      set(_key: string, value: CompressionPreset[]) {
        presets = value;
      },
    };
  }

  return storeInstance;
}

/**
 * Compression presets CRUD using electron-store.
 * Equivalent of Swift PresetStore.
 */
export const PresetStore = {

  getAll(): CompressionPreset[] {
    return getStore().get(STORE_KEY, DEFAULT_PRESETS);
  },

  getById(id: string): CompressionPreset | undefined {
    return PresetStore.getAll().find((p) => p.id === id);
  },

  add(preset: CompressionPreset): void {
    const presets = PresetStore.getAll();
    presets.push(preset);
    getStore().set(STORE_KEY, presets);
  },

  update(preset: CompressionPreset): void {
    const presets = PresetStore.getAll();
    const idx = presets.findIndex((p) => p.id === preset.id);
    if (idx !== -1) {
      presets[idx] = preset;
      getStore().set(STORE_KEY, presets);
    }
  },

  delete(id: string): void {
    const presets = PresetStore.getAll().filter((p) => p.id !== id);
    getStore().set(STORE_KEY, presets);
  },

  resetToDefaults(): void {
    getStore().set(STORE_KEY, [...DEFAULT_PRESETS]);
  },

  get defaultPresets(): CompressionPreset[] {
    return [...DEFAULT_PRESETS];
  },
};
