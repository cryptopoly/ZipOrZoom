import * as fs from 'fs';
import * as path from 'path';
import { ArchiveService } from './archiveService';
import type { WatchRule, WatchActivity, CreateArchiveOptions } from './types';
import { FORMAT_EXTENSIONS } from './types';

// chokidar is a CommonJS module
// eslint-disable-next-line @typescript-eslint/no-var-requires
let chokidar: typeof import('chokidar') | undefined;
try {
  chokidar = require('chokidar');
} catch {
  // chokidar not available
}

// electron-store for persistence
// eslint-disable-next-line @typescript-eslint/no-var-requires
let Store: any;
try {
  Store = require('electron-store');
} catch {
  // electron-store not available
}

const STORE_KEY = 'watchFolderRules';
const DEBOUNCE_MS = 5000;
const MAX_ACTIVITY = 50;
const MAX_OWN_OUTPUTS = 200;

interface WatcherEntry {
  watcher: import('chokidar').FSWatcher;
  debounceTimer: ReturnType<typeof setTimeout> | null;
}

type RulesStoreInstance = {
  get(key: string, defaultValue?: WatchRule[]): WatchRule[];
  set(key: string, value: WatchRule[]): void;
};

let storeInstance: RulesStoreInstance | null = null;

function getStore(): RulesStoreInstance {
  if (storeInstance) return storeInstance;

  // Outside Electron (e.g. tests) electron-store would write to a stray
  // per-user config dir, so keep rules in memory there.
  if (Store && process.versions.electron) {
    const s = new Store({
      name: 'watch-folders',
      defaults: { [STORE_KEY]: [] },
    });
    storeInstance = s as unknown as RulesStoreInstance;
  } else {
    let rules: WatchRule[] = [];
    storeInstance = {
      get(_key: string, defaultValue?: WatchRule[]) {
        return rules.length ? rules : (defaultValue ?? []);
      },
      set(_key: string, value: WatchRule[]) {
        rules = value;
      },
    };
  }

  return storeInstance;
}

