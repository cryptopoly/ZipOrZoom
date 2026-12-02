import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useArchive, toErrorMessage } from '../hooks/useArchive';
import type { ArchiveItem, SortField } from '../types';
import { scrollToRow, visibleRange } from '../utils/listing';
import { formatSize } from '../utils/format';
import { usePlatform } from '../hooks/usePlatform';
import { ContextMenu, type ContextMenuEntry } from './ContextMenu';

/** Must match the row height in global.css (.file-list tbody tr). */
export const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 34;

function formatDate(dateStr: string): string {
  if (!dateStr) return '--';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRatio(ratio: number): string {
  if (ratio <= 0) return '--';
  return `${Math.round(ratio)}%`;
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'svg', 'webp', 'ico', 'tiff']);
const CODE_EXTS = new Set(['js', 'ts', 'tsx', 'jsx', 'py', 'rb', 'go', 'rs', 'c', 'cpp', 'h', 'java', 'cs', 'swift', 'kt', 'sh', 'bat', 'ps1']);
const DOC_EXTS = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'rtf']);
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'lz', 'zst']);
const MEDIA_EXTS = new Set(['mp3', 'wav', 'ogg', 'flac', 'aac', 'mp4', 'avi', 'mkv', 'mov', 'webm']);
const TEXT_EXTS = new Set(['txt', 'md', 'csv', 'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'log']);

function getFileIcon(item: ArchiveItem): string {
  if (item.isDirectory) return '📁'; // folder
  const ext = item.name.split('.').pop()?.toLowerCase() || '';
  if (IMAGE_EXTS.has(ext)) return '🖼'; // image
  if (CODE_EXTS.has(ext)) return '💻'; // code
  if (DOC_EXTS.has(ext)) return '📄'; // document
  if (ARCHIVE_EXTS.has(ext)) return '📦'; // archive
  if (MEDIA_EXTS.has(ext)) return '🎵'; // media
  if (TEXT_EXTS.has(ext)) return '📃'; // text
  if (item.isEncrypted) return '🔒'; // locked
  return '📄'; // generic file
}

function reportViewError(err: unknown): void {
  useArchive.getState().setError(toErrorMessage(err, 'Could not open the file.'));
}

function openItem(item: ArchiveItem): void {
  const { archiveURL, navigateInto, password } = useArchive.getState();
  if (item.isDirectory) {
    navigateInto(item);
  } else if (archiveURL) {
    window.api.viewFile(archiveURL, item.path, password || undefined).catch(reportViewError);
  }
}

interface RowProps {
  item: ArchiveItem;
  index: number;
  selected: boolean;
  focused: boolean;
  isFlatView: boolean;
  sizeBase: 1000 | 1024;
  onMouseDown: (event: React.MouseEvent, item: ArchiveItem) => void;
  onDragStart: (event: React.DragEvent<HTMLTableRowElement>, item: ArchiveItem) => void;
  onContextMenu: (event: React.MouseEvent, item: ArchiveItem) => void;
}

const Row = memo(function Row({
  item,
  index,
  selected,
  focused,
  isFlatView,
  sizeBase,
  onMouseDown,
  onDragStart,
  onContextMenu,
}: RowProps) {
  return (
    <tr
      id={`file-row-${index}`}
      data-index={index}
      className={`${selected ? 'selected' : ''}${focused ? ' focused' : ''}`}
      role="row"
      aria-rowindex={index + 2}
      aria-selected={selected}
      tabIndex={focused ? 0 : -1}
      draggable
      onMouseDown={(event) => onMouseDown(event, item)}
      onDoubleClick={() => openItem(item)}
      onDragStart={(event) => onDragStart(event, item)}
      onContextMenu={(event) => onContextMenu(event, item)}
    >
      <td className="file-icon" role="gridcell" aria-hidden="true">{getFileIcon(item)}</td>
      <td className="file-name" role="gridcell" title={isFlatView ? item.path : item.name}>
        {isFlatView ? item.path : item.name}
        {item.isDirectory && <span className="visually-hidden">, folder</span>}
      </td>
      <td className="file-size" role="gridcell">{item.isDirectory ? '--' : (item.method || '--')}</td>
      <td className="file-size" role="gridcell">{item.isDirectory ? '--' : (item.crc || '--')}</td>
      <td className="file-size" role="gridcell">{item.isDirectory ? '--' : formatSize(item.size, sizeBase)}</td>
      <td className="file-size" role="gridcell">{item.isDirectory ? '--' : formatSize(item.compressedSize, sizeBase)}</td>
      <td className="file-size" role="gridcell">{formatDate(item.modified)}</td>
      <td className="file-size" role="gridcell">{item.isDirectory ? '--' : formatRatio(item.ratio)}</td>
    </tr>
  );
});

const COLUMNS: { field: SortField | null; label: string; className: string }[] = [
  { field: null, label: '', className: 'col-icon' },
  { field: 'name', label: 'Name', className: 'col-name' },
  { field: null, label: 'Method', className: 'col-method' },
  { field: null, label: 'CRC', className: 'col-crc' },
  { field: 'size', label: 'Size', className: 'col-size' },
  { field: 'compressedSize', label: 'Compressed', className: 'col-compressed' },
  { field: 'modified', label: 'Modified', className: 'col-modified' },
  { field: 'ratio', label: 'Ratio', className: 'col-ratio' },
];

interface ContextMenuState {
  x: number;
  y: number;
  item: ArchiveItem;
}

export const FileList: React.FC = () => {
  const displayedItems = useArchive((s) => s.displayedItems);
  const selectedItems = useArchive((s) => s.selectedItems);
  const focusedId = useArchive((s) => s.focusedId);
  const sortField = useArchive((s) => s.sortField);
  const sortDirection = useArchive((s) => s.sortDirection);
  const isFlatView = useArchive((s) => s.isFlatView);
  const setSort = useArchive((s) => s.setSort);
  const archiveURL = useArchive((s) => s.archiveURL);
  const { isMac, sizeBase } = usePlatform();

  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const focusRowOnRender = useRef(false);

  // Index of every row id, so focus moves and ranges are O(1).
  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    displayedItems.forEach((item, index) => map.set(item.id, index));
    return map;
  }, [displayedItems]);

  const focusedIndex = focusedId !== null ? indexById.get(focusedId) ?? -1 : -1;
  const tabStopIndex = focusedIndex >= 0 ? focusedIndex : displayedItems.length > 0 ? 0 : -1;

  // Track the viewport size for windowing.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return undefined;
    const update = () => setViewportHeight(Math.max(0, element.clientHeight - HEADER_HEIGHT));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // New folder, search or sort: keep the focused row in view, else go back to the top.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const { focusedId: id } = useArchive.getState();
    const index = id !== null ? indexById.get(id) ?? -1 : -1;
    const next = index >= 0
      ? Math.max(0, index * ROW_HEIGHT - Math.floor(element.clientHeight / 2))
      : 0;
    element.scrollTop = next;
    setScrollTop(element.scrollTop);
  }, [displayedItems, indexById]);

  const range = visibleRange(scrollTop, viewportHeight, ROW_HEIGHT, displayedItems.length);

  const moveFocus = useCallback(
    (index: number, mode: 'select' | 'extend' | 'focus') => {
      if (displayedItems.length === 0) return;
      const target = Math.max(0, Math.min(displayedItems.length - 1, index));
      const item = displayedItems[target];
      const state = useArchive.getState();
      if (mode === 'select') state.selectItem(item.id);
      else if (mode === 'extend') state.selectRange(item.id);
      else state.setFocusedId(item.id);

      const element = scrollRef.current;
      if (element) {
        const next = scrollToRow(target, element.scrollTop, viewportHeight, ROW_HEIGHT);
        if (next !== null) {
          element.scrollTop = next;
          setScrollTop(next);
        }
      }
      focusRowOnRender.current = true;
    },
    [displayedItems, viewportHeight]
  );

  // After a keyboard move, put DOM focus on the newly rendered row.
  useEffect(() => {
    if (!focusRowOnRender.current) return;
    focusRowOnRender.current = false;
    const row = scrollRef.current?.querySelector<HTMLElement>(`tr[data-index="${tabStopIndex}"]`);
    row?.focus({ preventScroll: true });
  });

  const handleRowMouseDown = useCallback((event: React.MouseEvent, item: ArchiveItem) => {
    if (event.button !== 0) return;
    const state = useArchive.getState();
    if (event.shiftKey) {
      event.preventDefault(); // no text selection
      state.selectRange(item.id, event.metaKey || event.ctrlKey);
    } else if (event.metaKey || event.ctrlKey) {
      state.selectItem(item.id, true);
    } else if (!state.selectedItems.has(item.id) || state.selectedItems.size === 1) {
      state.selectItem(item.id);
    } else {
      // Keep a multi-selection so it can be dragged; plain click without drag narrows it on mouseup.
      const narrow = () => {
        window.removeEventListener('mouseup', narrow);
        window.removeEventListener('dragstart', cancel);
        useArchive.getState().selectItem(item.id);
      };
      const cancel = () => {
        window.removeEventListener('mouseup', narrow);
        window.removeEventListener('dragstart', cancel);
      };
      window.addEventListener('mouseup', narrow);
      window.addEventListener('dragstart', cancel);
      state.setFocusedId(item.id);
    }
  }, []);

  const handleContextMenu = useCallback((event: React.MouseEvent, item: ArchiveItem) => {
    event.preventDefault();
    const state = useArchive.getState();
    if (!state.selectedItems.has(item.id)) state.selectItem(item.id);
    else state.setFocusedId(item.id);
    setContextMenu({ x: event.clientX, y: event.clientY, item });
  }, []);

  const handleRowDragStart = useCallback(
    (event: React.DragEvent<HTMLTableRowElement>, item: ArchiveItem) => {
      const { archiveURL: url, selectedItems: selected, displayedItems: shown, password } = useArchive.getState();
      if (!url) return;
      const itemPaths = selected.has(item.id)
        ? shown.filter((candidate) => selected.has(candidate.id)).map((candidate) => candidate.path)
        : [item.path];
      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData('application/x-ziporzoom-entries', itemPaths.join('\n'));
      event.dataTransfer.setData('text/plain', itemPaths.join('\n'));
      void window.api.startArchiveDrag(url, itemPaths, password || undefined).catch(() => {});
    },
    []
  );

  const openContextMenuForFocused = () => {
    const item = displayedItems[tabStopIndex];
    const row = scrollRef.current?.querySelector<HTMLElement>(`tr[data-index="${tabStopIndex}"]`);
    if (!item || !row) return;
    const rect = row.getBoundingClientRect();
    if (!selectedItems.has(item.id)) useArchive.getState().selectItem(item.id);
    setContextMenu({ x: rect.left + 40, y: rect.bottom, item });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).tagName !== 'TR') return;
    const mod = isMac ? event.metaKey : event.ctrlKey;
    const pageRows = Math.max(1, Math.floor(viewportHeight / ROW_HEIGHT) - 1);
    const mode: 'select' | 'extend' | 'focus' = event.shiftKey ? 'extend' : mod ? 'focus' : 'select';
    const current = tabStopIndex;
    const state = useArchive.getState();

    switch (event.key) {
      case 'ArrowDown':
        if (mod && !event.shiftKey && isMac) {
          // Cmd+Down opens, like Finder.
          if (displayedItems[current]) openItem(displayedItems[current]);
          break;
        }
        moveFocus(current + 1, mode);
        break;
      case 'ArrowUp':
        if (mod && !event.shiftKey && isMac) {
          state.goUp();
          break;
        }
        moveFocus(current - 1, mode);
        break;
      case 'Home':
        moveFocus(0, mode);
        break;
      case 'End':
        moveFocus(displayedItems.length - 1, mode);
        break;
      case 'PageDown':
        moveFocus(current + pageRows, mode);
        break;
      case 'PageUp':
        moveFocus(current - pageRows, mode);
        break;
      case 'Enter':
        if (displayedItems[current]) openItem(displayedItems[current]);
        break;
      case 'Backspace':
        state.goUp();
        break;
      case ' ': {
        const item = displayedItems[current];
        if (mod && item) {
          state.selectItem(item.id, true);
        } else if (item && !item.isDirectory && archiveURL) {
          window.api.viewFile(archiveURL, item.path, state.password || undefined).catch(reportViewError);
        }
        break;
      }
      case 'a':
      case 'A':
        if (!mod) return;
        state.selectAll();
        break;
      case 'Escape':
        if (selectedItems.size === 0) return;
        state.clearSelection();
        break;
      case 'ContextMenu':
        openContextMenuForFocused();
        break;
      case 'F10':
        if (!event.shiftKey) return;
        openContextMenuForFocused();
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const contextEntries: ContextMenuEntry[] = contextMenu
    ? [
        {
          label: 'Copy Path',
          icon: '⎘',
          onSelect: () => {
            const selectedPaths = displayedItems
              .filter((item) => selectedItems.has(item.id))
              .map((item) => item.path)
              .join('\n');
            void navigator.clipboard.writeText(selectedPaths);
          },
        },
        { label: 'Extract…', icon: '⬇', onSelect: () => useArchive.getState().setDialog('extractDialog', true) },
        {
          label: contextMenu.item.isDirectory ? 'Open' : 'View',
          icon: '👁',
          onSelect: () => openItem(contextMenu.item),
        },
        { divider: true },
        ...(archiveURL
          ? ([
              { label: isMac ? 'Reveal Archive in Finder' : 'Show Archive in Folder', icon: '📂', onSelect: () => window.api.showItemInFolder(archiveURL) },
              { label: 'Open in Terminal', icon: '⌨', onSelect: () => void window.api.openInTerminal(archiveURL) },
              { divider: true },
            ] as ContextMenuEntry[])
          : []),
        { label: 'Select All', icon: '☑', onSelect: () => useArchive.getState().selectAll() },
        { label: 'Delete…', icon: '✖', danger: true, onSelect: () => void useArchive.getState().deleteSelected() },
      ]
    : [];

  const rows: React.ReactNode[] = [];
  for (let index = range.start; index < range.end; index += 1) {
    const item = displayedItems[index];
    rows.push(
      <Row
        key={item.id}
        item={item}
        index={index}
        selected={selectedItems.has(item.id)}
        focused={index === tabStopIndex}
        isFlatView={isFlatView}
        sizeBase={sizeBase}
        onMouseDown={handleRowMouseDown}
        onDragStart={handleRowDragStart}
        onContextMenu={handleContextMenu}
      />
    );
  }

  const topPad = range.start * ROW_HEIGHT;
  const bottomPad = (displayedItems.length - range.end) * ROW_HEIGHT;

  return (
    <div
      className="file-list"
      ref={scrollRef}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      onKeyDown={handleKeyDown}
    >
      <table
        role="grid"
        aria-label="Archive contents"
        aria-multiselectable="true"
        aria-rowcount={displayedItems.length + 1}
      >
        <thead>
          <tr role="row" aria-rowindex={1}>
            {COLUMNS.map((column) => {
              const sorted = column.field !== null && sortField === column.field;
              return (
                <th
                  key={column.className}
                  className={column.className}
                  role="columnheader"
                  aria-sort={sorted ? (sortDirection === 'asc' ? 'ascending' : 'descending') : column.field ? 'none' : undefined}
                >
                  {column.field ? (
                    <button type="button" className="th-button" onClick={() => setSort(column.field as SortField)}>
                      {column.label}
                      {sorted && (
                        <span className="sort-indicator" aria-hidden="true">
                          {sortDirection === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
                    </button>
                  ) : (
                    column.label && <span>{column.label}</span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {topPad > 0 && (
            <tr aria-hidden="true" className="spacer-row" style={{ height: topPad }}>
              <td colSpan={8} />
            </tr>
          )}
          {rows}
          {bottomPad > 0 && (
            <tr aria-hidden="true" className="spacer-row" style={{ height: bottomPad }}>
              <td colSpan={8} />
            </tr>
          )}
          {displayedItems.length === 0 && (
            <tr>
              <td colSpan={8} className="file-list-empty">
                No items to display
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entries={contextEntries}
          label={`Actions for ${contextMenu.item.name}`}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
};
