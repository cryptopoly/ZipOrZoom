import { create } from 'zustand';
import type { ArchiveItem, ArchiveInfo, SortField, SortDirection } from '../types';

export interface CreateDialogDraft {
  archiveName?: string;
  destination?: string;
  format?: string;
  compressionLevel?: number;
  password?: string;
  files?: string[];
  updateMode?: 'add' | 'update' | 'freshen' | 'synchronize';
  solidArchive?: boolean;
  recoveryRecordPercent?: number;
  lockArchive?: boolean;
  archiveComment?: string;
  splitSizeBytes?: number;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  resolve: (confirmed: boolean) => void;
}

/** Readable message from an IPC error (drops Electron's "Error invoking remote method" prefix). */
export function toErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const cleaned = raw.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '').trim();
  return cleaned || fallback;
}

interface ArchiveState {
  // Archive data
  archiveURL: string | null;
  archiveInfo: ArchiveInfo | null;
  items: ArchiveItem[];
  displayedItems: ArchiveItem[];
  selectedItems: Set<string>;
  currentPath: string;
  pathHistory: string[];
  pathForwardStack: string[];
  isLoading: boolean;
  error: string | null;
  statusMessage: string;
  searchQuery: string;
  searchFocusNonce: number;
  password: string | null;
  isFlatView: boolean;
  showHiddenFiles: boolean;
  theme: 'dark' | 'light';

  // Sorting
  sortField: SortField;
  sortDirection: SortDirection;

  // Dialog visibility
  showCreateDialog: boolean;
  showExtractDialog: boolean;
  showTestDialog: boolean;
  showHashDialog: boolean;
  showDiffDialog: boolean;
  showBatchDialog: boolean;
  showPresetsDialog: boolean;
  showWatchDialog: boolean;
  showHealthDialog: boolean;
  showPreferences: boolean;
  showAbout: boolean;
  showHelpGuide: boolean;
  showBenchmark: boolean;
  showHistoryDialog: boolean;
  showArchiveInfoDialog: boolean;
  showCommentDialog: boolean;
  showSplitDialog: boolean;
  showSfxDialog: boolean;
  showRecompressionDialog: boolean;
  recompressionSourcePath: string | null;
  showRepairDialog: boolean;
  repairSourcePath: string | null;
  splitSourcePath: string | null;
  sfxSourcePath: string | null;
  showUpdateDialog: boolean;
  showPasswordPrompt: boolean;
  passwordPromptPath: string | null;
  passwordPromptMessage: string;
  showKeyboardShortcuts: boolean;
  createDialogDraft: CreateDialogDraft | null;
  confirmRequest: ConfirmRequest | null;

  // Actions
  openArchive: (path: string, password?: string) => Promise<void>;
  closeArchive: () => void;
  navigateInto: (item: ArchiveItem) => void;
  goBack: () => void;
  goForward: () => void;
  goUp: () => void;
  navigateToPath: (path: string) => void;
  extractAll: (destination: string) => Promise<void>;
  extractSelected: (destination: string) => Promise<void>;
  testArchive: () => Promise<{ success: boolean; output: string }>;
  deleteSelected: () => Promise<void>;
  selectItem: (id: string, multi?: boolean) => void;
  selectAll: () => void;
  clearSelection: () => void;
  setSort: (field: SortField) => void;
  setSearch: (query: string) => void;
  requestSearchFocus: () => void;
  toggleFlatView: () => void;
  openSplitDialog: (sourcePath?: string) => void;
  openSfxDialog: (sourcePath?: string) => void;
  openRecompressionDialog: (sourcePath?: string) => void;
  openRepairDialog: (sourcePath?: string) => void;
  setPassword: (password: string | null) => void;
  openCreateDialogWithDraft: (draft?: CreateDialogDraft) => void;
  consumeCreateDialogDraft: () => CreateDialogDraft | null;
  dismissPasswordPrompt: () => void;
  loadPreferencesSnapshot: (prefs: { showHiddenFiles?: boolean; theme?: 'dark' | 'light' }) => void;
  setTheme: (theme: 'dark' | 'light') => Promise<void>;
  setDialog: (name: string, open: boolean) => void;
  setStatusMessage: (msg: string) => void;
  refreshArchive: () => Promise<void>;
  setError: (error: string | null) => void;
  requestConfirm: (request: Omit<ConfirmRequest, 'resolve'>) => Promise<boolean>;
  resolveConfirm: (confirmed: boolean) => void;
}

