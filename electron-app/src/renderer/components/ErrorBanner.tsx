import React from 'react';
import { useArchive } from '../hooks/useArchive';

/** Visible, dismissible banner for the store's last error (open, delete, view...). */
export const ErrorBanner: React.FC = () => {
  const error = useArchive((s) => s.error);
  const showPasswordPrompt = useArchive((s) => s.passwordPrompt !== null);
  const setError = useArchive((s) => s.setError);

  // The password prompt already explains password errors.
  if (!error || showPasswordPrompt) return null;

  return (
    <div className="error-banner" role="alert">
      <span className="error-banner-message">{error}</span>
      <button className="close-btn" onClick={() => setError(null)} aria-label="Dismiss error">
        {'✕'}
      </button>
    </div>
  );
};
