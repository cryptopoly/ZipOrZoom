import { toErrorMessage } from '../../utils/appError';
import React, { useState, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { BatchItem } from '../../types';

type OperationType = 'test' | 'extract' | 'delete';

const OPERATION_LABELS: Record<OperationType, string> = {
  test: 'Test Integrity',
  extract: 'Extract All',
  delete: 'Delete Archives',
};

export const BatchOperations: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const [operation, setOperation] = useState<OperationType>('test');
  const [archives, setArchives] = useState<BatchItem[]>([]);
  const [destination, setDestination] = useState('');
  const [isRunning, setIsRunning] = useState(false);

  const handleAddArchives = useCallback(async () => {
    const selected = await window.api.selectFiles([
      { name: 'Archives', extensions: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'] },
    ]);
    if (selected.length > 0) {
      const newItems: BatchItem[] = selected
        .filter((p) => !archives.some((a) => a.path === p))
        .map((p) => ({
          path: p,
          name: p.split('/').pop() || p,
          status: 'pending' as const,
        }));
      setArchives((prev) => [...prev, ...newItems]);
    }
  }, [archives]);

  const handleSelectDestination = useCallback(async () => {
    const folder = await window.api.selectFolder();
    if (folder) setDestination(folder);
  }, []);

  const handleRemoveArchive = useCallback((path: string) => {
    setArchives((prev) => prev.filter((a) => a.path !== path));
  }, []);

  const handleStart = useCallback(async () => {
    if (archives.length === 0) return;
    if (operation === 'extract' && !destination) return;

    setIsRunning(true);

    // Process one at a time, updating status
    for (let i = 0; i < archives.length; i++) {
      setArchives((prev) =>
        prev.map((a, idx) => (idx === i ? { ...a, status: 'running' } : a))
      );

      try {
        await window.api.batchOperation(
          operation,
          [archives[i].path],
          operation === 'extract' ? destination : undefined
        );
        setArchives((prev) =>
          prev.map((a, idx) => (idx === i ? { ...a, status: 'success' } : a))
        );
      } catch (err: any) {
        setArchives((prev) =>
          prev.map((a, idx) =>
            idx === i ? { ...a, status: 'error', message: toErrorMessage(err, 'Failed') } : a
          )
        );
      }
    }

    setIsRunning(false);
  }, [archives, operation, destination]);

  const statusIcon = (status: BatchItem['status']) => {
    switch (status) {
      case 'pending': return '\u23F3';
      case 'running': return '\u25B6';
      case 'success': return '\u2713';
      case 'error': return '\u2717';
    }
  };

  const close = () => setDialog('batchDialog', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Batch Operations</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="form-group">
            <span className="form-label">Operation</span>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              {(Object.keys(OPERATION_LABELS) as OperationType[]).map((op) => (
                <button
                  key={op}
                  className={`btn btn-small ${operation === op ? 'btn-primary' : ''}`}
                  onClick={() => setOperation(op)}
                  disabled={isRunning}
                >
                  {OPERATION_LABELS[op]}
                </button>
              ))}
            </div>
          </div>

          {operation === 'extract' && (
            <div className="form-group">
              <span className="form-label">Destination</span>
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
          )}

          <div className="form-group">
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <span className="form-label">Archives ({archives.length})</span>
              <button
                className="btn btn-small"
                onClick={handleAddArchives}
                disabled={isRunning}
              >
                + Add Archives
              </button>
            </div>
            <div className="file-items" style={{ maxHeight: 250 }}>
              {archives.length === 0 && (
                <div style={{ padding: 12, textAlign: 'center', color: 'var(--text-muted)' }}>
                  No archives added
                </div>
              )}
              {archives.map((a) => (
                <div key={a.path} className="file-item">
                  <span style={{ marginRight: 8, flexShrink: 0 }}>
                    {statusIcon(a.status)}
                  </span>
                  <span className="truncate flex-1">{a.name}</span>
                  {a.message && (
                    <span style={{ color: 'var(--danger)', fontSize: 11, marginRight: 8 }}>
                      {a.message}
                    </span>
                  )}
                  {!isRunning && (
                    <button
                      className="remove-btn"
                      onClick={() => handleRemoveArchive(a.path)}
                    >
                      {'\u2715'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close} disabled={isRunning}>Close</button>
          <button
            className="btn btn-primary"
            onClick={handleStart}
            disabled={isRunning || archives.length === 0 || (operation === 'extract' && !destination)}
          >
            {isRunning ? 'Running...' : 'Start'}
          </button>
        </div>
      </div>
    </div>
  );
};
