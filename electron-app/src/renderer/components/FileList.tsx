import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useArchive, toErrorMessage } from '../hooks/useArchive';
import type { ArchiveItem, SortField } from '../types';

function formatSize(bytes: number): string {
  if (bytes === 0) return '--';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(dateStr: string): string {
  if (!dateStr) return '--';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

function formatRatio(ratio: number): string {
  if (ratio <= 0) return '--';
  return `${Math.round(ratio)}%`;
}

function getFileIcon(item: ArchiveItem): string {
  if (item.isDirectory) return '\uD83D\uDCC1'; // folder

  const ext = item.name.split('.').pop()?.toLowerCase() || '';
  const imageExts = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'svg', 'webp', 'ico', 'tiff'];
  const codeExts = ['js', 'ts', 'tsx', 'jsx', 'py', 'rb', 'go', 'rs', 'c', 'cpp', 'h', 'java', 'cs', 'swift', 'kt', 'sh', 'bat', 'ps1'];
  const docExts = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'rtf'];
  const archiveExts = ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'lz', 'zst'];
  const mediaExts = ['mp3', 'wav', 'ogg', 'flac', 'aac', 'mp4', 'avi', 'mkv', 'mov', 'webm'];
  const textExts = ['txt', 'md', 'csv', 'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'log'];

  if (imageExts.includes(ext)) return '\uD83D\uDDBC'; // image
  if (codeExts.includes(ext)) return '\uD83D\uDCBB'; // code
  if (docExts.includes(ext)) return '\uD83D\uDCC4'; // document
  if (archiveExts.includes(ext)) return '\uD83D\uDCE6'; // archive
  if (mediaExts.includes(ext)) return '\uD83C\uDFB5'; // media
  if (textExts.includes(ext)) return '\uD83D\uDCC3'; // text
  if (item.isEncrypted) return '\uD83D\uDD12'; // locked
  return '\uD83D\uDCC4'; // generic file
}

function reportViewError(err: unknown): void {
  useArchive.getState().setError(toErrorMessage(err, 'Could not open the file.'));
}

interface ContextMenuState {
  x: number;
  y: number;
  item: ArchiveItem;
}

