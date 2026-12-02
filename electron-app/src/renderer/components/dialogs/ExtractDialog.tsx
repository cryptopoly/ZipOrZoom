import React, { useState, useCallback } from 'react';
import { useArchive, toErrorMessage } from '../../hooks/useArchive';
import { Dialog } from '../Dialog';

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
  // -1 = indeterminate (tool reports no percentage)
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);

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
    setStatus('');
    setSkipped([]);
    setProgress(0);
    const prefs = await window.api.getPreferences().catch(() => null);
    if (prefs?.overwriteExisting && prefs.confirmBeforeOverwrite) {
      const confirmed = await useArchive.getState().requestConfirm({
        title: 'Overwrite files?',
        message: 'Files in the destination with the same names will be replaced.',
        confirmLabel: 'Overwrite',
      });
      if (!confirmed) {
        return;
      }
    }
    const cleanup = window.api.onProgress(({ percent, message }) => {
      setProgress(percent);
      setStatus(message);
    });

    setIsExtracting(true);
    try {
      const result = mode === 'selected' && selectedItems.size > 0
        ? await extractSelected(destination)
        : await extractAll(destination);
      setProgress(100);
      setSkipped(result.skipped);
      setStatus(result.skipped.length > 0 ? 'Extraction complete, with files kept' : 'Extraction complete!');
    } catch (err: unknown) {
      setProgress(0);
      setStatus('');
      setError(toErrorMessage(err, 'Extraction failed'));
    } finally {
      setIsExtracting(false);
      cleanup();
    }
  }, [destination, mode, selectedItems, extractAll, extractSelected]);

  const close = () => setDialog('extractDialog', false);

  // While extracting, Cancel stops the running tool (main kills the process tree).
  const cancel = () => {
    if (isExtracting) {
      void window.api.cancelOperation();
      return;
    }
    close();
  };

  return (
    <Dialog title="Extract Archive" onClose={cancel} closeOnOverlay={!isExtracting}>
      <div className="dialog-body">
        <div className="form-group">
          <label className="form-label" htmlFor="extract-destination-folder">Destination Folder</label>
          <div className="form-row">
            <input id="extract-destination-folder"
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
          <span className="form-label" id="extract-extract-mode">Extract Mode</span>
          <div role="group" aria-labelledby="extract-extract-mode" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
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

        {(progress !== 0 || status) && (
          <div className="form-group mt-8">
            <div className="progress-bar" role="progressbar" aria-valuenow={progress >= 0 ? progress : undefined}>
              {progress < 0 ? (
                <div className="progress-fill indeterminate" />
              ) : (
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              )}
            </div>
            {status && (
              <span className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                {status}
              </span>
            )}
          </div>
        )}

        {skipped.length > 0 && (
          <div className="dialog-warning" role="status">
            <div>
              {skipped.length} file{skipped.length === 1 ? '' : 's'} already existed and{' '}
              {skipped.length === 1 ? 'was' : 'were'} not overwritten:
            </div>
            <ul className="dialog-warning-list">
              {skipped.slice(0, 20).map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
            {skipped.length > 20 && <div>and {skipped.length - 20} more</div>}
          </div>
        )}

        {error && (
          <div className="dialog-error" role="alert">{error}</div>
        )}
      </div>

      <div className="dialog-footer">
        <button className="btn" onClick={cancel}>Cancel</button>
        <button
          className="btn btn-primary"
          onClick={handleExtract}
          disabled={isLoading || isExtracting || !destination}
        >
          {isExtracting ? 'Extracting...' : 'Extract'}
        </button>
      </div>
    </Dialog>
  );
};
