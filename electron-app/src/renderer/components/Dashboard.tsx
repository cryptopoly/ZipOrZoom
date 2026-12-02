import React, { useEffect, useMemo, useState } from 'react';
import { useArchive } from '../hooks/useArchive';
import { skippedFiles, toErrorMessage } from '../utils/appError';
import { isArchivePath, planDrop } from '../utils/archivePaths';
import { DropOverlay } from './DropOverlay';
import { usePlatform } from '../hooks/usePlatform';
import { formatShortcut } from '../utils/format';
import { ACCELERATORS } from '../utils/shortcuts';
import type { Preferences, WatchActivity, WatchRule } from '../types';
import appIcon from '../assets/ziporzoom-mark.svg';
import { ThemeToggle } from './ThemeToggle';

const defaultPrefs: Preferences = {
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

export const Dashboard: React.FC = () => {
  const openArchive = useArchive((s) => s.openArchive);
  const setDialog = useArchive((s) => s.setDialog);

  const [recentArchives, setRecentArchives] = useState<string[]>([]);
  const [watchRules, setWatchRules] = useState<WatchRule[]>([]);
  const [watchActivity, setWatchActivity] = useState<WatchActivity[]>([]);
  const [prefs, setPrefs] = useState<Preferences>(defaultPrefs);
  const [platform, setPlatform] = useState('cross-platform');
  const [isProcessing, setIsProcessing] = useState(false);
  const [quickActionStatus, setQuickActionStatus] = useState<string | null>(null);
  const [processingLabel, setProcessingLabel] = useState('Working');

  useEffect(() => {
    Promise.all([
      window.api.getHistory().catch(() => []),
      window.api.getWatchRules().catch(() => []),
      window.api.getWatchActivity().catch(() => []),
      window.api.getPreferences().catch(() => defaultPrefs),
      window.api.getPlatform().catch(() => 'unknown'),
    ]).then(([history, rules, activity, savedPrefs, platformName]) => {
      setRecentArchives(history);
      setWatchRules(rules);
      setWatchActivity(activity);
      setPrefs({ ...defaultPrefs, ...savedPrefs });
      setPlatform(platformLabel(platformName));
    });
  }, []);

  const activeWatchRules = useMemo(
    () => watchRules.filter((rule) => rule.enabled),
    [watchRules]
  );

  const handleOpen = async () => {
    const archivePath = await window.api.selectArchive();
    if (archivePath) {
      await openArchive(archivePath);
    }
  };

  const handleQuickCompress = async (filePaths: string[]) => {
    if (filePaths.length === 0) return;

    const destination = dirname(filePaths[0]);
    const baseName = filePaths.length === 1
      ? stripExtension(basename(filePaths[0]))
      : 'Archive';
    const extension = archiveExtensionForFormat(prefs.defaultFormat);

    setIsProcessing(true);
    setQuickActionStatus(null);
    setProcessingLabel('Compressing');

    try {
      const outputPath = await buildQuickArchivePath(destination, baseName, extension, filePaths);
      await window.api.createArchive({
        name: basename(outputPath),
        destination,
        format: prefs.defaultFormat,
        compressionLevel: prefs.compressionLevel,
        files: filePaths,
      });

      setQuickActionStatus(`Created ${basename(outputPath)}`);
      await openArchive(outputPath);
    } catch (error) {
      setQuickActionStatus(`Error: ${toErrorMessage(error, 'Could not create the archive')}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleQuickExtract = async (archivePaths: string[]) => {
    if (archivePaths.length === 0) return;

    setIsProcessing(true);
    setQuickActionStatus(null);
    setProcessingLabel('Extracting');

    try {
      const { withPassword } = useArchive.getState();
      let kept = 0;
      for (const archivePath of archivePaths) {
        try {
          await withPassword(archivePath, undefined, (pw) => window.api.extractAll(archivePath, dirname(archivePath), pw));
        } catch (error) {
          const skipped = skippedFiles(error);
          if (!skipped) throw error;
          kept += skipped.length;
        }
      }

      const done = archivePaths.length === 1
        ? `Extracted ${basename(archivePaths[0])}`
        : `Extracted ${archivePaths.length} archives`;
      setQuickActionStatus(kept > 0 ? `${done}; kept ${kept} existing file${kept === 1 ? '' : 's'}` : done);
    } catch (error) {
      setQuickActionStatus(`Error: ${toErrorMessage(error, 'Could not extract the archive')}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const onDropPaths = async (filePaths: string[]) => {
    if (isProcessing) return;
    const plan = planDrop(filePaths);
    if (plan === 'extract') {
      await handleQuickExtract(filePaths);
      return;
    }
    if (plan === 'compress') {
      await handleQuickCompress(filePaths);
      return;
    }

    // Archives and plain files together: ask instead of compressing everything.
    const archives = filePaths.filter(isArchivePath);
    const choice = await useArchive.getState().requestChoice({
      title: 'Archives and files dropped',
      message: `You dropped ${archives.length} archive${archives.length === 1 ? '' : 's'} and ${filePaths.length - archives.length} other item${filePaths.length - archives.length === 1 ? '' : 's'}. What should happen?`,
      choices: [
        { value: 'extract', label: `Extract ${archives.length} archive${archives.length === 1 ? '' : 's'}` },
        { value: 'compress', label: `Compress all ${filePaths.length}`, primary: true },
      ],
    });
    if (choice === 'extract') await handleQuickExtract(archives);
    else if (choice === 'compress') await handleQuickCompress(filePaths);
  };

  return (
    <div className="dashboard-shell">
      <div className="dashboard-scroll">
        <section className="dashboard-header">
          <div className="dashboard-brand-mark">
            <img src={appIcon} alt="ZipOrZoom icon" className="dashboard-brand-image" />
          </div>
          <div>
            <h1>ZipOrZoom</h1>
            <p>Archive manager for {platform}</p>
          </div>
          <div className="dashboard-header-actions">
            <ThemeToggle />
          </div>
        </section>

        <section className="dashboard-actions">
          <ActionCard
            icon={'\uD83D\uDCC1'}
            title="Open Archive"
            shortcut={ACCELERATORS.openArchive}
            onClick={handleOpen}
          />
          <ActionCard
            icon="+"
            title="Create New"
            shortcut={ACCELERATORS.newArchive}
            onClick={() => setDialog('createDialog', true)}
          />
          <ActionCard
            icon="?"
            title="Help Guide"
            shortcut={ACCELERATORS.helpGuide}
            onClick={() => setDialog('helpGuide', true)}
          />
        </section>

        <DropOverlay
          label="Drop archives to extract or files to compress"
          onDropPaths={(paths) => void onDropPaths(paths)}
        />
        <section
          className={`dashboard-dropzone ${isProcessing ? 'is-busy' : ''}`}
          aria-live="polite"
        >
          {isProcessing ? (
            <div className="dashboard-drop-copy">{processingLabel}...</div>
          ) : (
            <>
              <div className="dashboard-drop-icon">{'\u21E9'}</div>
              <div className="dashboard-drop-copy">Drop files to compress or archives to extract</div>
            </>
          )}
        </section>

        {quickActionStatus && (
          <div className={`dashboard-inline-status ${quickActionStatus.startsWith('Error:') ? 'is-error' : ''}`}>
            {quickActionStatus}
          </div>
        )}

        {recentArchives.length > 0 && (
          <DashboardSection title="Recent Archives" icon={'\u23F2'}>
            <div className="dashboard-list">
              {recentArchives.slice(0, 8).map((archivePath) => (
                <button
                  key={archivePath}
                  className="dashboard-list-row"
                  onClick={() => {
                    void openArchive(archivePath);
                  }}
                >
                  <span className="dashboard-list-icon">{'\uD83D\uDCE6'}</span>
                  <span className="dashboard-list-main">
                    <span className="dashboard-list-title">{basename(archivePath)}</span>
                    <span className="dashboard-list-subtitle">{dirname(archivePath)}</span>
                  </span>
                </button>
              ))}
            </div>
          </DashboardSection>
        )}

        {(activeWatchRules.length > 0 || watchActivity.length > 0) && (
          <DashboardSection title="Watch Folders" icon={'\uD83D\uDC41'}>
            <div className="dashboard-watch-head">
              <span>{activeWatchRules.length} active folder(s)</span>
              <button className="btn btn-small" onClick={() => setDialog('watchDialog', true)}>
                Manage
              </button>
            </div>
            <div className="dashboard-watch-activity">
              {watchActivity.slice(0, 3).map((activity, index) => (
                <div key={`${activity.timestamp}-${index}`} className="dashboard-watch-row">
                  <span className={`dashboard-watch-dot ${activity.result === 'Success' ? 'is-success' : activity.result === 'Running' ? 'is-running' : 'is-failed'}`} />
                  <span className="dashboard-watch-main">
                    <span className="dashboard-watch-title">{activity.file}</span>
                    <span className="dashboard-watch-subtitle">{relativeTime(activity.timestamp)}</span>
                  </span>
                  <span className="dashboard-watch-result">{activity.result}</span>
                </div>
              ))}
            </div>
          </DashboardSection>
        )}

        <footer className="dashboard-footer">
          ZIP · TAR · GZ · BZ2 · XZ · RAR · 7Z · ZSTD · Brotli · LZ4
        </footer>
      </div>
    </div>
  );
};

const ActionCard: React.FC<{
  icon: string;
  title: string;
  shortcut: string;
  onClick: () => void;
}> = ({ icon, title, shortcut, onClick }) => {
  const { isMac } = usePlatform();
  const keys = formatShortcut(shortcut, isMac);
  return (
    <button className="dashboard-action-card" onClick={onClick} aria-keyshortcuts={shortcut.replace('CmdOrCtrl', isMac ? 'Meta' : 'Control')}>
      <span className="dashboard-action-icon" aria-hidden="true">{icon}</span>
      <span className="dashboard-action-title">{title}</span>
      <kbd className="dashboard-action-shortcut">{keys}</kbd>
    </button>
  );
};

const DashboardSection: React.FC<{
  title: string;
  icon: string;
  children: React.ReactNode;
}> = ({ title, icon, children }) => (
  <section className="dashboard-section">
    <div className="dashboard-section-title">
      <span>{icon}</span>
      <span>{title}</span>
    </div>
    {children}
  </section>
);

function basename(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? filePath;
}

function dirname(filePath: string): string {
  const isWindowsPath = /^[A-Za-z]:[\\/]/.test(filePath);
  const separator = isWindowsPath || filePath.includes('\\') ? '\\' : '/';
  const normalized = separator === '\\'
    ? filePath.replace(/\//g, '\\')
    : filePath.replace(/\\/g, '/');
  const trimmed = normalized.replace(separator === '\\' ? /\\+$/ : /\/+$/, '');
  const lastSeparator = trimmed.lastIndexOf(separator);

  if (lastSeparator < 0) return filePath;
  if (separator === '/' && lastSeparator === 0) return '/';
  if (isWindowsPath && lastSeparator <= 2) return trimmed.slice(0, lastSeparator + 1);
  return trimmed.slice(0, lastSeparator);
}

function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

function withExtension(name: string, format: string): string {
  return name.endsWith(`.${format}`) ? name : `${name}.${format}`;
}

async function buildQuickArchivePath(
  destination: string,
  baseName: string,
  extension: string,
  sourcePaths: string[]
): Promise<string> {
  let attempt = 0;

  while (true) {
    const candidateName = attempt === 0 ? baseName : `${baseName} ${attempt + 1}`;
    const candidatePath = `${destination}/${withExtension(candidateName, extension)}`;

    const conflictsWithSource = sourcePaths.some((sourcePath) => pathsEqual(sourcePath, candidatePath));
    const alreadyExists = await window.api.pathExists(candidatePath);
    if (!conflictsWithSource && !alreadyExists) {
      return candidatePath;
    }

    attempt += 1;
  }
}

function archiveExtensionForFormat(format: string): string {
  switch (format) {
    case 'tar.gz':
    case 'tar.bz2':
    case 'tar.xz':
    case 'tar.zst':
    case 'tar.br':
    case 'tar.lz4':
      return format;
    default:
      return format;
  }
}

function pathsEqual(left: string, right: string): boolean {
  return normalizePath(left) === normalizePath(right);
}

function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/\/+$/, '');
}

function platformLabel(platformName: string): string {
  switch (platformName) {
    case 'darwin':
      return 'macOS';
    case 'win32':
      return 'Windows';
    case 'linux':
      return 'Linux';
    default:
      return 'your platform';
  }
}

function relativeTime(timestamp: string): string {
  const deltaMs = Date.now() - new Date(timestamp).getTime();
  if (!Number.isFinite(deltaMs)) return timestamp;

  const minutes = Math.round(deltaMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;

  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