function resolveReal(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

/**
 * Throws when the rule's archives would land inside the folder it watches,
 * which would make every archive trigger another run forever.
 */
export function assertValidWatchRule(rule: WatchRule): void {
  const folder = resolveReal(rule.folderPath);
  const destination = resolveReal(rule.destinationPath ?? path.dirname(rule.folderPath));
  const relative = path.relative(folder, destination);
  const inside = relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  if (inside) {
    throw new Error('The destination folder cannot be inside the watched folder.');
  }
}

/**
 * Watch folder service using chokidar.
 * Watches directories for changes and auto-archives them.
 * Equivalent of Swift WatchFolderService.
 */
class WatchFolderServiceImpl {
  private watchers = new Map<string, WatcherEntry>();
  private _recentActivity: WatchActivity[] = [];
  private onActivityChange?: (activities: WatchActivity[]) => void;
  private runningRules = new Set<string>();
  private rerunRequested = new Set<string>();
  private ownOutputs = new Set<string>();

  constructor() {
    // Start watching any enabled rules that are persisted
    const rules = this.getRules();
    for (const rule of rules) {
      if (rule.isEnabled) {
        this.startWatcher(rule);
      }
    }
  }

  /**
   * Register a callback for activity changes (used by IPC to push updates).
   */
  setActivityChangeHandler(handler: (activities: WatchActivity[]) => void): void {
    this.onActivityChange = handler;
  }

  get recentActivity(): WatchActivity[] {
    return this._recentActivity;
  }

  // ──────────────────────────────────────────────────────────
  //  CRUD
  // ──────────────────────────────────────────────────────────

  getRules(): WatchRule[] {
    return getStore().get(STORE_KEY, []);
  }

  addRule(rule: WatchRule): void {
    assertValidWatchRule(rule);
    const rules = this.getRules();
    rules.push(rule);
    getStore().set(STORE_KEY, rules);
    if (rule.isEnabled) {
      this.startWatcher(rule);
    }
  }

  deleteRule(ruleId: string): void {
    this.stopWatcher(ruleId);
    const rules = this.getRules().filter((r) => r.id !== ruleId);
    getStore().set(STORE_KEY, rules);
  }

  toggleRule(ruleId: string): void {
    const rules = this.getRules();
    const idx = rules.findIndex((r) => r.id === ruleId);
    if (idx === -1) return;

    rules[idx].isEnabled = !rules[idx].isEnabled;
    getStore().set(STORE_KEY, rules);

    if (rules[idx].isEnabled) {
      this.startWatcher(rules[idx]);
    } else {
      this.stopWatcher(ruleId);
    }
  }

  updateRule(rule: WatchRule): void {
    const rules = this.getRules();
    const idx = rules.findIndex((r) => r.id === rule.id);
    if (idx === -1) return;
    assertValidWatchRule(rule);

    // Stop old watcher
    this.stopWatcher(rule.id);

    rules[idx] = rule;
    getStore().set(STORE_KEY, rules);

    if (rule.isEnabled) {
      this.startWatcher(rule);
    }
  }

  // ──────────────────────────────────────────────────────────
  //  Start / Stop watching
  // ──────────────────────────────────────────────────────────

  startWatching(rule: WatchRule): void {
    this.startWatcher(rule);
  }

  stopWatching(ruleId: string): void {
    this.stopWatcher(ruleId);
  }

  stopAll(): void {
    for (const id of this.watchers.keys()) {
      this.stopWatcher(id);
    }
  }

  // ──────────────────────────────────────────────────────────
  //  Internal watcher management
  // ──────────────────────────────────────────────────────────

  private startWatcher(rule: WatchRule): void {
    if (!chokidar) {
      console.warn('chokidar not available; watch folder service disabled');
      return;
    }

    // Stop existing watcher for this rule if any
    this.stopWatcher(rule.id);

    try {
      assertValidWatchRule(rule);
    } catch (err) {
      console.warn(`Watch rule ${rule.id} not started: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }

    const watcher = chokidar.watch(rule.folderPath, {
      ignored: (filePath: string) => this.isIgnoredPath(filePath),
      ignoreInitial: true,
      depth: 99,
      persistent: true,
      awaitWriteFinish: {
        stabilityThreshold: 2000,
        pollInterval: 100,
      },
    });

    const entry: WatcherEntry = { watcher, debounceTimer: null };

    const handleEvent = () => {
      // Debounce: reset timer on each event
      if (entry.debounceTimer) {
        clearTimeout(entry.debounceTimer);
      }
      entry.debounceTimer = setTimeout(() => {
        this.triggerArchive(rule.id);
      }, DEBOUNCE_MS);
    };

    watcher.on('add', handleEvent);
    watcher.on('change', handleEvent);
    watcher.on('unlink', handleEvent);
    watcher.on('addDir', handleEvent);
    watcher.on('unlinkDir', handleEvent);

    this.watchers.set(rule.id, entry);
  }

  private stopWatcher(ruleId: string): void {
    const entry = this.watchers.get(ruleId);
    if (!entry) return;

    if (entry.debounceTimer) {
      clearTimeout(entry.debounceTimer);
    }
    entry.watcher.close().catch(() => { /* ignore */ });
    this.watchers.delete(ruleId);
  }

  // ──────────────────────────────────────────────────────────
  //  Archive trigger
  // ──────────────────────────────────────────────────────────

  private isIgnoredPath(filePath: string): boolean {
    return this.ownOutputs.has(path.resolve(filePath));
  }

  private rememberOwnOutput(outputPath: string): void {
    this.ownOutputs.add(path.resolve(outputPath));
    if (this.ownOutputs.size > MAX_OWN_OUTPUTS) {
      const oldest = this.ownOutputs.values().next().value;
      if (oldest !== undefined) this.ownOutputs.delete(oldest);
    }
  }

  /** Runs never overlap per rule; triggers during a run queue one follow-up run. */
  private async triggerArchive(ruleId: string): Promise<void> {
    if (this.runningRules.has(ruleId)) {
      this.rerunRequested.add(ruleId);
      return;
    }
    this.runningRules.add(ruleId);
    try {
      await this.runArchive(ruleId);
    } finally {
      this.runningRules.delete(ruleId);
      if (this.rerunRequested.delete(ruleId)) {
        void this.triggerArchive(ruleId);
      }
    }
  }

  private async runArchive(ruleId: string): Promise<void> {
    const rules = this.getRules();
    const rule = rules.find((r) => r.id === ruleId && r.isEnabled);
    if (!rule) return;

    const folderName = path.basename(rule.folderPath);
    const activityId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const activity: WatchActivity = {
      id: activityId,
      ruleId,
      folderName,
      timestamp: new Date().toISOString(),
      status: 'running',
    };

    this._recentActivity.unshift(activity);
    if (this._recentActivity.length > MAX_ACTIVITY) {
      this._recentActivity = this._recentActivity.slice(0, MAX_ACTIVITY);
    }
    this.notifyActivityChange();

    try {
      assertValidWatchRule(rule);
      const dest = rule.destinationPath ?? path.dirname(rule.folderPath);
      const timestamp = formatCompactTimestamp(new Date());
      const ext = FORMAT_EXTENSIONS[rule.outputFormat]?.[0] ?? rule.outputFormat;
      const archiveName = `${folderName}_${timestamp}.${ext}`;
      const outputPath = path.join(dest, archiveName);

      const options: CreateArchiveOptions = {
        format: rule.outputFormat,
        compressionLevel: rule.compressionLevel,
      };

      this.rememberOwnOutput(outputPath);
      await ArchiveService.create(outputPath, [rule.folderPath], options);
      this.updateActivity(activityId, 'success', outputPath);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.updateActivity(activityId, 'failure', undefined, message);
    }
  }

  private updateActivity(
    activityId: string,
    status: 'success' | 'failure',
    outputPath?: string,
    errorMessage?: string
  ): void {
    const idx = this._recentActivity.findIndex((a) => a.id === activityId);
    if (idx !== -1) {
      this._recentActivity[idx].status = status;
      this._recentActivity[idx].outputPath = outputPath;
      this._recentActivity[idx].errorMessage = errorMessage;
    }
    this.notifyActivityChange();
  }

  private notifyActivityChange(): void {
    this.onActivityChange?.(this._recentActivity);
  }
}

function formatCompactTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

// Singleton instance
export const WatchFolderService = new WatchFolderServiceImpl();
