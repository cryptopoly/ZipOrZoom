import React, { useState } from 'react';
import { useArchive } from '../../hooks/useArchive';

export const ArchiveInfo: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const archiveInfo = useArchive((s) => s.archiveInfo);
  const openRepairDialog = useArchive((s) => s.openRepairDialog);
  const refreshArchive = useArchive((s) => s.refreshArchive);
  const setStatusMessage = useArchive((s) => s.setStatusMessage);

  const [actionError, setActionError] = useState('');
  const [isLocking, setIsLocking] = useState(false);

  const close = () => setDialog('archiveInfoDialog', false);

  if (!archiveInfo) {
    return null;
  }

  const format = archiveInfo.format.toLowerCase();
  const canRepair = format === 'zip';
  const canLock = format === 'rar';
  const canCreateSfx = format === 'zip';

  const handleLock = async () => {
    if (!canLock) return;
    if (!window.confirm('Locking a RAR archive is irreversible. Continue?')) {
      return;
    }

    setIsLocking(true);
    setActionError('');

    try {
      await window.api.lockArchive(archiveInfo.path);
      await refreshArchive();
      setStatusMessage('Archive locked');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to lock archive.');
    } finally {
      setIsLocking(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog archive-info-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Archive Information</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="archive-info-grid">
            <InfoRow label="Format" value={archiveInfo.format} />
            <InfoRow label="Path" value={archiveInfo.path} mono />
            <InfoRow label="Files" value={String(archiveInfo.totalFiles)} />
            <InfoRow label="Folders" value={String(archiveInfo.totalFolders)} />
            <InfoRow label="Uncompressed" value={formatSize(archiveInfo.totalSize)} />
            <InfoRow label="Compressed" value={formatSize(archiveInfo.compressedSize)} />
            <InfoRow label="Encrypted" value={archiveInfo.isEncrypted ? 'Yes' : 'No'} />
            <InfoRow
              label="Comment"
              value={archiveInfo.comment || 'No archive comment stored.'}
            />
          </div>

          <div className="archive-info-actions mt-12">
            <button
              className="btn btn-small"
              onClick={() => {
                close();
                setDialog('commentDialog', true);
              }}
            >
              Archive Comment
            </button>
            <button
              className="btn btn-small"
              onClick={() => {
                close();
                setDialog('historyDialog', true);
              }}
            >
              Open Timeline
            </button>
            {canRepair && (
              <button
                className="btn btn-small"
                onClick={() => {
                  close();
                  openRepairDialog(archiveInfo.path);
                }}
              >
                Repair Archive
              </button>
            )}
            {canCreateSfx && (
              <button
                className="btn btn-small"
                onClick={() => {
                  close();
                  setDialog('sfxDialog', true);
                }}
              >
                Create SFX
              </button>
            )}
            {canLock && (
              <button className="btn btn-small" onClick={() => void handleLock()} disabled={isLocking}>
                {isLocking ? 'Locking...' : 'Lock Archive'}
              </button>
            )}
            <button
              className="btn btn-small"
              onClick={() => {
                close();
                setDialog('splitDialog', true);
              }}
            >
              Split Archive
            </button>
            <button className="btn btn-small" onClick={() => window.api.showItemInFolder(archiveInfo.path)}>
              Show in Folder
            </button>
          </div>

          {actionError && (
            <div className="create-error mt-12">{actionError}</div>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
        </div>
      </div>
    </div>
  );
};

const InfoRow: React.FC<{ label: string; value: string; mono?: boolean }> = ({ label, value, mono }) => (
  <>
    <div className="archive-info-label">{label}</div>
    <div className={`archive-info-value ${mono ? 'is-mono' : ''}`}>{value}</div>
  </>
);

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
