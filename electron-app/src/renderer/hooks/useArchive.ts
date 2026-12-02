import { create } from 'zustand';
import type { ArchiveItem, ArchiveInfo, SortField, SortDirection } from '../types';
import { buildListingIndex, displayedItems, rangeIds, type ListingIndex } from '../utils/listing';
import { applyTheme, normalizeTheme, savedTheme, type ThemePreference } from '../utils/theme';
import { CodedError, ErrorCode, errorCode, skippedFiles, toErrorMessage } from '../utils/appError';

export { toErrorMessage };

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
  /** Red confirm button (default). False for a neutral choice. */
  destructive?: boolean;
  resolve: (confirmed: boolean) => void;
}

export interface ChoiceOption {
  value: string;
  label: string;
  primary?: boolean;
}

export interface ChoiceRequest {
  title: string;
  message: string;
  choices: ChoiceOption[];
  resolve: (value: string | null) => void;
}

export interface PasswordPromptState {
  path: string;
  /** Inline error, e.g. after a wrong password. */
  error: string | null;
  /** A submitted password is being tried. */
  busy: boolean;
  resolve: (password: string | null) => void;
}

export interface ExtractResult {
  /** Existing files left alone because overwrite is off. */
  skipped: string[];
}

export const PASSWORD_CANCELLED = 'passwordCancelled';

interface ArchiveState {
  // Archive data
  archiveURL: string | null;
  archiveInfo: ArchiveInfo | null;
  items: ArchiveItem[];
  /** Children per folder, built once per load. */
  listingIndex: ListingIndex<ArchiveItem>;
  displayedItems: ArchiveItem[];
  selectedItems: Set<string>;
  /** Row that keyboard focus and Shift ranges start from. */
  focusedId: string | null;
  selectionAnchor: string | null;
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
  theme: ThemePreference;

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
  passwordPrompt: PasswordPromptState | null;
  showKeyboardShortcuts: boolean;
  createDialogDraft: CreateDialogDraft | null;
  confirmRequest: ConfirmRequest | null;
  choiceRequest: ChoiceRequest | null;

  // Actions
  openArchive: (path: string, password?: string) => Promise<void>;
  closeArchive: () => void;
  navigateInto: (item: ArchiveItem) => void;
  goBack: () => void;
  goForward: () => void;
  goUp: () => void;
  navigateToPath: (path: string) => void;
  extractAll: (destination: string) => Promise<ExtractResult>;
  extractSelected: (destination: string) => Promise<ExtractResult>;
  testArchive: () => Promise<{ success: boolean; output: string }>;
  deleteSelected: () => Promise<void>;
  selectItem: (id: string, multi?: boolean) => void;
  /** Select from the anchor to `id` (Shift-click, Shift-arrows). `additive` keeps the rest. */
  selectRange: (id: string, additive?: boolean) => void;
  setFocusedId: (id: string | null) => void;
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
  /** Ask for a password; resolves null when cancelled. Reuses an open prompt. */
  requestPassword: (path: string, error?: string | null) => Promise<string | null>;
  submitPassword: (password: string) => void;
  cancelPasswordPrompt: () => void;
  closePasswordPrompt: () => void;
  /** Run an archive call, prompting for a password while main says one is needed or wrong. */
  withPassword: <T>(path: string, password: string | undefined, run: (password?: string) => Promise<T>) => Promise<{ result: T; password?: string }>;
  loadPreferencesSnapshot: (prefs: { showHiddenFiles?: boolean; theme?: string }) => void;
  setTheme: (theme: ThemePreference) => Promise<void>;
  setDialog: (name: string, open: boolean) => void;
  setStatusMessage: (msg: string) => void;
  refreshArchive: () => Promise<void>;
  setError: (error: string | null) => void;
  requestConfirm: (request: Omit<ConfirmRequest, 'resolve'>) => Promise<boolean>;
  resolveConfirm: (confirmed: boolean) => void;
  /** Ask the user to pick one of several actions; resolves null on cancel. */
  requestChoice: (request: Omit<ChoiceRequest, 'resolve'>) => Promise<string | null>;
  resolveChoice: (value: string | null) => void;
}

