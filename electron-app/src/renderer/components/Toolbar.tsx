import React, { useLayoutEffect, useRef, useState } from 'react';
import { useArchive, toErrorMessage } from '../hooks/useArchive';
import { usePlatform } from '../hooks/usePlatform';
import { ContextMenu, type ContextMenuEntry } from './ContextMenu';
import { toolbarFit } from '../utils/toolbarFit';

interface ToolbarAction {
  key: string;
  icon: string;
  label: string;
  /** Long name for tooltips, the More menu and screen readers. */
  title?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Lower numbers stay visible longest when the window is narrow. */
  priority: number;
  /** Starts a new visual group. */
  groupStart?: boolean;
}

/** Room for macOS traffic lights with titleBarStyle hiddenInset. */
const MAC_INSET = 78;

export const Toolbar: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const selectedItems = useArchive((s) => s.selectedItems);
  const closeArchive = useArchive((s) => s.closeArchive);
  const setDialog = useArchive((s) => s.setDialog);
  const deleteSelected = useArchive((s) => s.deleteSelected);
  const requestSearchFocus = useArchive((s) => s.requestSearchFocus);
  const isFlatView = useArchive((s) => s.isFlatView);
  const toggleFlatView = useArchive((s) => s.toggleFlatView);
  const openRecompressionDialog = useArchive((s) => s.openRecompressionDialog);
  const { isMac } = usePlatform();

  const toolbarRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(1024);
  const [moreMenu, setMoreMenu] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const element = toolbarRef.current;
    if (!element) return undefined;
    const update = () => setWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const hasArchive = !!archiveURL;
  const hasSelection = selectedItems.size > 0;

  const handleOpen = async () => {
    const selectedPath = await window.api.selectArchive();
    if (selectedPath) {
      await useArchive.getState().openArchive(selectedPath);
    }
  };

  const handleView = async () => {
    if (!archiveURL || selectedItems.size !== 1) return;
    const itemPath = Array.from(selectedItems)[0];
    await window.api.viewFile(archiveURL, itemPath, useArchive.getState().password || undefined);
  };

  const actions: ToolbarAction[] = [
    { key: 'add', icon: '+', label: 'Add', title: 'Add files to a new archive', priority: 1, onClick: () => setDialog('createDialog', true) },
    { key: 'extract', icon: '⬇', label: 'Extract', priority: 2, onClick: () => setDialog('extractDialog', true), disabled: !hasArchive },
    { key: 'test', icon: '✓', label: 'Test', title: 'Test archive', priority: 5, onClick: () => setDialog('testDialog', true), disabled: !hasArchive },
    {
      key: 'view',
      icon: '👁',
      label: 'View',
      title: 'View selected file',
      priority: 4,
      onClick: () => {
        void handleView().catch((err) => {
          useArchive.getState().setError(toErrorMessage(err, 'Could not open the file.'));
        });
      },
      disabled: !hasArchive || selectedItems.size !== 1,
    },
    { key: 'delete', icon: '✖', label: 'Delete', title: 'Delete selected items from the archive', priority: 6, onClick: () => void deleteSelected(), disabled: !hasArchive || !hasSelection },
    { key: 'find', icon: '🔍', label: 'Find', title: 'Find in archive', priority: 7, groupStart: true, onClick: requestSearchFocus, disabled: !hasArchive },
    { key: 'flat', icon: isFlatView ? '☰' : '↳', label: isFlatView ? 'Tree' : 'Flat', title: isFlatView ? 'Show folders' : 'Show all files in one list', priority: 10, onClick: toggleFlatView, disabled: !hasArchive },
    { key: 'info', icon: 'ℹ', label: 'Info', title: 'Archive information', priority: 9, onClick: () => setDialog('archiveInfoDialog', true), disabled: !hasArchive },
    { key: 'bench', icon: '⏱', label: 'Bench', title: 'Compression benchmark', priority: 17, groupStart: true, onClick: () => setDialog('benchmark', true) },
    { key: 'hash', icon: '#', label: 'Hash', title: 'Hash / checksum', priority: 13, onClick: () => setDialog('hashDialog', true) },
    { key: 'diff', icon: '↔', label: 'Diff', title: 'Compare archives', priority: 14, onClick: () => setDialog('diffDialog', true) },
    { key: 'batch', icon: '▦', label: 'Batch', title: 'Batch operations', priority: 15, onClick: () => setDialog('batchDialog', true) },
    { key: 'rezip', icon: '↻', label: 'Rezip', title: 'Recompress archive', priority: 16, onClick: () => openRecompressionDialog(archiveURL ?? undefined), disabled: !hasArchive },
    { key: 'history', icon: '↺', label: 'History', title: 'Recent archives and history', priority: 12, onClick: () => setDialog('historyDialog', true) },
    { key: 'home', icon: '⌂', label: 'Home', title: 'Close archive', priority: 8, groupStart: true, onClick: closeArchive, disabled: !hasArchive },
    { key: 'open', icon: '📁', label: 'Open', title: 'Open archive', priority: 0, onClick: () => void handleOpen() },
    { key: 'prefs', icon: '⚙', label: 'Prefs', title: 'Preferences', priority: 11, onClick: () => setDialog('preferences', true) },
    { key: 'about', icon: 'ⓘ', label: 'About', title: 'About ZipOrZoom', priority: 18, onClick: () => setDialog('about', true) },
  ];

  const inset = isMac ? MAC_INSET : 0;
  const visibleKeys = toolbarFit(
    actions.map((action) => ({ key: action.key, priority: action.priority, groupStart: !!action.groupStart })),
    width - inset - 16
  );
  const overflow = actions.filter((action) => !visibleKeys.has(action.key));

  const moreEntries: ContextMenuEntry[] = overflow.map((action) => ({
    label: action.title ?? action.label,
    icon: action.icon,
    disabled: action.disabled,
    onSelect: action.onClick,
  }));

  let shownBefore = false;
  return (
    <div
      ref={toolbarRef}
      className="toolbar"
      role="toolbar"
      aria-label="Archive actions"
      style={inset ? { paddingLeft: inset } : undefined}
    >
      {actions.map((action) => {
        if (!visibleKeys.has(action.key)) return null;
        const divider = action.groupStart && shownBefore;
        shownBefore = true;
        return (
          <React.Fragment key={action.key}>
            {divider && <div className="toolbar-divider" role="separator" aria-orientation="vertical" />}
            <button
              type="button"
              className="toolbar-btn"
              onClick={action.onClick}
              disabled={action.disabled}
              title={action.title ?? action.label}
              aria-label={action.title ?? action.label}
            >
              <span className="icon" aria-hidden="true">{action.icon}</span>
              <span className="label" aria-hidden="true">{action.label}</span>
            </button>
          </React.Fragment>
        );
      })}
      {overflow.length > 0 && (
        <>
          <div className="toolbar-divider" role="separator" aria-orientation="vertical" />
          <button
            ref={moreRef}
            type="button"
            className="toolbar-btn"
            title="More actions"
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={moreMenu !== null}
            onClick={() => {
              const rect = moreRef.current?.getBoundingClientRect();
              setMoreMenu(moreMenu ? null : { x: rect ? rect.left : 0, y: rect ? rect.bottom + 2 : 0 });
            }}
          >
            <span className="icon" aria-hidden="true">{'⋯'}</span>
            <span className="label" aria-hidden="true">More</span>
          </button>
        </>
      )}
      {moreMenu && (
        <ContextMenu
          x={moreMenu.x}
          y={moreMenu.y}
          label="More actions"
          entries={moreEntries}
          onClose={() => setMoreMenu(null)}
        />
      )}
    </div>
  );
};
