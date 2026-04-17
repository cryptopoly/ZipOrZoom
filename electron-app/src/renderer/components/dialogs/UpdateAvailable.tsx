import React, { useState, useEffect, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { UpdateInfo } from '../../types';

export const UpdateAvailable: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [currentVersion, setCurrentVersion] = useState('');

  useEffect(() => {
    window.api.getAppVersion().then(setCurrentVersion).catch(() => {});

    const cleanup = window.api.onUpdateProgress((progress) => {
      setDownloadProgress(progress.percent);
    });

    window.api.checkForUpdates()
      .then((info) => {
        setUpdateInfo(info);
        setIsChecking(false);
      })
      .catch((err) => {
        setError(err?.message || 'Failed to check for updates');
        setIsChecking(false);
      });

    return cleanup;
  }, []);

  const handleDownload = useCallback(async () => {
    if (!updateInfo) {
      return;
    }

    setIsDownloading(true);
    setError(null);
    try {
      await window.api.downloadUpdate(updateInfo);
      setDownloadProgress(100);
    } catch (err: any) {
      setError(err?.message || 'Download failed');
    } finally {
      setIsDownloading(false);
    }
  }, [updateInfo]);

  const handleInstall = useCallback(async () => {
    try {
      await window.api.installUpdate();
    } catch (err: any) {
      setError(err?.message || 'Install failed');
    }
  }, []);

  const close = () => setDialog('updateDialog', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Software Update</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          {isChecking ? (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>{'\u{1F50D}'}</div>
              Checking for updates...
            </div>
          ) : error && !updateInfo ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>{'\u26A0\uFE0F'}</div>
              <div style={{ color: 'var(--error)', fontSize: 13 }}>{error}</div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 8 }}>
                Could not reach the update server. Check your connection and try again.
              </div>
            </div>
          ) : !updateInfo ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>{'\u2705'}</div>
              <div style={{ fontSize: 13 }}>You're up to date!</div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                Current version: {currentVersion || '0.1'}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  Version {updateInfo.version} Available
                </div>
                <div className="text-muted" style={{ fontSize: 11 }}>
                  Current: {currentVersion || '0.1'}
                </div>
              </div>

              {updateInfo.releaseNotes && (
                <div className="output-box" style={{ maxHeight: 150, fontSize: 12 }}>
                  <div style={{ fontWeight: 500, marginBottom: 4 }}>Release Notes:</div>
                  {updateInfo.releaseNotes}
                </div>
              )}

              {isDownloading && (
                <div>
                  <div className="progress-bar">
                    <div
                      className="progress-fill"
                      style={{ width: `${downloadProgress}%` }}
                    />
                  </div>
                  <div className="text-muted" style={{ fontSize: 11, textAlign: 'center', marginTop: 4 }}>
                    {downloadProgress < 100
                      ? `Downloading... ${downloadProgress.toFixed(0)}%`
                      : 'Download complete. Ready to install.'}
                  </div>
                </div>
              )}

              {error && (
                <div style={{ color: 'var(--error)', fontSize: 12, textAlign: 'center' }}>
                  {error}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>
            {!updateInfo ? 'Close' : 'Later'}
          </button>
          {updateInfo && !isDownloading && downloadProgress < 100 && (
            <button className="btn btn-primary" onClick={handleDownload}>
              Download Update
            </button>
          )}
          {downloadProgress >= 100 && (
            <button className="btn btn-primary" onClick={handleInstall}>
              Install & Restart
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
