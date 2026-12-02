import React, { useEffect, useRef, useState } from 'react';
import { useArchive } from '../../hooks/useArchive';
import { Dialog } from '../Dialog';

export const PasswordPromptDialog: React.FC = () => {
  const prompt = useArchive((s) => s.passwordPrompt);
  const submitPassword = useArchive((s) => s.submitPassword);
  const cancelPasswordPrompt = useArchive((s) => s.cancelPasswordPrompt);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const promptError = prompt?.error;

  // After a wrong password, select it so typing replaces it.
  useEffect(() => {
    if (promptError) inputRef.current?.select();
  }, [promptError]);

  if (!prompt) return null;

  const close = () => cancelPasswordPrompt();

  const handleSubmit = () => {
    if (!password || prompt.busy) return;
    submitPassword(password);
  };

  return (
    <Dialog title="Archive Password" onClose={close}>
      <form
        className="dialog-body"
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        onSubmit={(event) => {
          event.preventDefault();
          handleSubmit();
        }}
      >
        <p className="text-muted" style={{ margin: 0 }}>
          This archive is password protected. Enter its password to continue.
        </p>

        <div className="output-box" style={{ fontSize: 11 }}>
          {prompt.path}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="password-prompt-input">Password</label>
          <div className="form-row">
            <input
              id="password-prompt-input"
              ref={inputRef}
              type={showPassword ? 'text' : 'password'}
              className="form-input flex-1"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={prompt.error ? true : undefined}
              aria-describedby={prompt.error ? 'password-prompt-error' : undefined}
              autoComplete="off"
              autoFocus
            />
            <button
              type="button"
              className="btn"
              aria-pressed={showPassword}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {prompt.error && (
          <div id="password-prompt-error" className="dialog-error" role="alert">{prompt.error}</div>
        )}
      </form>

      <div className="dialog-footer">
        <button className="btn" onClick={close}>Cancel</button>
        <button
          className="btn btn-primary"
          onClick={handleSubmit}
          disabled={!password || prompt.busy}
        >
          {prompt.busy ? 'Checking...' : 'Unlock'}
        </button>
      </div>
    </Dialog>
  );
};