function getDisplayedItems(
  items: ArchiveItem[],
  currentPath: string,
  searchQuery: string,
  isFlatView: boolean,
  showHiddenFiles: boolean,
  sortField: SortField,
  sortDirection: SortDirection
): ArchiveItem[] {
  let filtered: ArchiveItem[];

  if (isFlatView) {
    filtered = items.filter((item) => !item.isDirectory);
  } else {
    filtered = items.filter((item) => {
      if (currentPath === '') {
        const parts = item.path.split('/').filter(Boolean);
        return parts.length === 1;
      }
      const prefix = currentPath.endsWith('/') ? currentPath : currentPath + '/';
      if (!item.path.startsWith(prefix)) return false;
      const remaining = item.path.slice(prefix.length);
      const parts = remaining.split('/').filter(Boolean);
      return parts.length === 1;
    });
  }

  if (!showHiddenFiles) {
    filtered = filtered.filter((item) => !item.name.startsWith('.'));
  }

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter((item) => item.name.toLowerCase().includes(q));
  }

  // Sort
  filtered.sort((a, b) => {
    // Directories first
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? -1 : 1;
    }

    let cmp = 0;
    switch (sortField) {
      case 'name':
        cmp = a.name.localeCompare(b.name);
        break;
      case 'size':
        cmp = a.size - b.size;
        break;
      case 'compressedSize':
        cmp = a.compressedSize - b.compressedSize;
        break;
      case 'modified':
        cmp = a.modified.localeCompare(b.modified);
        break;
      case 'ratio':
        cmp = a.ratio - b.ratio;
        break;
    }
    return sortDirection === 'asc' ? cmp : -cmp;
  });

  return filtered;
}

