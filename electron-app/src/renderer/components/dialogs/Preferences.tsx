import React, { useState, useEffect, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { Preferences as PreferencesType } from '../../types';

const defaultPrefs: PreferencesType = {
  defaultFormat: 'zip',
  compressionLevel: 6,
  showHiddenFiles: true,
  extractToSubfolder: true,
  overwriteExisting: false,
  confirmBeforeOverwrite: true,
  deleteArchiveAfterExtraction: false,
  preservePermissions: true,
  openAfterExtract: true,
  updateServerURL: 'http://localhost:4040',
  autoCheckUpdates: true,
  theme: 'dark',
};

export const Preferences: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const loadPreferencesSnapshot = useArchive((s) => s.loadPreferencesSnapshot);
  const applyTheme = useArchive((s) => s.setTheme);

  const [prefs, setPrefs] = useState<PreferencesType>(defaultPrefs);
  const [isLoading, setIsLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [platform, setPlatform] = useState('unknown');
  const [toolStatus, setToolStatus] = useState<Record<string, { installed: boolean; version?: string; path?: string }>>({});
  const [installingTool, setInstallingTool] = useState<string | null>(null);
  const [toolMessage, setToolMessage] = useState<string | null>(null);
  const [associationMessage, setAssociationMessage] = useState<string | null>(null);
  const [isSettingDefaultApp, setIsSettingDefaultApp] = useState(false);

  useEffect(() => {
    Promise.all([
      window.api.getPreferences().catch(() => defaultPrefs),
      window.api.getToolStatus().catch(() => ({})),
      window.api.getPlatform().catch(() => 'unknown'),
    ]).then(([p, tools, platformName]) => {
      setPrefs({ ...defaultPrefs, ...p });
      setToolStatus(tools);
      setPlatform(platformName);
      setIsLoading(false);
    });
  }, []);

  const updatePref = useCallback(<K extends keyof PreferencesType>(key: K, value: PreferencesType[K]) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }, []);

  const handleSave = useCallback(async () => {
    await window.api.savePreferences(prefs);
    loadPreferencesSnapshot(prefs);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }, [loadPreferencesSnapshot, prefs]);

  const handleThemeChange = useCallback((theme: 'dark' | 'light') => {
    setPrefs((prev) => ({ ...prev, theme }));
    void applyTheme(theme);
  }, [applyTheme]);

  const handleInstallTool = useCallback(async (toolName: string) => {
    setInstallingTool(toolName);
    setToolMessage(null);
    try {
      const result = await window.api.installTool(toolName);
      setToolStatus(result.status);
      setToolMessage(result.message);
    } catch (error) {
      setToolMessage(error instanceof Error ? error.message : `Failed to install ${toolName}.`);
    } finally {
      setInstallingTool(null);
    }
  }, []);

  const handleSetDefaultArchiveHandler = useCallback(async () => {
    setIsSettingDefaultApp(true);
    setAssociationMessage(null);
    try {
      const result = await window.api.setAsDefaultArchiveHandler();
      setAssociationMessage(result.message);
    } catch (error) {
      setAssociationMessage(error instanceof Error ? error.message : 'Failed to update archive associations.');
    } finally {
      setIsSettingDefaultApp(false);
    }
  }, []);

  const close = () => setDialog('preferences', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Preferences</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
              Loading...
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Appearance */}
              <fieldset style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 12 }}>
                <legend style={{ fontSize: 12, fontWeight: 600, padding: '0 4px' }}>Appearance</legend>
                <div className="form-group">
                  <label className="form-label">Theme</label>
                  <div className="theme-choice-row">
                    <button
                      type="button"
                      className={`theme-choice${prefs.theme === 'light' ? ' is-active' : ''}`}
                      onClick={() => handleThemeChange('light')}
                    >
                      <span className="theme-choice-swatch theme-choice-swatch-light" aria-hidden="true" />
                      <span>Light</span>
                    </button>
                    <button
                      type="button"
                      className={`theme-choice${prefs.theme === 'dark' ? ' is-active' : ''}`}
                      onClick={() => handleThemeChange('dark')}
                    >
                      <span className="theme-choice-swatch theme-choice-swatch-dark" aria-hidden="true" />
                      <span>Dark</span>
                    </button>
                  </div>
                </div>
              </fieldset>

              {/* Compression Defaults */}
              <fieldset style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 12 }}>
                <legend style={{ fontSize: 12, fontWeight: 600, padding: '0 4px' }}>Compression Defaults</legend>
                <div className="form-group">
                  <label className="form-label">Default Format</label>
                  <select
                    className="form-input"
                    value={prefs.defaultFormat}
                    onChange={(e) => updatePref('defaultFormat', e.target.value)}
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
                </div>
                <div className="form-group" style={{ marginTop: 8 }}>
                  <label className="form-label">Compression Level: {prefs.compressionLevel}</label>
                  <input
                    type="range"
                    min={0}
                    max={9}
                    value={prefs.compressionLevel}
                    onChange={(e) => updatePref('compressionLevel', Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)' }}>
                    <span>Store (0)</span>
                    <span>Normal (5)</span>
                    <span>Ultra (9)</span>
                  </div>
                </div>
              </fieldset>

              {/* Extraction */}
              <fieldset style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 12 }}>
                <legend style={{ fontSize: 12, fontWeight: 600, padding: '0 4px' }}>Extraction</legend>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 6 }}>
                  <input
                    type="checkbox"
                    checked={prefs.showHiddenFiles}
                    onChange={(e) => updatePref('showHiddenFiles', e.target.checked)}
                  />
                  Show hidden files in archive browser
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 6 }}>
                  <input
                    type="checkbox"
                    checked={prefs.extractToSubfolder}
                    onChange={(e) => updatePref('extractToSubfolder', e.target.checked)}
                  />
                  Extract to subfolder
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 6 }}>
                  <input
                    type="checkbox"
                    checked={prefs.overwriteExisting}
                    onChange={(e) => updatePref('overwriteExisting', e.target.checked)}
                  />
                  Overwrite existing files
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 6 }}>
                  <input
                    type="checkbox"
                    checked={prefs.confirmBeforeOverwrite}
                    onChange={(e) => updatePref('confirmBeforeOverwrite', e.target.checked)}
                  />
                  Confirm before overwriting files
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 6 }}>
                  <input
                    type="checkbox"
                    checked={prefs.preservePermissions}
                    onChange={(e) => updatePref('preservePermissions', e.target.checked)}
                  />
                  Preserve original permissions when possible
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 6 }}>
                  <input
                    type="checkbox"
                    checked={prefs.deleteArchiveAfterExtraction}
                    onChange={(e) => updatePref('deleteArchiveAfterExtraction', e.target.checked)}
                  />
                  Delete archive after successful extraction
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={prefs.openAfterExtract}
                    onChange={(e) => updatePref('openAfterExtract', e.target.checked)}
                  />
                  Open folder after extraction
                </label>
              </fieldset>

              {/* Updates */}
              <fieldset style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 12 }}>
                <legend style={{ fontSize: 12, fontWeight: 600, padding: '0 4px' }}>Updates</legend>
                <div className="form-group">
                  <label className="form-label">Update Server URL</label>
                  <input
                    type="text"
                    className="form-input"
                    value={prefs.updateServerURL}
                    onChange={(e) => updatePref('updateServerURL', e.target.value)}
                    placeholder="http://localhost:4040"
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginTop: 8 }}>
                  <input
                    type="checkbox"
                    checked={prefs.autoCheckUpdates}
                    onChange={(e) => updatePref('autoCheckUpdates', e.target.checked)}
                  />
                  Check for updates automatically
                </label>
              </fieldset>

              {platform === 'darwin' && (
                <fieldset style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 12 }}>
                  <legend style={{ fontSize: 12, fontWeight: 600, padding: '0 4px' }}>File Associations</legend>
                  <div className="form-group">
                    <label className="form-label">Default Archive App</label>
                    <div className="text-muted" style={{ fontSize: 12, marginBottom: 10 }}>
                      Register ZipOrZoom as the default handler for the archive types this bundle advertises.
                    </div>
                    <button
                      className="btn btn-small"
                      onClick={() => void handleSetDefaultArchiveHandler()}
                      disabled={isSettingDefaultApp}
                    >
                      {isSettingDefaultApp ? 'Updating...' : 'Make ZipOrZoom Default'}
                    </button>
                    <div className="text-muted" style={{ fontSize: 11, marginTop: 8 }}>
                      If Finder keeps one type on another app, use Get Info &gt; Open With &gt; Change All… once for that type.
                    </div>
                    {associationMessage && (
                      <div className="text-muted" style={{ fontSize: 11, marginTop: 8 }}>
                        {associationMessage}
                      </div>
                    )}
                  </div>
                </fieldset>
              )}

              {/* CLI Tools */}
              <fieldset style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 12 }}>
                <legend style={{ fontSize: 12, fontWeight: 600, padding: '0 4px' }}>CLI Tools</legend>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {Object.entries(toolStatus).length === 0 ? (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Tool status unavailable</span>
                  ) : (
                    Object.entries(toolStatus).map(([name, info]) => (
                      <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 12 }}>{info.installed ? '\u2705' : '\u274C'}</span>
                          <span style={{ width: 72, fontWeight: 500 }}>{name}</span>
                          <span className="text-muted">{info.version || info.path || (info.installed ? 'installed' : 'not found')}</span>
                        </div>
                        {!info.installed && ['sevenZip', 'rar', 'unrar', 'zstd', 'brotli', 'lz4'].includes(name) && (
                          <button
                            className="btn btn-small"
                            onClick={() => void handleInstallTool(name)}
                            disabled={installingTool !== null}
                          >
                            {installingTool === name ? 'Installing...' : 'Install'}
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
                {toolMessage && (
                  <div className="text-muted" style={{ fontSize: 11, marginTop: 8 }}>
                    {toolMessage}
                  </div>
                )}
              </fieldset>
            </div>
          )}
        </div>

        <div className="dialog-footer">
          {saved && <span style={{ color: 'var(--success)', fontSize: 12, marginRight: 'auto' }}>Saved!</span>}
          <button className="btn" onClick={close}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSave}>Save</button>
        </div>
      </div>
    </div>
  );
};
