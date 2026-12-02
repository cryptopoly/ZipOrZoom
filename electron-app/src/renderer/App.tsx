import React, { useEffect } from 'react';
import { useArchive, toErrorMessage, type CreateDialogDraft } from './hooks/useArchive';
import { Toolbar } from './components/Toolbar';
import { AddressBar } from './components/AddressBar';
import { FileList } from './components/FileList';
import { StatusBar } from './components/StatusBar';
import { Dashboard } from './components/Dashboard';
import { CreateArchive } from './components/dialogs/CreateArchive';
import { ExtractDialog } from './components/dialogs/ExtractDialog';
import { TestArchive } from './components/dialogs/TestArchive';
import { HashChecksum } from './components/dialogs/HashChecksum';
import { ArchiveDiff } from './components/dialogs/ArchiveDiff';
import { Benchmark } from './components/dialogs/Benchmark';
import { BatchOperations } from './components/dialogs/BatchOperations';
import { WatchFolders } from './components/dialogs/WatchFolders';
import { HealthDashboard } from './components/dialogs/HealthDashboard';
import { Presets } from './components/dialogs/Presets';
import { Preferences } from './components/dialogs/Preferences';
import { UpdateAvailable } from './components/dialogs/UpdateAvailable';
import { About } from './components/dialogs/About';
import { HelpGuide } from './components/dialogs/HelpGuide';
import { ArchiveInfo } from './components/dialogs/ArchiveInfo';
import { ArchiveComment } from './components/dialogs/ArchiveComment';
import { RecentArchives } from './components/dialogs/RecentArchives';
import { SplitArchiveDialog } from './components/dialogs/SplitArchiveDialog';
import { SfxDialog } from './components/dialogs/SfxDialog';
import { RecompressionDialog } from './components/dialogs/RecompressionDialog';
import { RepairArchiveDialog } from './components/dialogs/RepairArchiveDialog';
import { PasswordPromptDialog } from './components/dialogs/PasswordPromptDialog';
import { KeyboardShortcuts } from './components/dialogs/KeyboardShortcuts';
import { ChoiceDialog, ConfirmDialog } from './components/dialogs/ConfirmDialog';
import { DropOverlay } from './components/DropOverlay';
import { isArchivePath } from './utils/archivePaths';
import { ErrorBanner } from './components/ErrorBanner';