async function runExtraction(
  get: () => ArchiveState,
  set: (partial: Partial<ArchiveState>) => void,
  startMessage: string,
  run: (password?: string) => Promise<void>
): Promise<ExtractResult> {
  const { archiveURL, password } = get();
  set({ isLoading: true, statusMessage: startMessage });
  try {
    const { password: usedPassword } = await get().withPassword(archiveURL ?? '', password || undefined, run);
    if (usedPassword) set({ password: usedPassword });
    set({ isLoading: false, statusMessage: 'Extraction complete' });
    return { skipped: [] };
  } catch (err: unknown) {
    const skipped = skippedFiles(err);
    if (skipped) {
      set({ isLoading: false, statusMessage: `Extraction complete, ${skipped.length} existing file(s) kept` });
      return { skipped };
    }
    const message = toErrorMessage(err, 'Extraction failed');
    set({ isLoading: false, statusMessage: /cancelled/i.test(message) ? 'Extraction cancelled' : 'Extraction failed' });
    throw new Error(message);
  }
}

function getDisplayedItems(
  index: ListingIndex<ArchiveItem>,
  currentPath: string,
  searchQuery: string,
  isFlatView: boolean,
  showHiddenFiles: boolean,
  sortField: SortField,
  sortDirection: SortDirection
): ArchiveItem[] {
  return displayedItems(index, currentPath, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection);
}

const EMPTY_INDEX: ListingIndex<ArchiveItem> = buildListingIndex<ArchiveItem>([]);

