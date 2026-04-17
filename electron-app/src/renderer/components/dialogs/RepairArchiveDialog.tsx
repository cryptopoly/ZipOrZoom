import React, { useState } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { RepairArchiveResult } from '../../types';

export const RepairArchiveDialog: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const repairSourcePath = useArchive((s) => s.repairSourcePath);
  const openArchive = useArchive((s) => s.openArchive);
  const setDialog = useArchive((s) => s.setDialog);

  const [result, setResult] = useState<RepairArchiveResult | null>(null);
  const [isRepairing, setIsRepairing] = useState(false);
  const [error, setError] = useState('');

  const sourcePath = repairSourcePath ?? archiveURL ?? '';
  const canRepair = isRepairableArchive(sourcePath);

  const close = () => setDialog('repairDialog', false);

  const handleRepair = async () => {
    if (!sourcePath) {
      setError('No archive selected.');
      return;
    }
    if (!canRepair) {
      setError('Repair is currently supported for ZIP archives only.');
      return;
    }

    setIsRepairing(true);
    setError('');
    setResult(null);

    try {
      const next = await window.api.repairArchive(sourcePath);
      setResult(next);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Repair failed.');
    } finally {
      setIsRepairing(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog repair-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Repair Archive</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="recompression-note">
            ZIP repair creates a repaired copy beside the source archive. The original archive is left unchanged.
          </div>

          <div className="form-group">
            <span className="form-label">Source Archive</span>
            <div className="output-box">{sourcePath || 'No archive selected.'}</div>
          </div>

          {sourcePath && !canRepair && (
            <div className="create-error">Repair is currently supported for ZIP archives only.</div>
          )}

          {error && (
            <div className="create-error">{error}</div>
          )}

          {result && (
            <div className="repair-result">
              <div className="recompression-result-title">Repair Complete</div>
              <div className="recompression-result-path">{result.outputPath}</div>
              {result.output && (
                <div className="output-box">{result.output}</div>
              )}
              <div className="recompression-result-actions mt-12">
                <button className="btn btn-small" onClick={() => void openArchive(result.outputPath)}>
                  Open Repaired Archive
                </button>
                <button className="btn btn-small" onClick={() => window.api.showItemInFolder(result.outputPath)}>
                  Show in Folder
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
          <button
            className="btn btn-primary"
            onClick={() => void handleRepair()}
            disabled={isRepairing || !sourcePath || !canRepair}
          >
            {isRepairing ? 'Repairing...' : 'Repair Archive'}
          </button>
        </div>
      </div>
    </div>
  );
};

function isRepairableArchive(filePath: string): boolean {
  return /\.zip$/i.test(filePath);
}