export const useArchive = create<ArchiveState>((set, get) => ({
  // Initial state
  archiveURL: null,
  archiveInfo: null,
  items: [],
  displayedItems: [],
  selectedItems: new Set(),
  currentPath: '',
  pathHistory: [],
  pathForwardStack: [],
  isLoading: false,
  error: null,
  statusMessage: 'Ready',
  searchQuery: '',
  searchFocusNonce: 0,
  password: null,
  isFlatView: false,
  showHiddenFiles: true,
  theme: 'dark',
  sortField: 'name',
  sortDirection: 'asc',

  // Dialog visibility
  showCreateDialog: false,
  showExtractDialog: false,
  showTestDialog: false,
  showHashDialog: false,
  showDiffDialog: false,
  showBatchDialog: false,
  showPresetsDialog: false,
  showWatchDialog: false,
  showHealthDialog: false,
  showPreferences: false,
  showAbout: false,
  showHelpGuide: false,
  showBenchmark: false,
  showHistoryDialog: false,
  showArchiveInfoDialog: false,
  showCommentDialog: false,
  showSplitDialog: false,
  showSfxDialog: false,
  showRecompressionDialog: false,
  recompressionSourcePath: null,
  showRepairDialog: false,
  repairSourcePath: null,
  splitSourcePath: null,
  sfxSourcePath: null,
  showUpdateDialog: false,
  showPasswordPrompt: false,
  passwordPromptPath: null,
  passwordPromptMessage: '',
  showKeyboardShortcuts: false,
  createDialogDraft: null,
  confirmRequest: null,

  // Actions
  openArchive: async (path: string, password?: string) => {
    set({ isLoading: true, error: null, statusMessage: 'Opening archive...' });
    try {
      const result = await window.api.openArchive(path, password);
      set({
        archiveURL: path,
        archiveInfo: result.info,
        items: result.items,
        displayedItems: getDisplayedItems(
          result.items,
          '',
          '',
          false,
          get().showHiddenFiles,
          get().sortField,
          get().sortDirection
        ),
        currentPath: '',
        pathHistory: [],
        pathForwardStack: [],
        selectedItems: new Set(),
        isLoading: false,
        password: password || null,
        isFlatView: false,
        showPasswordPrompt: false,
        passwordPromptPath: null,
        passwordPromptMessage: '',
        statusMessage: `Opened: ${path.split('/').pop()}`,
      });
    } catch (err: unknown) {
      const message = toErrorMessage(err, 'Failed to open archive');
      const looksPasswordRelated = /password/i.test(message);
      set({
        isLoading: false,
        error: message,
        statusMessage: looksPasswordRelated ? 'Password required' : 'Error opening archive',
        showPasswordPrompt: looksPasswordRelated,
        passwordPromptPath: looksPasswordRelated ? path : null,
        passwordPromptMessage: looksPasswordRelated
          ? (password ? 'Incorrect password. Try again.' : 'This archive is password protected.')
          : '',
      });
    }
  },

  closeArchive: () => {
    set({
      archiveURL: null,
      archiveInfo: null,
      items: [],
      displayedItems: [],
      selectedItems: new Set(),
      currentPath: '',
      pathHistory: [],
      pathForwardStack: [],
      error: null,
      searchQuery: '',
      isFlatView: false,
      showPasswordPrompt: false,
      passwordPromptPath: null,
      passwordPromptMessage: '',
      statusMessage: 'Ready',
    });
  },

  navigateInto: (item: ArchiveItem) => {
    if (!item.isDirectory) return;
    const { currentPath, pathHistory, items, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    const newPath = item.path;
    const newDisplayed = getDisplayedItems(items, newPath, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection);
    set({
      currentPath: newPath,
      pathHistory: [...pathHistory, currentPath],
      pathForwardStack: [],
      displayedItems: newDisplayed,
      selectedItems: new Set(),
    });
  },

  goBack: () => {
    const { pathHistory, currentPath, items, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (pathHistory.length === 0) return;
    const prev = pathHistory[pathHistory.length - 1];
    set({
      currentPath: prev,
      pathHistory: pathHistory.slice(0, -1),
      pathForwardStack: [currentPath, ...get().pathForwardStack],
      displayedItems: getDisplayedItems(items, prev, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  goForward: () => {
    const { pathForwardStack, currentPath, pathHistory, items, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (pathForwardStack.length === 0) return;
    const next = pathForwardStack[0];
    set({
      currentPath: next,
      pathHistory: [...pathHistory, currentPath],
      pathForwardStack: pathForwardStack.slice(1),
      displayedItems: getDisplayedItems(items, next, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  goUp: () => {
    const { currentPath, pathHistory, items, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (currentPath === '') return;
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    const newPath = parts.join('/');
    set({
      currentPath: newPath,
      pathHistory: [...pathHistory, currentPath],
      pathForwardStack: [],
      displayedItems: getDisplayedItems(items, newPath, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  navigateToPath: (path: string) => {
    const { currentPath, pathHistory, items, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (path === currentPath) return;
    set({
      currentPath: path,
      pathHistory: [...pathHistory, currentPath],
      pathForwardStack: [],
      displayedItems: getDisplayedItems(items, path, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  // Both extract actions rethrow so callers (ExtractDialog) can show the real error.
  extractAll: async (destination: string) => {
    const { archiveURL, password } = get();
    if (!archiveURL) throw new Error('No archive is open.');
    set({ isLoading: true, statusMessage: 'Extracting all files...' });
    try {
      await window.api.extractAll(archiveURL, destination, password || undefined);
      set({ isLoading: false, statusMessage: 'Extraction complete' });
    } catch (err: unknown) {
      const message = toErrorMessage(err, 'Extraction failed');
      set({ isLoading: false, statusMessage: /cancelled/i.test(message) ? 'Extraction cancelled' : 'Extraction failed' });
      throw new Error(message);
    }
  },

  extractSelected: async (destination: string) => {
    const { archiveURL, selectedItems, password } = get();
    if (!archiveURL) throw new Error('No archive is open.');
    if (selectedItems.size === 0) throw new Error('No items are selected.');
    set({ isLoading: true, statusMessage: 'Extracting selected files...' });
    try {
      await window.api.extractSelected(archiveURL, Array.from(selectedItems), destination, password || undefined);
      set({ isLoading: false, statusMessage: 'Extraction complete' });
    } catch (err: unknown) {
      const message = toErrorMessage(err, 'Extraction failed');
      set({ isLoading: false, statusMessage: /cancelled/i.test(message) ? 'Extraction cancelled' : 'Extraction failed' });
      throw new Error(message);
    }
  },

  testArchive: async () => {
    const { archiveURL, password } = get();
    if (!archiveURL) return { success: false, output: 'No archive open' };
    set({ isLoading: true, statusMessage: 'Testing archive...' });
    try {
      const result = await window.api.testArchive(archiveURL, password || undefined);
      set({
        isLoading: false,
        statusMessage: result.success ? 'Archive test passed' : 'Archive test failed',
      });
      return { success: result.success, output: result.output };
    } catch (err: any) {
      set({ isLoading: false, statusMessage: 'Test failed' });
      return { success: false, output: err?.message || 'Test failed' };
    }
  },

  deleteSelected: async () => {
    const { archiveURL, selectedItems } = get();
    if (!archiveURL || selectedItems.size === 0) return;
    const count = selectedItems.size;
    const archiveName = archiveURL.split(/[\\/]/).pop() || archiveURL;
    const confirmed = await get().requestConfirm({
      title: 'Delete from archive',
      message: `Permanently delete ${count} item${count === 1 ? '' : 's'} from "${archiveName}"? The archive is rewritten and this cannot be undone.`,
      confirmLabel: `Delete ${count} item${count === 1 ? '' : 's'}`,
    });
    if (!confirmed) return;
    set({ isLoading: true, statusMessage: 'Deleting selected items...' });
    try {
      await window.api.deleteFromArchive(archiveURL, Array.from(selectedItems));
      // Refresh
      await get().refreshArchive();
      set({ isLoading: false, statusMessage: 'Deleted selected items', selectedItems: new Set() });
    } catch (err: any) {
      set({ isLoading: false, error: toErrorMessage(err, 'Delete failed'), statusMessage: 'Delete failed' });
    }
  },

  selectItem: (id: string, multi?: boolean) => {
    const { selectedItems } = get();
    const newSelected = new Set(multi ? selectedItems : []);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    set({ selectedItems: newSelected });
  },

  selectAll: () => {
    const { displayedItems } = get();
    set({ selectedItems: new Set(displayedItems.map((i) => i.id)) });
  },

  clearSelection: () => {
    set({ selectedItems: new Set() });
  },

  setSort: (field: SortField) => {
    const { sortField, sortDirection, items, currentPath, searchQuery, isFlatView, showHiddenFiles } = get();
    const newDirection = sortField === field && sortDirection === 'asc' ? 'desc' : 'asc';
    set({
      sortField: field,
      sortDirection: newDirection,
      displayedItems: getDisplayedItems(items, currentPath, searchQuery, isFlatView, showHiddenFiles, field, newDirection),
    });
  },

  setSearch: (query: string) => {
    const { items, currentPath, sortField, sortDirection, isFlatView, showHiddenFiles } = get();
    set({
      searchQuery: query,
      displayedItems: getDisplayedItems(items, currentPath, query, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  requestSearchFocus: () => {
    set((state) => ({ searchFocusNonce: state.searchFocusNonce + 1 }));
  },

  toggleFlatView: () => {
    const { items, currentPath, searchQuery, sortField, sortDirection, isFlatView, showHiddenFiles } = get();
    const nextFlatView = !isFlatView;
    set({
      isFlatView: nextFlatView,
      displayedItems: getDisplayedItems(
        items,
        currentPath,
        searchQuery,
        nextFlatView,
        showHiddenFiles,
        sortField,
        sortDirection
      ),
      selectedItems: new Set(),
    });
  },

  openSplitDialog: (sourcePath?: string) => {
    set({
      showSplitDialog: true,
      splitSourcePath: sourcePath ?? get().archiveURL,
    });
  },

  openSfxDialog: (sourcePath?: string) => {
    set({
      showSfxDialog: true,
      sfxSourcePath: sourcePath ?? get().archiveURL,
    });
  },

  openRecompressionDialog: (sourcePath?: string) => {
    set({
      showRecompressionDialog: true,
      recompressionSourcePath: sourcePath ?? get().archiveURL,
    });
  },

  openRepairDialog: (sourcePath?: string) => {
    set({
      showRepairDialog: true,
      repairSourcePath: sourcePath ?? get().archiveURL,
    });
  },

  setPassword: (password: string | null) => {
    set({ password });
  },

  openCreateDialogWithDraft: (draft?: CreateDialogDraft) => {
    set({
      showCreateDialog: true,
      createDialogDraft: draft ?? null,
    });
  },

  consumeCreateDialogDraft: () => {
    const draft = get().createDialogDraft;
    set({ createDialogDraft: null });
    return draft;
  },

  dismissPasswordPrompt: () => {
    set({
      showPasswordPrompt: false,
      passwordPromptPath: null,
      passwordPromptMessage: '',
    });
  },

  loadPreferencesSnapshot: (prefs: { showHiddenFiles?: boolean; theme?: 'dark' | 'light' }) => {
    const nextShowHiddenFiles = prefs.showHiddenFiles ?? true;
    const nextTheme: 'dark' | 'light' = prefs.theme === 'light' ? 'light' : 'dark';
    const { items, currentPath, searchQuery, isFlatView, sortField, sortDirection } = get();
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', nextTheme);
    }
    try {
      localStorage.setItem('ziporzoom-theme', nextTheme);
    } catch {
      // localStorage unavailable — ignore
    }
    set({
      showHiddenFiles: nextShowHiddenFiles,
      theme: nextTheme,
      displayedItems: getDisplayedItems(
        items,
        currentPath,
        searchQuery,
        isFlatView,
        nextShowHiddenFiles,
        sortField,
        sortDirection
      ),
    });
  },

  setTheme: async (theme: 'dark' | 'light') => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
    try {
      localStorage.setItem('ziporzoom-theme', theme);
    } catch {
      // localStorage unavailable — ignore
    }
    set({ theme });
    try {
      const current = await window.api.getPreferences();
      await window.api.savePreferences({ ...current, theme });
    } catch {
      // Persistence failure is non-fatal; attribute is already applied.
    }
  },

  setDialog: (name: string, open: boolean) => {
    const key = `show${name.charAt(0).toUpperCase()}${name.slice(1)}` as keyof ArchiveState;
    set({ [key]: open } as any);
  },

  setStatusMessage: (msg: string) => {
    set({ statusMessage: msg });
  },

  refreshArchive: async () => {
    const { archiveURL, password, currentPath, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (!archiveURL) return;
    try {
      const result = await window.api.openArchive(archiveURL, password || undefined);
      set({
        items: result.items,
        archiveInfo: result.info,
        displayedItems: getDisplayedItems(
          result.items,
          currentPath,
          searchQuery,
          isFlatView,
          showHiddenFiles,
          sortField,
          sortDirection
        ),
      });
    } catch (err: any) {
      set({ error: toErrorMessage(err, 'Refresh failed') });
    }
  },

  setError: (error: string | null) => {
    set({ error });
  },

  requestConfirm: (request) => {
    // Only one confirmation at a time; a new one cancels the previous.
    get().confirmRequest?.resolve(false);
    return new Promise<boolean>((resolve) => {
      set({ confirmRequest: { ...request, resolve } });
    });
  },

  resolveConfirm: (confirmed: boolean) => {
    const request = get().confirmRequest;
    set({ confirmRequest: null });
    request?.resolve(confirmed);
  },
}));
