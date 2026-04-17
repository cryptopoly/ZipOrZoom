import React, { useState, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';

export const ExtractDialog: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const extractAll = useArchive((s) => s.extractAll);
  const extractSelected = useArchive((s) => s.extractSelected);
  const selectedItems = useArchive((s) => s.selectedItems);
  const isLoading = useArchive((s) => s.isLoading);

  const [destination, setDestination] = useState('');
  const [mode, setMode] = useState<'all' | 'selected'>(
    selectedItems.size > 0 ? 'selected' : 'all'
  );
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const handleSelectDestination = useCallback(async () => {
    const folder = await window.api.selectFolder();
    if (folder) setDestination(folder);
  }, []);

  const handleExtract = useCallback(async () => {
    if (!destination) {
      setError('Please select a destination folder');
      return;
    }

    setError('');
    const prefs = await window.api.getPreferences().catch(() => null);
    if (prefs?.overwriteExisting && prefs.confirmBeforeOverwrite) {
      const confirmed = window.confirm('Overwrite existing files in the extraction destination?');
      if (!confirmed) {
        return;
      }
    }
    const cleanup = window.api.onProgress(({ percent, message }) => {
      setProgress(percent);
      setStatus(message);
    });

    try {
      if (mode === 'selected' && selectedItems.size > 0) {
        await extractSelected(destination);
      } else {
        await extractAll(destination);
      }
      setStatus('Extraction complete!');
    } catch (err: any) {
      setError(err?.message || 'Extraction failed');
    } finally {
      cleanup();
    }
  }, [destination, mode, selectedItems, extractAll, extractSelected]);

  const close = () => setDialog('extractDialog', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Extract Archive</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="form-group">
            <span className="form-label">Destination Folder</span>
            <div className="form-row">
              <input
                type="text"
                className="form-input flex-1"
                value={destination}
                readOnly
                placeholder="Select destination..."
              />
              <button className="btn" onClick={handleSelectDestination}>Browse</button>
            </div>
          </div>

          <div className="form-group">
            <span className="form-label">Extract Mode</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
              <label>
                <input
                  type="radio"
                  name="extractMode"
                  checked={mode === 'all'}
                  onChange={() => setMode('all')}
                />
                Extract all files
              </label>
              <label>
                <input
                  type="radio"
                  name="extractMode"
                  checked={mode === 'selected'}
                  onChange={() => setMode('selected')}
                  disabled={selectedItems.size === 0}
                />
                Extract selected only ({selectedItems.size} item{selectedItems.size !== 1 ? 's' : ''})
              </label>
            </div>
          </div>

          {(progress > 0 || status) && (
            <div className="form-group mt-8">
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              {status && (
                <span className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                  {status}
                </span>
              )}
            </div>
          )}

          {error && (
            <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 4 }}>{error}</div>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Cancel</button>
          <button
            className="btn btn-primary"
            onClick={handleExtract}
            disabled={isLoading || !destination}
          >
            {isLoading ? 'Extracting...' : 'Extract'}
          </button>
        </div>
      </div>
    </div>
  );
};
