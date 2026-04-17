import React, { useEffect, useState } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { HealthEntry } from '../../types';

export const HealthDashboard: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const openRecompressionDialog = useArchive((s) => s.openRecompressionDialog);
  const openRepairDialog = useArchive((s) => s.openRepairDialog);

  const [entries, setEntries] = useState<HealthEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    window.api.getHealthEntries()
      .then(setEntries)
      .catch(() => setEntries([]))
      .finally(() => setIsLoading(false));
  }, []);

  const handleCheckAll = async () => {
    setIsChecking(true);
    try {
      const results = await window.api.checkAllHealth();
      setEntries(results);
    } finally {
      setIsChecking(false);
    }
  };

  const handleCheckOne = async (path: string) => {
    const result = await window.api.checkHealth(path);
    setEntries((prev) => prev.map((entry) => (entry.path === path ? result : entry)));
  };

  const handleAddArchives = async () => {
    const files = await window.api.selectFiles([
      {
        name: 'Archives',
        extensions: ['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'rar', '7z', 'zst'],
      },
    ]);
    if (files.length === 0) return;
    const next = await window.api.addHealthEntries(files);
    setEntries(next);
  };

  const handleRemove = async (path: string) => {
    const next = await window.api.removeHealthEntry(path);
    setEntries(next);
  };

  const handleToggle = async (path: string, enabled: boolean) => {
    const next = await window.api.toggleHealthEntry(path, enabled);
    setEntries(next);
  };

  const close = () => setDialog('healthDialog', false);

  const okCount = entries.filter((entry) => entry.status === 'ok').length;
  const failCount = entries.filter((entry) => entry.status === 'failed').length;
  const uncheckedCount = entries.filter((entry) => entry.status === 'unchecked').length;

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide health-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Archive Health Dashboard</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          {isLoading ? (
            <div className="benchmark-empty">Loading health checks...</div>
          ) : (
            <>
              <div className="health-summary">
                <div className="health-counts">
                  <span>{'\u2705'} {okCount} OK</span>
                  <span>{'\u274C'} {failCount} Failed</span>
                  <span>{'\u2754'} {uncheckedCount} Unchecked</span>
                </div>
                <div className="health-toolbar">
                  <button className="btn btn-small" onClick={() => void handleAddArchives()}>
                    + Add Archive
                  </button>
                  <button
                    className="btn btn-primary btn-small"
                    onClick={() => void handleCheckAll()}
                    disabled={isChecking || entries.length === 0}
                  >
                    {isChecking ? 'Checking...' : 'Check All'}
                  </button>
                </div>
              </div>

              {entries.length === 0 ? (
                <div className="benchmark-empty">No archives monitored yet.</div>
              ) : (
                <div className="health-list">
                  {entries.map((entry) => (
                    <div key={entry.path} className="health-row">
                      <div className="health-icon">{statusIcon(entry.status)}</div>
                      <div className="health-main">
                        <div className="health-name">{entry.name}</div>
                        <div className="health-meta">
                          <span>{entry.lastChecked ? `Last checked ${formatDate(entry.lastChecked)}` : 'Never checked'}</span>
                          {entry.message && <span>{entry.message}</span>}
                        </div>
                      </div>
                      <label className="health-toggle">
                        <input
                          type="checkbox"
                          checked={entry.enabled}
                          onChange={(event) => void handleToggle(entry.path, event.target.checked)}
                        />
                        <span>Enabled</span>
                      </label>
                      <div className="health-actions">
                        <button className="btn btn-small" onClick={() => void handleCheckOne(entry.path)}>
                          Check
                        </button>
                        {entry.status === 'failed' && isRepairableArchive(entry.path) && (
                          <button
                            className="btn btn-small"
                            onClick={() => {
                              close();
                              openRepairDialog(entry.path);
                            }}
                          >
                            Repair
                          </button>
                        )}
                        {entry.status === 'failed' && (
                          <button
                            className="btn btn-small"
                            onClick={() => {
                              close();
                              openRecompressionDialog(entry.path);
                            }}
                          >
                            Recompress
                          </button>
                        )}
                        <button className="btn btn-small" onClick={() => window.api.showItemInFolder(entry.path)}>
                          Show
                        </button>
                        <button className="btn btn-small" onClick={() => void handleRemove(entry.path)}>
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
        </div>
      </div>
    </div>
  );
};

function statusIcon(status: HealthEntry['status']): string {
  switch (status) {
    case 'ok':
      return '\u2705';
    case 'failed':
      return '\u274C';
    default:
      return '\u2754';
  }
}

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isRepairableArchive(filePath: string): boolean {
  return /\.zip$/i.test(filePath);
}
