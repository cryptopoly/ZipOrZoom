import React, { useEffect, useState } from 'react';
import { useArchive } from '../../hooks/useArchive';

export const SfxDialog: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const sfxSourcePath = useArchive((s) => s.sfxSourcePath);
  const setDialog = useArchive((s) => s.setDialog);

  const [platform, setPlatform] = useState('');
  const [hasSevenZip, setHasSevenZip] = useState(true);
  const [title, setTitle] = useState('Self-Extracting Archive');
  const [isCreating, setIsCreating] = useState(false);
  const [resultPath, setResultPath] = useState('');
  const [error, setError] = useState('');

  const sourcePath = sfxSourcePath ?? archiveURL ?? '';
  const isZip = /\.zip$/i.test(sourcePath);
  const isWindows = platform === 'win32';
  const outputExtension = isWindows ? '.exe' : '.sh';

  useEffect(() => {
    window.api.getPlatform().then(setPlatform).catch(() => {});
    window.api.getToolStatus().then((status) => {
      setHasSevenZip(status.sevenZip?.installed ?? false);
    }).catch(() => {});
  }, []);

  const close = () => setDialog('sfxDialog', false);

  const handleCreate = async () => {
    if (!sourcePath) {
      setError('No archive selected.');
      return;
    }
    if (!isZip) {
      setError('SFX creation is only supported for ZIP archives.');
      return;
    }

    setIsCreating(true);
    setError('');
    setResultPath('');

    try {
      const outputPath = await window.api.createSfx(sourcePath, isWindows ? undefined : title);
      setResultPath(outputPath);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Failed to create SFX archive.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog sfx-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Create SFX Archive</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="sfx-source">{basename(sourcePath) || 'No archive selected.'}</div>

          {!isZip && sourcePath && (
            <div className="create-error">SFX creation is only supported for ZIP archives.</div>
          )}

          {!isWindows && (
            <div className="form-group">
              <span className="form-label">Title</span>
              <input
                type="text"
                className="form-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Self-Extracting Archive"
              />
            </div>
          )}

          <div className="text-muted">
            {isWindows
              ? 'This creates a self-extracting `.exe` for Windows. ZipOrZoom uses 7-Zip locally to build the executable.'
              : 'This creates a self-extracting `.sh` archive for macOS and Linux systems with `unzip` installed.'}
          </div>

          {isWindows && !hasSevenZip && (
            <div className="create-error mt-12">7-Zip is required to build a Windows .exe SFX archive.</div>
          )}

          {error && <div className="create-error mt-12">{error}</div>}

          {resultPath && (
            <div className="sfx-result mt-12">
              <div className="recompression-result-title">SFX Created</div>
              <div className="recompression-result-path">{resultPath}</div>
              <div className="recompression-result-actions">
                <button className="btn btn-small" onClick={() => window.api.showItemInFolder(resultPath)}>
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
            onClick={() => void handleCreate()}
            disabled={isCreating || !sourcePath || !isZip || (isWindows && !hasSevenZip)}
          >
            {isCreating ? `Creating ${outputExtension}...` : `Create ${outputExtension}`}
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
