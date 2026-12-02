import React from 'react';
import { useArchive } from '../../hooks/useArchive';

/** Destructive-action confirmation driven by useArchive.requestConfirm(). */
export const ConfirmDialog: React.FC = () => {
  const request = useArchive((s) => s.confirmRequest);
  const resolveConfirm = useArchive((s) => s.resolveConfirm);

  if (!request) return null;

  const cancel = () => resolveConfirm(false);

  return (
    <div className="dialog-overlay" onClick={cancel}>
      <div
        className="dialog"
        role="alertdialog"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') cancel();
        }}
      >
        <div className="dialog-header">
          <span id="confirm-dialog-title">{request.title}</span>
          <button className="close-btn" onClick={cancel} aria-label="Cancel">{'✕'}</button>
        </div>
        <div className="dialog-body">
          <p id="confirm-dialog-message" style={{ margin: 0 }}>{request.message}</p>
        </div>
        <div className="dialog-footer">
          <button className="btn" onClick={cancel} autoFocus>Cancel</button>
          <button className="btn btn-danger" onClick={() => resolveConfirm(true)}>
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
