import React, { useState, useEffect } from 'react';
import { useArchive } from '../../hooks/useArchive';

export const TestArchive: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const testArchive = useArchive((s) => s.testArchive);
  const archiveURL = useArchive((s) => s.archiveURL);

  const [result, setResult] = useState<{ success: boolean; output: string } | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setIsTesting(true);
    testArchive().then((res) => {
      if (!cancelled) {
        setResult(res);
        setIsTesting(false);
      }
    });
    return () => { cancelled = true; };
  }, [testArchive]);

  const close = () => setDialog('testDialog', false);

  const archiveName = archiveURL?.split('/').pop() || 'Archive';

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Test Archive</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div style={{ marginBottom: 12 }}>
            <span className="text-muted">Testing: </span>
            <span className="text-mono">{archiveName}</span>
          </div>

          {isTesting && (
            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
              {'\u23F3'} Testing archive integrity...
            </div>
          )}

          {result && (
            <>
              <div style={{ marginBottom: 12 }}>
                {result.success ? (
                  <span className="badge badge-success">{'\u2713'} PASS</span>
                ) : (
                  <span className="badge badge-danger">{'\u2717'} FAIL</span>
                )}
              </div>

              <div className="form-group">
                <span className="form-label">Output</span>
                <div className="output-box">
                  {result.output || 'No output'}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
          {result && !result.success && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setResult(null);
                setIsTesting(true);
                testArchive().then(setResult).finally(() => setIsTesting(false));
              }}
            >
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
