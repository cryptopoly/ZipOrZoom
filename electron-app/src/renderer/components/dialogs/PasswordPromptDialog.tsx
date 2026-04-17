import React, { useState } from 'react';
import { useArchive } from '../../hooks/useArchive';

export const PasswordPromptDialog: React.FC = () => {
  const openArchive = useArchive((s) => s.openArchive);
  const dismissPasswordPrompt = useArchive((s) => s.dismissPasswordPrompt);
  const passwordPromptPath = useArchive((s) => s.passwordPromptPath);
  const passwordPromptMessage = useArchive((s) => s.passwordPromptMessage);

  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const close = () => dismissPasswordPrompt();

  const handleSubmit = async () => {
    if (!passwordPromptPath || !password) {
      return;
    }

    setIsSubmitting(true);
    try {
      await openArchive(passwordPromptPath, password);
      setPassword('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Archive Password</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="text-muted" style={{ margin: 0 }}>
            {passwordPromptMessage || 'Enter the password for this archive.'}
          </p>

          {passwordPromptPath && (
            <div className="output-box" style={{ fontSize: 11 }}>
              {passwordPromptPath}
            </div>
          )}

          <div className="form-group">
            <span className="form-label">Password</span>
            <input
              type="password"
              className="form-input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  void handleSubmit();
                }
              }}
              autoFocus
            />
          </div>
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Cancel</button>
          <button
            className="btn btn-primary"
            onClick={() => void handleSubmit()}
            disabled={!password || isSubmitting}
          >
            {isSubmitting ? 'Opening...' : 'Open Archive'}
          </button>
        </div>
      </div>
    </div>
  );
};