export const FileList: React.FC = () => {
  const displayedItems = useArchive((s) => s.displayedItems);
  const selectedItems = useArchive((s) => s.selectedItems);
  const sortField = useArchive((s) => s.sortField);
  const sortDirection = useArchive((s) => s.sortDirection);
  const selectItem = useArchive((s) => s.selectItem);
  const selectAll = useArchive((s) => s.selectAll);
  const navigateInto = useArchive((s) => s.navigateInto);
  const isFlatView = useArchive((s) => s.isFlatView);
  const setSort = useArchive((s) => s.setSort);
  const setDialog = useArchive((s) => s.setDialog);
  const archiveURL = useArchive((s) => s.archiveURL);
  const password = useArchive((s) => s.password);

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const contextRef = useRef<HTMLDivElement>(null);

  // Close context menu on click outside
  useEffect(() => {
    const handler = () => setContextMenu(null);
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !archiveURL) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) {
        return;
      }

      const previewItem = displayedItems.find((item) => selectedItems.has(item.id) && !item.isDirectory);
      if (!previewItem) {
        return;
      }

      event.preventDefault();
      void window.api.viewFile(archiveURL, previewItem.path).catch(reportViewError);
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [archiveURL, displayedItems, selectedItems]);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, item: ArchiveItem) => {
      e.preventDefault();
      if (!selectedItems.has(item.id)) {
        selectItem(item.id);
      }
      setContextMenu({ x: e.clientX, y: e.clientY, item });
    },
    [selectedItems, selectItem]
  );

  const handleRowClick = useCallback(
    (e: React.MouseEvent, item: ArchiveItem) => {
      selectItem(item.id, e.ctrlKey || e.metaKey);
    },
    [selectItem]
  );

  const handleRowDoubleClick = useCallback(
    (item: ArchiveItem) => {
      if (item.isDirectory) {
        navigateInto(item);
      } else if (archiveURL) {
        window.api.viewFile(archiveURL, item.path).catch(reportViewError);
      }
    },
    [navigateInto, archiveURL]
  );

  const handleRowDragStart = useCallback(
    (event: React.DragEvent<HTMLTableRowElement>, item: ArchiveItem) => {
      if (!archiveURL) {
        return;
      }

      const itemPaths = selectedItems.has(item.id)
        ? displayedItems.filter((candidate) => selectedItems.has(candidate.id)).map((candidate) => candidate.path)
        : [item.path];

      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData('text/plain', itemPaths.join('\n'));
      void window.api.startArchiveDrag(archiveURL, itemPaths, password || undefined).catch(() => {});
    },
    [archiveURL, displayedItems, password, selectedItems]
  );

  const renderSortIndicator = (field: SortField) => {
    if (sortField !== field) return null;
    return (
      <span className="sort-indicator">
        {sortDirection === 'asc' ? '\u25B2' : '\u25BC'}
      </span>
    );
  };

  return (
    <div className="file-list">
      <table>
        <thead>
          <tr>
            <th className="col-icon" />
            <th className="col-name" onClick={() => setSort('name')}>
              Name {renderSortIndicator('name')}
            </th>
            <th className="col-method">Method</th>
            <th className="col-crc">CRC</th>
            <th className="col-size" onClick={() => setSort('size')}>
              Size {renderSortIndicator('size')}
            </th>
            <th className="col-compressed" onClick={() => setSort('compressedSize')}>
              Compressed {renderSortIndicator('compressedSize')}
            </th>
            <th className="col-modified" onClick={() => setSort('modified')}>
              Modified {renderSortIndicator('modified')}
            </th>
            <th className="col-ratio" onClick={() => setSort('ratio')}>
              Ratio {renderSortIndicator('ratio')}
            </th>
          </tr>
        </thead>
        <tbody>
          {displayedItems.map((item) => (
            <tr
              key={item.id}
              className={selectedItems.has(item.id) ? 'selected' : ''}
              draggable
              onClick={(e) => handleRowClick(e, item)}
              onDoubleClick={() => handleRowDoubleClick(item)}
              onDragStart={(event) => handleRowDragStart(event, item)}
              onContextMenu={(e) => handleContextMenu(e, item)}
            >
              <td className="file-icon">{getFileIcon(item)}</td>
              <td className="file-name">{isFlatView ? item.path : item.name}</td>
              <td className="file-size">{item.isDirectory ? '--' : (item.method || '--')}</td>
              <td className="file-size">{item.isDirectory ? '--' : (item.crc || '--')}</td>
              <td className="file-size">{item.isDirectory ? '--' : formatSize(item.size)}</td>
              <td className="file-size">
                {item.isDirectory ? '--' : formatSize(item.compressedSize)}
              </td>
              <td className="file-size">{formatDate(item.modified)}</td>
              <td className="file-size">{item.isDirectory ? '--' : formatRatio(item.ratio)}</td>
            </tr>
          ))}
          {displayedItems.length === 0 && (
            <tr>
              <td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                No items to display
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Context menu */}
      {contextMenu && (
        <div
          ref={contextRef}
          className="context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <div
            className="context-menu-item"
            onClick={() => {
              const selectedPaths = displayedItems
                .filter((item) => selectedItems.has(item.id))
                .map((item) => item.path)
                .join('\n');
              void navigator.clipboard.writeText(selectedPaths);
              setContextMenu(null);
            }}
          >
            {'\u2398'} Copy Path
          </div>
          <div
            className="context-menu-item"
            onClick={() => {
              setDialog('extractDialog', true);
              setContextMenu(null);
            }}
          >
            {'\u2B07'} Extract
          </div>
          <div
            className="context-menu-item"
            onClick={() => {
              if (archiveURL) {
                window.api.viewFile(archiveURL, contextMenu.item.path).catch(reportViewError);
              }
              setContextMenu(null);
            }}
          >
            {'\uD83D\uDC41'} View
          </div>
          <div className="context-menu-divider" />
          {archiveURL && (
            <>
              <div
                className="context-menu-item"
                onClick={() => {
                  window.api.showItemInFolder(archiveURL);
                  setContextMenu(null);
                }}
              >
                {'\uD83D\uDCC2'} Reveal Archive
              </div>
              <div
                className="context-menu-item"
                onClick={() => {
                  void window.api.openInTerminal(archiveURL);
                  setContextMenu(null);
                }}
              >
                {'\u2328'} Open in Terminal
              </div>
              <div className="context-menu-divider" />
            </>
          )}
          <div
            className="context-menu-item"
            onClick={() => {
              selectAll();
              setContextMenu(null);
            }}
          >
            {'\u2611'} Select All
          </div>
          <div
            className="context-menu-item"
            onClick={() => {
              useArchive.getState().deleteSelected();
              setContextMenu(null);
            }}
          >
            {'\u2716'} Delete
          </div>
        </div>
      )}
    </div>
  );
};
