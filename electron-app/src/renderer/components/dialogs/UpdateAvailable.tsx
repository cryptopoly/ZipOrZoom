import React, { useState, useEffect, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { UpdateStatus } from '../../types';

export const UpdateAvailable: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const [status, setStatus] = useState<UpdateStatus>({ state: 'checking' });
  const [currentVersion, setCurrentVersion] = useState('');

  useEffect(() => {
    window.api.getAppVersion().then(setCurrentVersion).catch(() => {});
    const cleanup = window.api.onUpdateStatus(setStatus);

    window.api.getUpdateStatus()
      .then((current) => {
        // Keep an update that is already found, downloading or ready; otherwise check now.
        if (current.state === 'available' || current.state === 'downloading'
          || current.state === 'downloaded' || current.state === 'unsupported') {
          setStatus(current);
          return;
        }
        return window.api.checkForUpdates().then(setStatus);
      })
      .catch((err) => setStatus({ state: 'error', message: err?.message || 'Failed to check for updates' }));

    return cleanup;
  }, []);

  const handleCheck = useCallback(() => {
    setStatus({ state: 'checking' });
    window.api.checkForUpdates()
      .then(setStatus)
      .catch((err) => setStatus({ state: 'error', message: err?.message || 'Failed to check for updates' }));
  }, []);

  const handleDownload = useCallback(() => {
    setStatus((prev) => ({ ...prev, state: 'downloading', percent: 0 }));
    window.api.downloadUpdate()
      .then(setStatus)
      .catch((err) => setStatus({ state: 'error', message: err?.message || 'Download failed' }));
  }, []);

  const handleInstall = useCallback(() => {
    window.api.installUpdate()
      .catch((err) => setStatus({ state: 'error', message: err?.message || 'Install failed' }));
  }, []);

  const close = () => setDialog('updateDialog', false);
  const percent = status.percent ?? 0;
  const hasUpdate = status.state === 'available' || status.state === 'downloading' || status.state === 'downloaded';

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Software Update</span>
          <button className="close-btn" onClick={close}>{'✕'}</button>
        </div>

        <div className="dialog-body">
          {status.state === 'checking' || status.state === 'idle' ? (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>{'\u{1F50D}'}</div>
              Checking for updates...
            </div>
          ) : status.state === 'unsupported' ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 13 }}>{status.message}</div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                Current version: {currentVersion}
              </div>
            </div>
          ) : status.state === 'error' ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>{'⚠️'}</div>
              <div style={{ color: 'var(--error)', fontSize: 13 }}>{status.message}</div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 8 }}>
                Could not complete the update. Check your connection and try again.
              </div>
            </div>
          ) : status.state === 'not-available' ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>{'✅'}</div>
              <div style={{ fontSize: 13 }}>You're up to date!</div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                Current version: {currentVersion}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  Version {status.version} Available
                </div>
                <div className="text-muted" style={{ fontSize: 11 }}>
                  Current: {currentVersion}
                </div>
              </div>

              {status.releaseNotes && (
                <div className="output-box" style={{ maxHeight: 150, fontSize: 12, whiteSpace: 'pre-wrap' }}>
                  <div style={{ fontWeight: 500, marginBottom: 4 }}>Release Notes:</div>
                  {status.releaseNotes}
                </div>
              )}

              {status.state === 'downloading' && (
                <div>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${percent}%` }} />
                  </div>
                  <div className="text-muted" style={{ fontSize: 11, textAlign: 'center', marginTop: 4 }}>
                    Downloading... {percent.toFixed(0)}%
                  </div>
                </div>
              )}

              {status.state === 'downloaded' && (
                <div style={{ fontSize: 12, textAlign: 'center' }}>
                  Update downloaded, restart to install.
                  <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                    If you restart later, it installs when you next quit ZipOrZoom.
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>
            {hasUpdate ? 'Later' : 'Close'}
          </button>
          {status.state === 'error' && (
            <button className="btn btn-primary" onClick={handleCheck}>
              Try Again
            </button>
          )}
          {status.state === 'available' && (
            <button className="btn btn-primary" onClick={handleDownload}>
              Download Update
            </button>
          )}
          {status.state === 'downloaded' && (
            <button className="btn btn-primary" onClick={handleInstall}>
              Restart to Install
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