export const useArchive = create<ArchiveState>((set, get) => ({
  // Initial state
  archiveURL: null,
  archiveInfo: null,
  items: [],
  listingIndex: EMPTY_INDEX,
  displayedItems: [],
  selectedItems: new Set(),
  focusedId: null,
  selectionAnchor: null,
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
  theme: savedTheme(),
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
  passwordPrompt: null,
  showKeyboardShortcuts: false,
  createDialogDraft: null,
  confirmRequest: null,
  choiceRequest: null,

  // Actions
  openArchive: async (path: string, password?: string) => {
    const splitMatch = /^(.*)\.part\d{3}$/.exec(path);
    if (splitMatch) {
      const joinedName = splitMatch[1].split(/[\\/]/).pop() || splitMatch[1];
      const confirmed = await get().requestConfirm({
        title: 'Join split archive',
        message: `This is one part of a split archive. Join all parts into "${joinedName}" next to them and open it?`,
        confirmLabel: 'Join and open',
        destructive: false,
      });
      if (!confirmed) return;
      try {
        path = await window.api.joinSplitArchive(path);
      } catch (err) {
        set({ error: toErrorMessage(err, 'Could not join split archive'), statusMessage: 'Could not join split archive' });
        return;
      }
    }
    set({ isLoading: true, error: null, statusMessage: 'Opening archive...' });
    try {
      const { result, password: usedPassword } = await get().withPassword(path, password, (pw) =>
        window.api.openArchive(path, pw)
      );
      const listingIndex = buildListingIndex(result.items);
      set({
        archiveURL: path,
        archiveInfo: result.info,
        items: result.items,
        listingIndex,
        focusedId: null,
        selectionAnchor: null,
        searchQuery: '',
        displayedItems: getDisplayedItems(
          listingIndex,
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
        password: usedPassword || null,
        isFlatView: false,
        statusMessage: `Opened: ${path.split('/').pop()}`,
      });
    } catch (err: unknown) {
      if (errorCode(err) === PASSWORD_CANCELLED) {
        set({ isLoading: false, statusMessage: 'Password required' });
        return;
      }
      set({
        isLoading: false,
        error: toErrorMessage(err, 'Failed to open archive'),
        statusMessage: 'Error opening archive',
      });
    }
  },

  closeArchive: () => {
    set({
      archiveURL: null,
      archiveInfo: null,
      items: [],
      listingIndex: EMPTY_INDEX,
      displayedItems: [],
      selectedItems: new Set(),
      focusedId: null,
      selectionAnchor: null,
      currentPath: '',
      pathHistory: [],
      pathForwardStack: [],
      error: null,
      searchQuery: '',
      isFlatView: false,
      statusMessage: 'Ready',
    });
  },

  navigateInto: (item: ArchiveItem) => {
    if (!item.isDirectory) return;
    const { currentPath, pathHistory, listingIndex, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    const newPath = item.path;
    const newDisplayed = getDisplayedItems(listingIndex, newPath, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection);
    set({
      currentPath: newPath,
      pathHistory: [...pathHistory, currentPath],
      pathForwardStack: [],
      displayedItems: newDisplayed,
      selectedItems: new Set(),
      focusedId: null,
      selectionAnchor: null,
    });
  },

  goBack: () => {
    const { pathHistory, currentPath, listingIndex, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (pathHistory.length === 0) return;
    const prev = pathHistory[pathHistory.length - 1];
    set({
      currentPath: prev,
      pathHistory: pathHistory.slice(0, -1),
      pathForwardStack: [currentPath, ...get().pathForwardStack],
      displayedItems: getDisplayedItems(listingIndex, prev, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  goForward: () => {
    const { pathForwardStack, currentPath, pathHistory, listingIndex, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (pathForwardStack.length === 0) return;
    const next = pathForwardStack[0];
    set({
      currentPath: next,
      pathHistory: [...pathHistory, currentPath],
      pathForwardStack: pathForwardStack.slice(1),
      displayedItems: getDisplayedItems(listingIndex, next, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  goUp: () => {
    const { currentPath, pathHistory, listingIndex, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (currentPath === '') return;
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    const newPath = parts.join('/');
    set({
      currentPath: newPath,
      pathHistory: [...pathHistory, currentPath],
      pathForwardStack: [],
      displayedItems: getDisplayedItems(listingIndex, newPath, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  navigateToPath: (path: string) => {
    const { currentPath, pathHistory, listingIndex, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection } = get();
    if (path === currentPath) return;
    set({
      currentPath: path,
      pathHistory: [...pathHistory, currentPath],
      pathForwardStack: [],
      displayedItems: getDisplayedItems(listingIndex, path, searchQuery, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  // Both extract actions rethrow so callers (ExtractDialog) can show the real error.
  // Files skipped because overwrite is off are a warning, returned in the result.
  extractAll: async (destination: string) => {
    const { archiveURL } = get();
    if (!archiveURL) throw new Error('No archive is open.');
    return runExtraction(get, set, 'Extracting all files...', (pw) =>
      window.api.extractAll(archiveURL, destination, pw)
    );
  },

  extractSelected: async (destination: string) => {
    const { archiveURL, selectedItems } = get();
    if (!archiveURL) throw new Error('No archive is open.');
    if (selectedItems.size === 0) throw new Error('No items are selected.');
    const items = Array.from(selectedItems);
    return runExtraction(get, set, 'Extracting selected files...', (pw) =>
      window.api.extractSelected(archiveURL, items, destination, pw)
    );
  },

  testArchive: async () => {
    const { archiveURL, password } = get();
    if (!archiveURL) return { success: false, output: 'No archive open' };
    set({ isLoading: true, statusMessage: 'Testing archive...' });
    try {
      const { result, password: usedPassword } = await get().withPassword(archiveURL, password || undefined, (pw) =>
        window.api.testArchive(archiveURL, pw)
      );
      if (usedPassword) set({ password: usedPassword });
      set({
        isLoading: false,
        statusMessage: result.success ? 'Archive test passed' : 'Archive test failed',
      });
      return { success: result.success, output: result.output };
    } catch (err: unknown) {
      set({ isLoading: false, statusMessage: 'Test failed' });
      return { success: false, output: toErrorMessage(err, 'Test failed') };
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
    if (multi && newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    set({ selectedItems: newSelected, focusedId: id, selectionAnchor: id });
  },

  selectRange: (id: string, additive?: boolean) => {
    const { displayedItems: shown, selectionAnchor, selectedItems } = get();
    const anchorId = selectionAnchor ?? id;
    let from = -1;
    let to = -1;
    for (let i = 0; i < shown.length && (from < 0 || to < 0); i += 1) {
      if (shown[i].id === anchorId) from = i;
      if (shown[i].id === id) to = i;
    }
    if (to < 0) return;
    if (from < 0) from = to;
    const next = new Set(additive ? selectedItems : []);
    for (const rangeId of rangeIds(shown, from, to)) next.add(rangeId);
    set({ selectedItems: next, focusedId: id, selectionAnchor: shown[from].id });
  },

  setFocusedId: (id: string | null) => {
    set({ focusedId: id });
  },

  selectAll: () => {
    const { displayedItems: shown } = get();
    set({ selectedItems: new Set(shown.map((i) => i.id)) });
  },

  clearSelection: () => {
    set({ selectedItems: new Set() });
  },

  setSort: (field: SortField) => {
    const { sortField, sortDirection, listingIndex, currentPath, searchQuery, isFlatView, showHiddenFiles } = get();
    const newDirection = sortField === field && sortDirection === 'asc' ? 'desc' : 'asc';
    set({
      sortField: field,
      sortDirection: newDirection,
      displayedItems: getDisplayedItems(listingIndex, currentPath, searchQuery, isFlatView, showHiddenFiles, field, newDirection),
    });
  },

  setSearch: (query: string) => {
    const { listingIndex, currentPath, sortField, sortDirection, isFlatView, showHiddenFiles } = get();
    set({
      searchQuery: query,
      displayedItems: getDisplayedItems(listingIndex, currentPath, query, isFlatView, showHiddenFiles, sortField, sortDirection),
      selectedItems: new Set(),
    });
  },

  requestSearchFocus: () => {
    set((state) => ({ searchFocusNonce: state.searchFocusNonce + 1 }));
  },

  toggleFlatView: () => {
    const { listingIndex, currentPath, searchQuery, sortField, sortDirection, isFlatView, showHiddenFiles } = get();
    const nextFlatView = !isFlatView;
    set({
      isFlatView: nextFlatView,
      displayedItems: getDisplayedItems(
        listingIndex,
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

  requestPassword: (path: string, error?: string | null) => {
    return new Promise<string | null>((resolve) => {
      const previous = get().passwordPrompt;
      if (previous && previous.path !== path) previous.resolve(null);
      set({ passwordPrompt: { path, error: error ?? null, busy: false, resolve } });
    });
  },

  submitPassword: (password: string) => {
    const prompt = get().passwordPrompt;
    if (!prompt || prompt.busy) return;
    set({ passwordPrompt: { ...prompt, busy: true, error: null } });
    prompt.resolve(password);
  },

  cancelPasswordPrompt: () => {
    const prompt = get().passwordPrompt;
    set({ passwordPrompt: null });
    prompt?.resolve(null);
  },

  closePasswordPrompt: () => {
    if (get().passwordPrompt) set({ passwordPrompt: null });
  },

  withPassword: async (path, password, run) => {
    let current = password;
    try {
      for (;;) {
        try {
          const result = await run(current);
          return { result, password: current };
        } catch (err: unknown) {
          const code = errorCode(err);
          if (code !== ErrorCode.PasswordRequired && code !== ErrorCode.IncorrectPassword) throw err;
          const wrong = code === ErrorCode.IncorrectPassword || Boolean(current);
          const next = await get().requestPassword(path, wrong ? 'Incorrect password. Try again.' : null);
          if (next === null) throw new CodedError(PASSWORD_CANCELLED, 'A password is needed to continue.');
          current = next;
        }
      }
    } finally {
      get().closePasswordPrompt();
    }
  },

  loadPreferencesSnapshot: (prefs: { showHiddenFiles?: boolean; theme?: string }) => {
    const nextShowHiddenFiles = prefs.showHiddenFiles ?? true;
    const nextTheme = normalizeTheme(prefs.theme);
    const { listingIndex, currentPath, searchQuery, isFlatView, sortField, sortDirection } = get();
    applyTheme(nextTheme);
    set({
      showHiddenFiles: nextShowHiddenFiles,
      theme: nextTheme,
      displayedItems: getDisplayedItems(
        listingIndex,
        currentPath,
        searchQuery,
        isFlatView,
        nextShowHiddenFiles,
        sortField,
        sortDirection
      ),
    });
  },

  setTheme: async (theme: ThemePreference) => {
    applyTheme(theme);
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
      const listingIndex = buildListingIndex(result.items);
      set({
        items: result.items,
        listingIndex,
        archiveInfo: result.info,
        displayedItems: getDisplayedItems(
          listingIndex,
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

  requestChoice: (request) => {
    get().choiceRequest?.resolve(null);
    return new Promise<string | null>((resolve) => {
      set({ choiceRequest: { ...request, resolve } });
    });
  },

  resolveChoice: (value: string | null) => {
    const request = get().choiceRequest;
    set({ choiceRequest: null });
    request?.resolve(value);
  },
}));
