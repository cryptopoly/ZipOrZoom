import React, { useState } from 'react';
import { useArchive } from '../../hooks/useArchive';

type SplitUnit = 'KB' | 'MB' | 'GB';

export const SplitArchiveDialog: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const splitSourcePath = useArchive((s) => s.splitSourcePath);
  const setDialog = useArchive((s) => s.setDialog);

  const [splitSize, setSplitSize] = useState('10');
  const [splitUnit, setSplitUnit] = useState<SplitUnit>('MB');
  const [isSplitting, setIsSplitting] = useState(false);
  const [partPaths, setPartPaths] = useState<string[]>([]);
  const [error, setError] = useState('');

  const sourcePath = splitSourcePath ?? archiveURL ?? '';

  const close = () => setDialog('splitDialog', false);

  const handleSplit = async () => {
    const chunkSizeBytes = parseSplitSize(splitSize, splitUnit);
    if (!sourcePath) {
      setError('No archive selected.');
      return;
    }
    if (!chunkSizeBytes) {
      setError('Enter a valid split size greater than zero.');
      return;
    }

    setIsSplitting(true);
    setError('');
    setPartPaths([]);

    try {
      const parts = await window.api.splitArchive(sourcePath, chunkSizeBytes);
      setPartPaths(parts);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Split failed.');
    } finally {
      setIsSplitting(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog split-archive-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Split Archive</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="split-archive-source">{basename(sourcePath) || 'No archive selected.'}</div>

          <div className="create-inline-row split-archive-controls">
            <span className="form-label">Volume Size</span>
            <input
              type="number"
              min={1}
              className="form-input"
              value={splitSize}
              onChange={(event) => setSplitSize(event.target.value)}
            />
            <select
              className="form-input split-archive-unit"
              value={splitUnit}
              onChange={(event) => setSplitUnit(event.target.value as SplitUnit)}
            >
              <option value="KB">KB</option>
              <option value="MB">MB</option>
              <option value="GB">GB</option>
            </select>
          </div>

          {error && <div className="create-error">{error}</div>}

          {isSplitting && (
            <div className="text-muted">Splitting archive...</div>
          )}

          {partPaths.length > 0 && (
            <div className="split-archive-result">
              <div className="recompression-result-title">Created {partPaths.length} part(s)</div>
              <div className="output-box split-archive-parts">
                {partPaths.map((partPath) => (
                  <div key={partPath}>{basename(partPath)}</div>
                ))}
              </div>
              <div className="recompression-result-actions mt-12">
                <button className="btn btn-small" onClick={() => window.api.showItemInFolder(partPaths[0])}>
                  Show Parts
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
          <button
            className="btn btn-primary"
            onClick={() => void handleSplit()}
            disabled={isSplitting || !sourcePath}
          >
            {isSplitting ? 'Splitting...' : 'Split'}
          </button>
        </div>
      </div>
    </div>
  );
};

function parseSplitSize(value: string, unit: SplitUnit): number | null {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return null;
  }

  switch (unit) {
    case 'KB':
      return Math.round(numericValue * 1024);
    case 'MB':
      return Math.round(numericValue * 1_048_576);
    case 'GB':
      return Math.round(numericValue * 1_073_741_824);
    default:
      return null;
  }
}

function basename(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? filePath;
}
