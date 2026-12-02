import { toErrorMessage } from '../../utils/appError';
import React, { useEffect, useState } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { ArchiveVersion, DiffResult } from '../../types';

export const RecentArchives: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const openArchive = useArchive((s) => s.openArchive);
  const setDialog = useArchive((s) => s.setDialog);

  const [archives, setArchives] = useState<string[]>([]);
  const [timeline, setTimeline] = useState<ArchiveVersion[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [comparison, setComparison] = useState<DiffResult | null>(null);
  const [comparisonTarget, setComparisonTarget] = useState('');
  const [comparisonError, setComparisonError] = useState('');
  const [isComparing, setIsComparing] = useState(false);

  useEffect(() => {
    window.api.getHistory().then(setArchives).catch(() => setArchives([]));
  }, []);

  useEffect(() => {
    if (!archiveURL) {
      setTimeline([]);
      setComparison(null);
      setComparisonTarget('');
      return;
    }

    setTimelineLoading(true);
    window.api.getHistoryTimeline(archiveURL)
      .then(setTimeline)
      .catch(() => setTimeline([]))
      .finally(() => setTimelineLoading(false));
  }, [archiveURL]);

  const close = () => setDialog('historyDialog', false);

  const removeItem = async (archivePath: string) => {
    const next = await window.api.removeHistoryItem(archivePath);
    setArchives(next);
  };

  const clearAll = async () => {
    const next = await window.api.clearHistory();
    setArchives(next);
  };

  const compareWithCurrent = async (versionPath: string) => {
    if (!archiveURL) return;
    setIsComparing(true);
    setComparisonError('');
    setComparisonTarget(versionPath);
    try {
      const next = await window.api.diffArchives(archiveURL, versionPath);
      setComparison(next);
    } catch (error) {
      setComparison(null);
      setComparisonError(toErrorMessage(error, 'Comparison failed'));
    } finally {
      setIsComparing(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide recent-archives-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>{archiveURL ? 'History & Timeline' : 'Recent Archives'}</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body recent-history-body">
          {archiveURL && (
            <section className="dashboard-section">
              <div className="dashboard-section-title">
                <span>{'\u23F2'}</span>
                <span>Version Timeline</span>
              </div>

              {timelineLoading ? (
                <div className="benchmark-empty">Loading timeline...</div>
              ) : timeline.length === 0 ? (
                <div className="benchmark-empty">No related versions found in this folder.</div>
              ) : (
                <div className="timeline-list">
                  {timeline.map((version) => (
                    <div key={version.id} className="timeline-row">
                      <div className="timeline-marker">
                        <span className={`timeline-dot ${version.isCurrentVersion ? 'is-current' : ''}`} />
                      </div>
                      <div className="timeline-main">
                        <div className="timeline-head">
                          <span className="timeline-name">{version.name}</span>
                          {version.isCurrentVersion && <span className="badge badge-info">Current</span>}
                        </div>
                        <div className="timeline-meta">
                          <span>{formatDate(version.createdAt)}</span>
                          <span>{formatSize(version.sizeBytes)}</span>
                          <span>{version.itemCount == null ? 'Item count unavailable' : `${version.itemCount} items`}</span>
                        </div>
                      </div>
                      <div className="timeline-actions">
                        <button className="btn btn-small" onClick={() => void openArchive(version.path)}>
                          Open
                        </button>
                        {!version.isCurrentVersion && (
                          <button
                            className="btn btn-small"
                            onClick={() => void compareWithCurrent(version.path)}
                            disabled={isComparing}
                          >
                            Compare
                          </button>
                        )}
                        <button className="btn btn-small" onClick={() => window.api.showItemInFolder(version.path)}>
                          Show
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {(comparison || comparisonError || isComparing) && (
                <div className="timeline-comparison">
                  <div className="timeline-comparison-title">
                    {isComparing ? 'Comparing versions...' : `Compared with ${basename(comparisonTarget)}`}
                  </div>
                  {comparison && (
                    <div className="timeline-comparison-summary">
                      <span className="badge badge-success">+ {comparison.added.length} added</span>
                      <span className="badge badge-danger">- {comparison.removed.length} removed</span>
                      <span className="badge badge-warning">~ {comparison.changed.length} changed</span>
                    </div>
                  )}
                  {comparison && comparison.added.length === 0 && comparison.removed.length === 0 && comparison.changed.length === 0 && (
                    <div className="text-muted">The compared archives are identical.</div>
                  )}
                  {comparison && comparison.added.length > 0 && (
                    <ComparisonSection
                      title="Added"
                      items={comparison.added.map((item) => `+ ${item}`)}
                      variant="diff-added"
                    />
                  )}
                  {comparison && comparison.removed.length > 0 && (
                    <ComparisonSection
                      title="Removed"
                      items={comparison.removed.map((item) => `- ${item}`)}
                      variant="diff-removed"
                    />
                  )}
                  {comparison && comparison.changed.length > 0 && (
                    <ComparisonSection
                      title="Changed"
                      items={comparison.changed.map((item) => `~ ${item.path} (${item.details})`)}
                      variant="diff-changed"
                    />
                  )}
                  {comparisonError && <div className="create-error">{comparisonError}</div>}
                </div>
              )}
            </section>
          )}

          <section className="dashboard-section">
            <div className="dashboard-section-title">
              <span>{'\uD83D\uDCE6'}</span>
              <span>Recent Archives</span>
            </div>

            {archives.length === 0 ? (
              <div className="benchmark-empty">No recent archives yet.</div>
            ) : (
              <div className="dashboard-list">
                {archives.map((archivePath) => (
                  <div key={archivePath} className="recent-archive-row">
                    <button
                      className="dashboard-list-row recent-archive-open"
                      onClick={() => {
                        void openArchive(archivePath);
                        close();
                      }}
                    >
                      <span className="dashboard-list-icon">{'\uD83D\uDCE6'}</span>
                      <span className="dashboard-list-main">
                        <span className="dashboard-list-title">{basename(archivePath)}</span>
                        <span className="dashboard-list-subtitle">{dirname(archivePath)}</span>
                      </span>
                    </button>
                    <div className="recent-archive-actions">
                      <button className="btn btn-small" onClick={() => window.api.showItemInFolder(archivePath)}>
                        Show
                      </button>
                      <button className="btn btn-small" onClick={() => void removeItem(archivePath)}>
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
          <button className="btn" onClick={() => void clearAll()} disabled={archives.length === 0}>
            Clear History
          </button>
        </div>
      </div>
    </div>
  );
};

function basename(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? filePath;
}

function dirname(filePath: string): string {
  const isWindowsPath = /^[A-Za-z]:[\\/]/.test(filePath);
  const separator = isWindowsPath || filePath.includes('\\') ? '\\' : '/';
  const normalized = separator === '\\'
    ? filePath.replace(/\//g, '\\')
    : filePath.replace(/\\/g, '/');
  const trimmed = normalized.replace(separator === '\\' ? /\\+$/ : /\/+$/, '');
  const lastSeparator = trimmed.lastIndexOf(separator);

  if (lastSeparator < 0) return filePath;
  if (separator === '/' && lastSeparator === 0) return '/';
  if (isWindowsPath && lastSeparator <= 2) return trimmed.slice(0, lastSeparator + 1);
  return trimmed.slice(0, lastSeparator);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

const ComparisonSection: React.FC<{
  title: string;
  items: string[];
  variant: 'diff-added' | 'diff-removed' | 'diff-changed';
}> = ({ title, items, variant }) => (
  <div className="timeline-comparison-section">
    <div className={`timeline-comparison-subtitle ${variant}`}>{title}</div>
    <div className="output-box timeline-comparison-box">
      {items.map((item) => (
        <div key={item} className={variant}>{item}</div>
      ))}
    </div>
  </div>
);