export const App: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const archiveInfo = useArchive((s) => s.archiveInfo);
  const openArchive = useArchive((s) => s.openArchive);
  const closeArchive = useArchive((s) => s.closeArchive);
  const openCreateDialogWithDraft = useArchive((s) => s.openCreateDialogWithDraft);
  const refreshArchive = useArchive((s) => s.refreshArchive);
  const setDialog = useArchive((s) => s.setDialog);
  const setStatusMessage = useArchive((s) => s.setStatusMessage);
  const requestSearchFocus = useArchive((s) => s.requestSearchFocus);
  const toggleFlatView = useArchive((s) => s.toggleFlatView);
  const loadPreferencesSnapshot = useArchive((s) => s.loadPreferencesSnapshot);
  const openSplitDialog = useArchive((s) => s.openSplitDialog);
  const openSfxDialog = useArchive((s) => s.openSfxDialog);
  const openRecompressionDialog = useArchive((s) => s.openRecompressionDialog);
  const openRepairDialog = useArchive((s) => s.openRepairDialog);

  const showCreateDialog = useArchive((s) => s.showCreateDialog);
  const showExtractDialog = useArchive((s) => s.showExtractDialog);
  const showTestDialog = useArchive((s) => s.showTestDialog);
  const showHashDialog = useArchive((s) => s.showHashDialog);
  const showDiffDialog = useArchive((s) => s.showDiffDialog);
  const showBenchmark = useArchive((s) => s.showBenchmark);
  const showBatchDialog = useArchive((s) => s.showBatchDialog);
  const showPresetsDialog = useArchive((s) => s.showPresetsDialog);
  const showWatchDialog = useArchive((s) => s.showWatchDialog);
  const showHealthDialog = useArchive((s) => s.showHealthDialog);
  const showPreferences = useArchive((s) => s.showPreferences);
  const showAbout = useArchive((s) => s.showAbout);
  const showHelpGuide = useArchive((s) => s.showHelpGuide);
  const showHistoryDialog = useArchive((s) => s.showHistoryDialog);
  const showArchiveInfoDialog = useArchive((s) => s.showArchiveInfoDialog);
  const showCommentDialog = useArchive((s) => s.showCommentDialog);
  const showSplitDialog = useArchive((s) => s.showSplitDialog);
  const showSfxDialog = useArchive((s) => s.showSfxDialog);
  const showRecompressionDialog = useArchive((s) => s.showRecompressionDialog);
  const showRepairDialog = useArchive((s) => s.showRepairDialog);
  const showUpdateDialog = useArchive((s) => s.showUpdateDialog);
  const showPasswordPrompt = useArchive((s) => s.passwordPrompt !== null);
  const showKeyboardShortcuts = useArchive((s) => s.showKeyboardShortcuts);

  // Files dropped while an archive is open: offer to add them, never add silently.
  const handleDropOnArchive = async (paths: string[]) => {
    if (!archiveURL || !archiveInfo) return;
    const name = archiveURL.split(/[\\/]/).pop() || archiveURL;
    const count = paths.length;
    const single = count === 1 ? `"${paths[0].split(/[\\/]/).pop()}"` : `${count} items`;
    const canOpen = count === 1 && isArchivePath(paths[0]);
    const choice = await useArchive.getState().requestChoice({
      title: 'Dropped files',
      message: canOpen
        ? `Add ${single} to "${name}", or open it as an archive?`
        : `Add ${single} to "${name}"? You can review the options before anything changes.`,
      choices: [
        ...(canOpen ? [{ value: 'open', label: 'Open Archive' }] : []),
        { value: 'add', label: `Add to ${name}`, primary: true },
      ],
    });
    if (choice === 'open') {
      void openArchive(paths[0]);
    } else if (choice === 'add') {
      openCreateDialogWithDraft({
        ...currentArchiveDraft(archiveInfo.path, archiveInfo.format),
        files: paths,
      });
    }
  };

  useEffect(() => {
    window.api.getPreferences().then(loadPreferencesSnapshot).catch(() => {});
  }, [loadPreferencesSnapshot]);

  // Show the update dialog when the background startup check finds an update.
  useEffect(() => {
    return window.api.onUpdateStatus((status) => {
      if (status.state === 'available') {
        setDialog('updateDialog', true);
      }
    });
  }, [setDialog]);

  // Listen for files opened via OS (double-click, drag-drop onto app)
  useEffect(() => {
    const cleanup = window.api.onFileOpened((path: string) => {
      openArchive(path);
    });
    return cleanup;
  }, [openArchive]);

  useEffect(() => {
    const cleanup = window.api.onMenuCommand((command, payload) => {
      switch (command) {
        case 'newArchive':
          // From the Finder menu: main sends the confirmed selection as a draft.
          openCreateDialogWithDraft(toFinderCreateDraft(payload));
          break;
        case 'addToCurrentArchive':
          if (archiveURL && archiveInfo) {
            openCreateDialogWithDraft(currentArchiveDraft(archiveInfo.path, archiveInfo.format));
          } else {
            openCreateDialogWithDraft();
          }
          break;
        case 'openFile':
          if (typeof payload === 'string') {
            void openArchive(payload);
          }
          break;
        case 'closeArchive':
          closeArchive();
          break;
        case 'recentArchives':
          setDialog('historyDialog', true);
          break;
        case 'extract':
          if (!archiveURL) {
            setStatusMessage('Open an archive to extract it.');
            break;
          }
          setDialog('extractDialog', true);
          break;
        case 'testArchive':
          setDialog('testDialog', true);
          break;
        case 'findInArchive':
          requestSearchFocus();
          break;
        case 'archiveInfo':
          setDialog('archiveInfoDialog', true);
          break;
        case 'toggleFlatView':
          toggleFlatView();
          break;
        case 'hash':
          setDialog('hashDialog', true);
          break;
        case 'benchmark':
          setDialog('benchmark', true);
          break;
        case 'repair':
          openRepairDialog(archiveURL ?? undefined);
          break;
        case 'comment':
          setDialog('commentDialog', true);
          break;
        case 'lock':
          if (archiveInfo?.format.toLowerCase() !== 'rar') {
            break;
          }
          void (async () => {
            const confirmed = await useArchive.getState().requestConfirm({
              title: 'Lock archive',
              message: 'A locked RAR archive can never be changed again. This cannot be undone.',
              confirmLabel: 'Lock archive',
            });
            if (!confirmed) return;
            try {
              await window.api.lockArchive(archiveInfo.path);
              await refreshArchive();
              setStatusMessage('Archive locked');
            } catch (error) {
              useArchive.getState().setError(toErrorMessage(error, 'Failed to lock archive.'));
            }
          })();
          break;
        case 'split':
          openSplitDialog(archiveURL ?? undefined);
          break;
        case 'sfx':
          openSfxDialog(archiveURL ?? undefined);
          break;
        case 'compare':
          setDialog('diffDialog', true);
          break;
        case 'timeline':
          setDialog('historyDialog', true);
          break;
        case 'batch':
          setDialog('batchDialog', true);
          break;
        case 'presets':
          setDialog('presetsDialog', true);
          break;
        case 'watchFolders':
          setDialog('watchDialog', true);
          break;
        case 'health':
          setDialog('healthDialog', true);
          break;
        case 'recompress':
          openRecompressionDialog(archiveURL ?? undefined);
          break;
        case 'revealArchive':
          if (archiveInfo?.path) {
            window.api.showItemInFolder(archiveInfo.path);
          }
          break;
        case 'openInTerminal':
          if (archiveInfo?.path) {
            void window.api.openInTerminal(archiveInfo.path);
          }
          break;
        case 'preferences':
          setDialog('preferences', true);
          break;
        case 'about':
          setDialog('about', true);
          break;
        case 'helpGuide':
          setDialog('helpGuide', true);
          break;
        case 'keyboardShortcuts':
          setDialog('keyboardShortcuts', true);
          break;
        case 'checkForUpdates':
          setDialog('updateDialog', true);
          break;
        default:
          break;
      }
    });

    return cleanup;
  }, [
    archiveInfo,
    archiveURL,
    closeArchive,
    openArchive,
    openCreateDialogWithDraft,
    openSplitDialog,
    openSfxDialog,
    openRecompressionDialog,
    openRepairDialog,
    refreshArchive,
    requestSearchFocus,
    setDialog,
    setStatusMessage,
    toggleFlatView,
  ]);

  return (
    <>
      <Toolbar />
      <ErrorBanner />
      {archiveURL && <AddressBar />}
      {archiveURL ? <FileList /> : <Dashboard />}
      <StatusBar />

      {/* Dialogs */}
      {showCreateDialog && <CreateArchive />}
      {showExtractDialog && <ExtractDialog />}
      {showTestDialog && <TestArchive />}
      {showHashDialog && <HashChecksum />}
      {showDiffDialog && <ArchiveDiff />}
      {showBenchmark && <Benchmark />}
      {showBatchDialog && <BatchOperations />}
      {showPresetsDialog && <Presets />}
      {showWatchDialog && <WatchFolders />}
      {showHealthDialog && <HealthDashboard />}
      {showPreferences && <Preferences />}
      {showAbout && <About />}
      {showHelpGuide && <HelpGuide />}
      {showHistoryDialog && <RecentArchives />}
      {showArchiveInfoDialog && <ArchiveInfo />}
      {showCommentDialog && <ArchiveComment />}
      {showSplitDialog && <SplitArchiveDialog />}
      {showSfxDialog && <SfxDialog />}
      {showRecompressionDialog && <RecompressionDialog />}
      {showRepairDialog && <RepairArchiveDialog />}
      {showUpdateDialog && <UpdateAvailable />}
      {showPasswordPrompt && <PasswordPromptDialog />}
      {showKeyboardShortcuts && <KeyboardShortcuts />}
      <ConfirmDialog />
      <ChoiceDialog />
      {archiveURL && (
        <DropOverlay
          label={`Drop to add to ${archiveURL.split(/[\\/]/).pop()}`}
          onDropPaths={(paths) => void handleDropOnArchive(paths)}
        />
      )}
    </>
  );
};

/** Create-dialog draft that updates the open archive in place. */
function currentArchiveDraft(archivePath: string, format: string): CreateDialogDraft {
  return {
    archiveName: archivePath.split(/[\\/]/).pop()?.replace(/\.[^.]+(\.[^.]+)?$/, '') || '',
    destination: archivePath.replace(/[\\/][^\\/]+$/, ''),
    format: format.toLowerCase() === '7z' ? '7z' : format.toLowerCase(),
    updateMode: 'update',
  };
}

function toFinderCreateDraft(payload: unknown): CreateDialogDraft | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const { files, destination, archiveName } = payload as Record<string, unknown>;
  if (!Array.isArray(files) || !files.every((file) => typeof file === 'string')) return undefined;
  return {
    files: files as string[],
    destination: typeof destination === 'string' ? destination : undefined,
    archiveName: typeof archiveName === 'string' ? archiveName : undefined,
  };
}
