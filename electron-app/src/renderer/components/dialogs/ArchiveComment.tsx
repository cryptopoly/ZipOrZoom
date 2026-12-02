import React from 'react';
import { useArchive } from '../../hooks/useArchive';
import { Dialog } from '../Dialog';

export const ArchiveComment: React.FC = () => {
  const archiveInfo = useArchive((s) => s.archiveInfo);
  const setDialog = useArchive((s) => s.setDialog);

  const close = () => setDialog('commentDialog', false);

  if (!archiveInfo) {
    return null;
  }

  const archiveName = basename(archiveInfo.path);
  const comment = archiveInfo.comment ?? '';

  return (
    <Dialog title="Archive Comment" onClose={close} className="archive-comment-dialog">
      <div className="dialog-body">
        <div className="archive-comment-name">{archiveName}</div>
        <textarea
          className="archive-comment-editor"
          value={comment}
          readOnly
          spellCheck={false}
        />
        {!comment && (
          <div className="text-muted mt-12">No comment embedded in this archive.</div>
        )}
      </div>

      <div className="dialog-footer">
        <button className="btn" onClick={close}>Close</button>
      </div>
    </Dialog>
  );
};

function basename(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? filePath;
}
