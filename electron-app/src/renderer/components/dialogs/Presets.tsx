import React, { useState, useEffect, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { Preset } from '../../types';

export const Presets: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const openCreateDialogWithDraft = useArchive((s) => s.openCreateDialogWithDraft);

  const [presets, setPresets] = useState<Preset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);

  // New preset form
  const [newName, setNewName] = useState('');
  const [newFormat, setNewFormat] = useState('zip');
  const [newLevel, setNewLevel] = useState(6);
  const [newPassword, setNewPassword] = useState(false);

  useEffect(() => {
    window.api.getPresets().then((p) => {
      setPresets(p);
      setIsLoading(false);
    }).catch(() => setIsLoading(false));
  }, []);

  const handleAdd = useCallback(async () => {
    if (!newName.trim()) return;
    try {
      const preset = await window.api.savePreset({
        name: newName.trim(),
        format: newFormat,
        compressionLevel: newLevel,
        password: newPassword,
      });
      setPresets((prev) => [...prev, preset]);
      setShowAddForm(false);
      setNewName('');
      setNewLevel(6);
      setNewPassword(false);
    } catch {
      // ignore
    }
  }, [newName, newFormat, newLevel, newPassword]);

  const handleDelete = useCallback(async (id: string) => {
    await window.api.deletePreset(id);
    setPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleApply = useCallback((preset: Preset) => {
    setDialog('presetsDialog', false);
    openCreateDialogWithDraft({
      format: preset.format,
      compressionLevel: preset.compressionLevel,
      splitSizeBytes: preset.splitSize,
    });
  }, [openCreateDialogWithDraft, setDialog]);

  const close = () => setDialog('presetsDialog', false);

  const formatLabel = (fmt: string) => fmt.toUpperCase();

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Compression Presets</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
              Loading...
            </div>
          ) : (
            <>
              <div className="form-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span className="form-label">Saved Presets ({presets.length})</span>
                <button
                  className="btn btn-small"
                  onClick={() => setShowAddForm(!showAddForm)}
                >
                  {showAddForm ? 'Cancel' : '+ New Preset'}
                </button>
              </div>

              {showAddForm && (
                <div style={{
                  background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  padding: 12,
                  marginBottom: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Preset name..."
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                  <div className="form-row">
                    <select
                      className="form-input"
                      value={newFormat}
                      onChange={(e) => setNewFormat(e.target.value)}
                      style={{ width: 110 }}
                    >
                      <option value="zip">ZIP</option>
                      <option value="7z">7Z</option>
                      <option value="tar.gz">TAR.GZ</option>
                      <option value="tar.bz2">TAR.BZ2</option>
                      <option value="tar.xz">TAR.XZ</option>
                      <option value="tar.zst">TAR.ZST</option>
                      <option value="tar.br">TAR.BR</option>
                      <option value="tar.lz4">TAR.LZ4</option>
                      <option value="rar">RAR</option>
                    </select>
                    <span className="text-muted" style={{ fontSize: 11 }}>Level:</span>
                    <input
                      type="range"
                      min={0}
                      max={9}
                      value={newLevel}
                      onChange={(e) => setNewLevel(Number(e.target.value))}
                      style={{ flex: 1 }}
                    />
                    <span style={{ fontSize: 12, width: 16, textAlign: 'center' }}>{newLevel}</span>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={newPassword}
                      onChange={(e) => setNewPassword(e.target.checked)}
                    />
                    Require password
                  </label>
                  <button
                    className="btn btn-primary btn-small"
                    onClick={handleAdd}
                    disabled={!newName.trim()}
                  >
                    Save Preset
                  </button>
                </div>
              )}

              <div className="file-items" style={{ maxHeight: 280 }}>
                {presets.length === 0 && (
                  <div style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                    No presets saved. Click "+ New Preset" to create one.
                  </div>
                )}
                {presets.map((preset) => (
                  <div key={preset.id} className="file-item" style={{ alignItems: 'center' }}>
                    <div className="flex-1">
                      <div style={{ fontSize: 12, fontWeight: 500 }}>{preset.name}</div>
                      <div className="text-muted" style={{ fontSize: 10 }}>
                        {formatLabel(preset.format)} &middot; Level {preset.compressionLevel}
                        {preset.password && ' \u00B7 Password'}
                        {preset.splitSize && ` \u00B7 Split ${(preset.splitSize / 1048576).toFixed(0)}MB`}
                      </div>
                    </div>
                    <button
                      className="btn btn-small"
                      onClick={() => handleApply(preset)}
                      style={{ marginRight: 4, fontSize: 10 }}
                    >
                      Use
                    </button>
                    <button className="remove-btn" onClick={() => handleDelete(preset.id)}>
                      {'\u2715'}
                    </button>
                  </div>
                ))}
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
