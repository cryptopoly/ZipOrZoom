import React from 'react';
import { useArchive } from '../../hooks/useArchive';
import { Dialog } from '../Dialog';

/** Destructive-action confirmation driven by useArchive.requestConfirm(). */
export const ConfirmDialog: React.FC = () => {
  const request = useArchive((s) => s.confirmRequest);
  const resolveConfirm = useArchive((s) => s.resolveConfirm);

  if (!request) return null;

  const cancel = () => resolveConfirm(false);

  return (
    <Dialog
      title={request.title}
      onClose={cancel}
      role="alertdialog"
      describedBy="confirm-dialog-message"
      closeLabel="Cancel"
    >
      <div className="dialog-body">
        <p id="confirm-dialog-message" style={{ margin: 0 }}>{request.message}</p>
      </div>
      <div className="dialog-footer">
        <button className="btn" onClick={cancel} autoFocus>Cancel</button>
        <button className={`btn ${request.destructive === false ? 'btn-primary' : 'btn-danger'}`} onClick={() => resolveConfirm(true)}>
          {request.confirmLabel}
        </button>
      </div>
    </Dialog>
  );
};
