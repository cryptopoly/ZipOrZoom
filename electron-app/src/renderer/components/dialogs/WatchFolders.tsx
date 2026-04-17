import React, { useState, useEffect, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { WatchRule, WatchActivity } from '../../types';

export const WatchFolders: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const [rules, setRules] = useState<WatchRule[]>([]);
  const [activity, setActivity] = useState<WatchActivity[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // New rule form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newFolder, setNewFolder] = useState('');
  const [newFormat, setNewFormat] = useState('zip');
  const [newLevel, setNewLevel] = useState(6);
  const [newDestination, setNewDestination] = useState('');

  useEffect(() => {
    Promise.all([
      window.api.getWatchRules(),
      window.api.getWatchActivity(),
    ]).then(([r, a]) => {
      setRules(r);
      setActivity(a);
      setIsLoading(false);
    });
  }, []);

  const handleToggleRule = useCallback(async (id: string, enabled: boolean) => {
    await window.api.toggleWatchRule(id, enabled);
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, enabled } : r)));
  }, []);

  const handleRemoveRule = useCallback(async (id: string) => {
    await window.api.removeWatchRule(id);
    setRules((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handleSelectFolder = useCallback(async () => {
    const folder = await window.api.selectFolder();
    if (folder) setNewFolder(folder);
  }, []);

  const handleSelectDestination = useCallback(async () => {
    const folder = await window.api.selectFolder();
    if (folder) setNewDestination(folder);
  }, []);

  const handleAddRule = useCallback(async () => {
    if (!newFolder || !newDestination) return;
    try {
      const rule = await window.api.addWatchRule({
        folder: newFolder,
        format: newFormat,
        compressionLevel: newLevel,
        destination: newDestination,
        enabled: true,
      });
      setRules((prev) => [...prev, rule]);
      setShowAddForm(false);
      setNewFolder('');
      setNewDestination('');
    } catch {
      // ignore
    }
  }, [newFolder, newFormat, newLevel, newDestination]);

  const close = () => setDialog('watchDialog', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Watch Folders</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
              Loading...
            </div>
          ) : (
            <>
              <div className="form-group">
                <div className="form-row" style={{ justifyContent: 'space-between' }}>
                  <span className="form-label">Watch Rules ({rules.length})</span>
                  <button
                    className="btn btn-small"
                    onClick={() => setShowAddForm(!showAddForm)}
                  >
                    {showAddForm ? 'Cancel' : '+ Add Rule'}
                  </button>
                </div>

                {showAddForm && (
                  <div style={{
                    background: 'var(--bg-tertiary)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: 12,
                    marginTop: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}>
                    <div className="form-row">
                      <input
                        type="text"
                        className="form-input flex-1"
                        value={newFolder}
                        readOnly
                        placeholder="Watch folder..."
                      />
                      <button className="btn btn-small" onClick={handleSelectFolder}>Browse</button>
                    </div>
                    <div className="form-row">
                      <select
                        className="form-input"
                        value={newFormat}
                        onChange={(e) => setNewFormat(e.target.value)}
                        style={{ width: 100 }}
                      >
                        <option value="zip">ZIP</option>
                        <option value="tar.gz">TAR.GZ</option>
                        <option value="7z">7Z</option>
                      </select>
                      <span className="text-muted" style={{ fontSize: 11 }}>Level:</span>
                      <input
                        type="number"
                        className="form-input"
                        min={0}
                        max={9}
                        value={newLevel}
                        onChange={(e) => setNewLevel(Number(e.target.value))}
                        style={{ width: 60 }}
                      />
                    </div>
                    <div className="form-row">
                      <input
                        type="text"
                        className="form-input flex-1"
                        value={newDestination}
                        readOnly
                        placeholder="Output destination..."
                      />
                      <button className="btn btn-small" onClick={handleSelectDestination}>Browse</button>
                    </div>
                    <button
                      className="btn btn-primary btn-small"
                      onClick={handleAddRule}
                      disabled={!newFolder || !newDestination}
                    >
                      Add Rule
                    </button>
                  </div>
                )}

                <div className="file-items" style={{ marginTop: 8, maxHeight: 200 }}>
                  {rules.length === 0 && (
                    <div style={{ padding: 12, textAlign: 'center', color: 'var(--text-muted)' }}>
                      No watch rules configured
                    </div>
                  )}
                  {rules.map((rule) => (
                    <div key={rule.id} className="file-item" style={{ alignItems: 'center' }}>
                      <label className="toggle" style={{ marginRight: 8 }}>
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) => handleToggleRule(rule.id, e.target.checked)}
                        />
                        <span className="toggle-slider" />
                      </label>
                      <div className="flex-1 truncate">
                        <div className="truncate" style={{ fontSize: 12 }}>
                          {rule.folder.split('/').pop()}
                        </div>
                        <div className="text-muted" style={{ fontSize: 10 }}>
                          {rule.format.toUpperCase()} (lvl {rule.compressionLevel}) &rarr;{' '}
                          {rule.destination.split('/').pop()}
                        </div>
                      </div>
                      <button
                        className="remove-btn"
                        onClick={() => handleRemoveRule(rule.id)}
                      >
                        {'\u2715'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="form-group mt-12">
                <span className="form-label">Recent Activity</span>
                <div className="output-box" style={{ maxHeight: 150 }}>
                  {activity.length === 0 && (
                    <span style={{ color: 'var(--text-muted)' }}>No recent activity</span>
                  )}
                  {activity.map((a, i) => (
                    <div key={i}>
                      <span className="text-muted">[{a.timestamp}]</span>{' '}
                      {a.action}: {a.file} - {a.result}
                    </div>
                  ))}
                </div>
              </div>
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
