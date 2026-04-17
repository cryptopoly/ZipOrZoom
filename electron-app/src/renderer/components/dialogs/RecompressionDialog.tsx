import React, { useEffect, useState } from 'react';
import { useArchive } from '../../hooks/useArchive';

type RecompressionFormat = 'zip' | 'tar.gz' | 'tar.bz2' | 'tar.xz' | '7z' | 'rar';

const FORMATS: Array<{ value: RecompressionFormat; label: string }> = [
  { value: 'zip', label: 'ZIP' },
  { value: 'tar.gz', label: 'TAR.GZ' },
  { value: 'tar.bz2', label: 'TAR.BZ2' },
  { value: 'tar.xz', label: 'TAR.XZ' },
  { value: '7z', label: '7Z' },
  { value: 'rar', label: 'RAR' },
];

export const RecompressionDialog: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const sourcePath = useArchive((s) => s.recompressionSourcePath);
  const openArchive = useArchive((s) => s.openArchive);
  const setDialog = useArchive((s) => s.setDialog);
  const setStatusMessage = useArchive((s) => s.setStatusMessage);

  const [selectedPath, setSelectedPath] = useState(sourcePath ?? archiveURL ?? '');
  const [format, setFormat] = useState<RecompressionFormat>('zip');
  const [level, setLevel] = useState(6);
  const [isRunning, setIsRunning] = useState(false);
  const [outputPath, setOutputPath] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setSelectedPath(sourcePath ?? archiveURL ?? '');
  }, [archiveURL, sourcePath]);

  const handleBrowse = async () => {
    const archivePath = await window.api.selectArchive();
    if (archivePath) {
      setSelectedPath(archivePath);
    }
  };

  const handleRecompress = async () => {
    if (!selectedPath) return;

    setIsRunning(true);
    setError('');
    setOutputPath('');
    setStatusMessage('Recompressing archive...');

    try {
      const nextPath = await window.api.rezip(selectedPath, format, level);
      setOutputPath(nextPath);
      setStatusMessage(`Created ${basename(nextPath)}`);
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : 'Recompression failed';
      setError(message);
      setStatusMessage(message);
    } finally {
      setIsRunning(false);
    }
  };

  const close = () => setDialog('recompressionDialog', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog recompression-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Recompress Archive</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="form-group">
            <span className="form-label">Source Archive</span>
            <div className="form-row">
              <input
                type="text"
                className="form-input flex-1"
                value={selectedPath}
                readOnly
                placeholder="Choose an archive to recompress..."
              />
              <button className="btn" onClick={() => void handleBrowse()}>Browse</button>
            </div>
          </div>

          <div className="create-archive-grid">
            <div className="form-group">
              <span className="form-label">Convert To</span>
              <select
                className="form-input"
                value={format}
                onChange={(event) => setFormat(event.target.value as RecompressionFormat)}
              >
                {FORMATS.map((entry) => (
                  <option key={entry.value} value={entry.value}>{entry.label}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <span className="form-label">Compression Level: {level}</span>
              <input
                type="range"
                min={0}
                max={9}
                value={level}
                onChange={(event) => setLevel(Number(event.target.value))}
              />
              <div className="create-archive-scale">
                <span>Store (0)</span>
                <span>Max (9)</span>
              </div>
            </div>
          </div>

          <div className="recompression-note">
            Extracts the source archive to a temporary folder, then rebuilds it in the selected target format.
          </div>

          {isRunning && (
            <div className="benchmark-running">Recompressing...</div>
          )}

          {outputPath && (
            <div className="recompression-result">
              <div className="recompression-result-title">Created {basename(outputPath)}</div>
              <div className="recompression-result-path">{outputPath}</div>
              <div className="recompression-result-actions">
                <button className="btn btn-small" onClick={() => void openArchive(outputPath)}>
                  Open Result
                </button>
                <button className="btn btn-small" onClick={() => window.api.showItemInFolder(outputPath)}>
                  Reveal
                </button>
              </div>
            </div>
          )}

          {error && <div className="create-error">{error}</div>}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
          <button
            className="btn btn-primary"
            onClick={() => void handleRecompress()}
            disabled={isRunning || !selectedPath}
          >
            {isRunning ? 'Recompressing...' : 'Recompress'}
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
