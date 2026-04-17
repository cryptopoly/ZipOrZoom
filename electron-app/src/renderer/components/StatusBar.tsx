import React from 'react';
import { useArchive } from '../hooks/useArchive';

export const StatusBar: React.FC = () => {
  const archiveInfo = useArchive((s) => s.archiveInfo);
  const selectedItems = useArchive((s) => s.selectedItems);
  const displayedItems = useArchive((s) => s.displayedItems);
  const statusMessage = useArchive((s) => s.statusMessage);
  const isLoading = useArchive((s) => s.isLoading);

  const fileCount = displayedItems.filter((i) => !i.isDirectory).length;
  const folderCount = displayedItems.filter((i) => i.isDirectory).length;

  return (
    <div className="status-bar">
      {archiveInfo && (
        <>
          <span className="status-item">
            {fileCount} file{fileCount !== 1 ? 's' : ''}
          </span>
          <span className="status-item">
            {folderCount} folder{folderCount !== 1 ? 's' : ''}
          </span>
          {selectedItems.size > 0 && (
            <span className="status-item">
              {selectedItems.size} selected
            </span>
          )}
          <span className="status-item" style={{ color: 'var(--text-muted)' }}>
            {archiveInfo.format.toUpperCase()}
          </span>
        </>
      )}
      <span className="status-message">
        {isLoading && '\u23F3 '}
        {statusMessage}
      </span>
    </div>
  );
};
