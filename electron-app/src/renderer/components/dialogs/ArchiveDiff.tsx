import { toErrorMessage } from '../../utils/appError';
import React, { useState, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { DiffResult } from '../../types';

export const ArchiveDiff: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const [leftPath, setLeftPath] = useState('');
  const [rightPath, setRightPath] = useState('');
  const [result, setResult] = useState<DiffResult | null>(null);
  const [isComparing, setIsComparing] = useState(false);
  const [error, setError] = useState('');

  const handleSelectLeft = useCallback(async () => {
    const path = await window.api.selectArchive();
    if (path) setLeftPath(path);
  }, []);

  const handleSelectRight = useCallback(async () => {
    const path = await window.api.selectArchive();
    if (path) setRightPath(path);
  }, []);

  const handleCompare = useCallback(async () => {
    if (!leftPath || !rightPath) {
      setError('Please select both archives');
      return;
    }
    setError('');
    setIsComparing(true);
    try {
      const res = await window.api.diffArchives(leftPath, rightPath);
      setResult(res);
    } catch (err: any) {
      setError(toErrorMessage(err, 'Comparison failed'));
    } finally {
      setIsComparing(false);
    }
  }, [leftPath, rightPath]);

  const close = () => setDialog('diffDialog', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Archive Diff</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="form-group">
            <span className="form-label">Left Archive</span>
            <div className="form-row">
              <input
                type="text"
                className="form-input flex-1"
                value={leftPath}
                readOnly
                placeholder="Select first archive..."
              />
              <button className="btn" onClick={handleSelectLeft}>Browse</button>
            </div>
          </div>

          <div className="form-group">
            <span className="form-label">Right Archive</span>
            <div className="form-row">
              <input
                type="text"
                className="form-input flex-1"
                value={rightPath}
                readOnly
                placeholder="Select second archive..."
              />
              <button className="btn" onClick={handleSelectRight}>Browse</button>
            </div>
          </div>

          {result && (
            <div className="mt-12">
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <span className="badge badge-success">
                  + {result.added.length} added
                </span>
                <span className="badge badge-danger">
                  - {result.removed.length} removed
                </span>
                <span className="badge badge-warning">
                  ~ {result.changed.length} changed
                </span>
              </div>

              {result.added.length > 0 && (
                <div className="form-group">
                  <span className="form-label diff-added">Added</span>
                  <div className="output-box" style={{ maxHeight: 150 }}>
                    {result.added.map((f) => (
                      <div key={f} className="diff-added">+ {f}</div>
                    ))}
                  </div>
                </div>
              )}

              {result.removed.length > 0 && (
                <div className="form-group">
                  <span className="form-label diff-removed">Removed</span>
                  <div className="output-box" style={{ maxHeight: 150 }}>
                    {result.removed.map((f) => (
                      <div key={f} className="diff-removed">- {f}</div>
                    ))}
                  </div>
                </div>
              )}

              {result.changed.length > 0 && (
                <div className="form-group">
                  <span className="form-label diff-changed">Changed</span>
                  <div className="output-box" style={{ maxHeight: 150 }}>
                    {result.changed.map((f) => (
                      <div key={f.path} className="diff-changed">
                        ~ {f.path} ({f.details})
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.added.length === 0 && result.removed.length === 0 && result.changed.length === 0 && (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                  Archives are identical
                </div>
              )}
            </div>
          )}

          {error && (
            <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 4 }}>{error}</div>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
          <button
            className="btn btn-primary"
            onClick={handleCompare}
            disabled={isComparing || !leftPath || !rightPath}
          >
            {isComparing ? 'Comparing...' : 'Compare'}
          </button>
        </div>
      </div>
    </div>
  );
};
