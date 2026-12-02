import React, { useEffect, useMemo, useState } from 'react';
import { useArchive, toErrorMessage } from '../../hooks/useArchive';
import type { CompressionEstimateResult, CreateArchiveResult, DuplicateGroup } from '../../types';

type CreateFormat =
  | 'zip'
  | 'tar.gz'
  | 'tar.bz2'
  | 'tar.xz'
  | 'tar.zst'
  | 'tar.br'
  | 'tar.lz4'
  | '7z'
  | 'rar';
type UpdateMode = 'add' | 'update' | 'freshen' | 'synchronize';
type SevenZipMethod = 'LZMA2' | 'LZMA' | 'PPMd' | 'BZip2' | 'Deflate';
type DictionarySize = '8m' | '32m' | '64m' | '256m' | '1g';
type SplitUnit = 'KB' | 'MB' | 'GB';
type InstallableToolKey = 'sevenZip' | 'rar' | 'zstd' | 'brotli' | 'lz4';

const FORMATS: Array<{
  value: CreateFormat;
  label: string;
  supportsPassword: boolean;
  requiredTool?: InstallableToolKey;
}> = [
  { value: 'zip', label: 'ZIP', supportsPassword: true },
  { value: 'tar.gz', label: 'TAR.GZ', supportsPassword: false },
  { value: 'tar.bz2', label: 'TAR.BZ2', supportsPassword: false },
  { value: 'tar.xz', label: 'TAR.XZ', supportsPassword: false },
  { value: 'tar.zst', label: 'TAR.ZST', supportsPassword: false, requiredTool: 'zstd' },
  { value: 'tar.br', label: 'TAR.BR', supportsPassword: false, requiredTool: 'brotli' },
  { value: 'tar.lz4', label: 'TAR.LZ4', supportsPassword: false, requiredTool: 'lz4' },
  { value: '7z', label: '7Z', supportsPassword: true, requiredTool: 'sevenZip' },
  { value: 'rar', label: 'RAR', supportsPassword: true, requiredTool: 'rar' },
];

const INSTALLABLE_FORMATS: Array<{
  tool: InstallableToolKey;
  label: string;
  description: string;
}> = [
  { tool: 'sevenZip', label: '7-Zip / 7Z', description: 'Adds 7Z creation and browsing support.' },
  { tool: 'zstd', label: 'Zstandard / TAR.ZST', description: 'Adds TAR.ZST creation support.' },
  { tool: 'brotli', label: 'Brotli / TAR.BR', description: 'Adds Brotli-based archive support.' },
  { tool: 'lz4', label: 'LZ4 / TAR.LZ4', description: 'Adds ultra-fast LZ4 archive support.' },
  { tool: 'rar', label: 'RAR', description: 'Adds proprietary RAR creation and lock/comment support.' },
];

const UPDATE_MODES: Array<{ value: UpdateMode; label: string; description: string }> = [
  { value: 'add', label: 'Add', description: 'Create a fresh archive or add everything selected.' },
  { value: 'update', label: 'Update', description: 'Add new files and replace older archive entries.' },
  { value: 'freshen', label: 'Freshen', description: 'Only replace files that already exist in the archive.' },
  { value: 'synchronize', label: 'Sync', description: 'Make archive contents match the current source set.' },
];

const SEVEN_ZIP_METHODS: SevenZipMethod[] = ['LZMA2', 'LZMA', 'PPMd', 'BZip2', 'Deflate'];
const DICTIONARY_SIZES: DictionarySize[] = ['8m', '32m', '64m', '256m', '1g'];

export const CreateArchive: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const openArchive = useArchive((s) => s.openArchive);
  const consumeCreateDialogDraft = useArchive((s) => s.consumeCreateDialogDraft);
  const setStatusMessage = useArchive((s) => s.setStatusMessage);

  const [platform, setPlatform] = useState('');
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [format, setFormat] = useState<CreateFormat>('zip');
  const [level, setLevel] = useState(6);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [splitArchive, setSplitArchive] = useState(false);
  const [splitSize, setSplitSize] = useState('10');
  const [splitUnit, setSplitUnit] = useState<SplitUnit>('MB');
  const [createSfx, setCreateSfx] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [updateMode, setUpdateMode] = useState<UpdateMode>('add');
  const [solidArchive, setSolidArchive] = useState(false);
  const [enableRecoveryRecord, setEnableRecoveryRecord] = useState(false);
  const [recoveryRecordPercent, setRecoveryRecordPercent] = useState(3);
  const [lockArchive, setLockArchive] = useState(false);
  const [archiveComment, setArchiveComment] = useState('');
  const [showSevenZipTuning, setShowSevenZipTuning] = useState(false);
  const [sevenZipMethod, setSevenZipMethod] = useState<SevenZipMethod>('LZMA2');
  const [dictionarySize, setDictionarySize] = useState<DictionarySize>('64m');
  const [useCustomWordSize, setUseCustomWordSize] = useState(false);
  const [wordSize, setWordSize] = useState(32);
  const [useCustomThreadCount, setUseCustomThreadCount] = useState(false);
  const [threadCount, setThreadCount] = useState(4);
  const [toolStatus, setToolStatus] = useState<Record<string, { installed: boolean; version?: string; path?: string }>>({});
  const [showAddFormat, setShowAddFormat] = useState(false);
  const [installingTool, setInstallingTool] = useState<string | null>(null);
  const [installMessage, setInstallMessage] = useState('');
  const [estimateResult, setEstimateResult] = useState<CompressionEstimateResult | null>(null);
  const [estimateError, setEstimateError] = useState('');
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [targetArchiveExists, setTargetArchiveExists] = useState<boolean | null>(null);

  const availableFormats = useMemo(
    () => FORMATS.filter((entry) => !entry.requiredTool || toolStatus[entry.requiredTool]?.installed),
    [toolStatus]
  );

  const selectedFormat = useMemo(
    () => availableFormats.find((entry) => entry.value === format) ?? availableFormats[0] ?? FORMATS[0],
    [availableFormats, format]
  );

  const supportsSolid = format === '7z' || format === 'rar';
  const supportsRecovery = format === 'rar';
  const supportsLock = format === 'rar';
  const supportsComment = format === 'zip' || format === 'rar';
  const supportsSevenZipTuning = format === '7z';
  const sfxExtension = platform === 'win32' ? '.exe' : '.sh';
  const targetArchivePath = useMemo(
    () => (destination && name.trim() ? joinArchivePath(destination, withArchiveExtension(name.trim(), format)) : ''),
    [destination, format, name]
  );
  const updateModeRequiresExistingArchive = updateMode !== 'add';
  const effectiveUpdateMode = updateModeRequiresExistingArchive && targetArchiveExists !== true ? 'add' : updateMode;
  const canResolveTargetArchive = Boolean(targetArchivePath);
  const canUseExistingArchiveModes = targetArchiveExists === true;
  const createActionLabel = effectiveUpdateMode === 'add' ? 'Create' : 'Update Archive';

  useEffect(() => {
    Promise.all([
      window.api.getPreferences(),
      window.api.getToolStatus().catch(() => ({})),
    ]).then(([prefs, tools]) => {
      if (typeof prefs.defaultFormat === 'string' && isSupportedFormat(prefs.defaultFormat)) {
        setFormat(prefs.defaultFormat);
      }
      if (typeof prefs.compressionLevel === 'number') {
        setLevel(prefs.compressionLevel);
      }
      setToolStatus(tools);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    window.api.getPlatform().then(setPlatform).catch(() => {});
  }, []);

  useEffect(() => {
    const draft = consumeCreateDialogDraft();
    if (!draft) {
      return;
    }

    if (draft.archiveName) setName(draft.archiveName);
    if (draft.destination) setDestination(draft.destination);
    if (draft.format && isSupportedFormat(draft.format)) setFormat(draft.format);
    if (typeof draft.compressionLevel === 'number') setLevel(draft.compressionLevel);
    if (draft.password) {
      setPassword(draft.password);
      setConfirmPassword(draft.password);
    }
    if (draft.files?.length) setFiles(draft.files);
    if (draft.updateMode) setUpdateMode(draft.updateMode);
    if (typeof draft.solidArchive === 'boolean') setSolidArchive(draft.solidArchive);
    if (typeof draft.recoveryRecordPercent === 'number') {
      setEnableRecoveryRecord(true);
      setRecoveryRecordPercent(draft.recoveryRecordPercent);
    }
    if (typeof draft.lockArchive === 'boolean') setLockArchive(draft.lockArchive);
    if (draft.archiveComment) setArchiveComment(draft.archiveComment);
    if (typeof draft.splitSizeBytes === 'number') {
      const splitParts = toSplitParts(draft.splitSizeBytes);
      setSplitArchive(true);
      setSplitSize(splitParts.value);
      setSplitUnit(splitParts.unit);
    }
    if (
      (draft.updateMode && draft.updateMode !== 'add')
      || typeof draft.solidArchive === 'boolean'
      || typeof draft.recoveryRecordPercent === 'number'
      || typeof draft.lockArchive === 'boolean'
      || typeof draft.splitSizeBytes === 'number'
      || Boolean(draft.archiveComment)
    ) {
      setShowAdvanced(true);
    }
  }, [consumeCreateDialogDraft]);

  useEffect(() => {
    if (!availableFormats.some((entry) => entry.value === format) && availableFormats[0]) {
      setFormat(availableFormats[0].value);
    }
  }, [availableFormats, format]);

  useEffect(() => {
    if (targetArchiveExists === false && updateModeRequiresExistingArchive) {
      setUpdateMode('add');
    }
  }, [targetArchiveExists, updateModeRequiresExistingArchive]);

  useEffect(() => {
    if (!targetArchivePath) {
      setTargetArchiveExists(null);
      return;
    }

    let cancelled = false;
    setTargetArchiveExists(null);

    window.api.pathExists(targetArchivePath)
      .then((exists) => {
        if (!cancelled) {
          setTargetArchiveExists(exists);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTargetArchiveExists(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [targetArchivePath]);

  const handleSelectDestination = async () => {
    const folder = await window.api.selectFolder();
    if (folder) setDestination(folder);
  };

  const handleAddFiles = async () => {
    const selected = await window.api.selectFiles();
    if (selected.length > 0) {
      setFiles((prev) => [...prev, ...selected.filter((filePath) => !prev.includes(filePath))]);
      setDuplicateGroups([]);
      setEstimateResult(null);
      setEstimateError('');
    }
  };

  const handleRemoveFile = (filePath: string) => {
    setFiles((prev) => prev.filter((item) => item !== filePath));
    setDuplicateGroups([]);
    setEstimateResult(null);
    setEstimateError('');
  };

  const handleEstimateSize = async () => {
    setEstimateResult(null);
    setEstimateError('');

    if (files.length === 0) {
      setEstimateError('Add at least one file or folder to estimate compressed size.');
      return;
    }

    try {
      const result = await window.api.estimateArchiveSize(files, level);
      if (!result) {
        setEstimateError('Could not estimate archive size for the selected items.');
        return;
      }
      setEstimateResult(result);
    } catch (nextError) {
      setEstimateError(nextError instanceof Error ? nextError.message : 'Failed to estimate archive size.');
    }
  };

  const handleInstallFormat = async (tool: InstallableToolKey) => {
    setInstallingTool(tool);
    setInstallMessage('');
    try {
      const result = await window.api.installTool(tool);
      setToolStatus(result.status);
      setInstallMessage(result.message);
    } catch (nextError) {
      setInstallMessage(nextError instanceof Error ? nextError.message : `Failed to install ${tool}.`);
    } finally {
      setInstallingTool(null);
    }
  };

  const handleCreate = async (skipDuplicateWarning = false) => {
    setError('');

    if (!name.trim()) {
      setError('Archive name is required.');
      return;
    }
    if (!destination) {
      setError('Destination folder is required.');
      return;
    }
    if (files.length === 0) {
      setError('Add at least one file or folder.');
      return;
    }
    if (selectedFormat.supportsPassword && password && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    const splitSizeBytes = splitArchive ? parseSplitSize(splitSize, splitUnit) : undefined;
    if (splitArchive && !splitSizeBytes) {
      setError('Enter a valid split size greater than zero.');
      return;
    }

    if (!skipDuplicateWarning) {
      try {
        const duplicates = await window.api.findDuplicateSources(files);
        if (duplicates.length > 0) {
          setDuplicateGroups(duplicates);
          setError('Duplicate files were detected in the selected sources.');
          return;
        }
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : 'Failed to scan for duplicates.');
        return;
      }
    }

    setDuplicateGroups([]);
    setIsCreating(true);
    setProgress(0);
    const cleanup = window.api.onProgress(({ percent }) => setProgress(percent));

    try {
      const result: CreateArchiveResult = await window.api.createArchive({
        name: name.trim(),
        destination,
        format,
        compressionLevel: level,
        password: selectedFormat.supportsPassword && password ? password : undefined,
        files,
        splitSizeBytes,
        isSfx: format === 'zip' ? createSfx : undefined,
        updateMode: effectiveUpdateMode,
        solidArchive: supportsSolid ? solidArchive : undefined,
        recoveryRecordPercent: supportsRecovery && enableRecoveryRecord ? recoveryRecordPercent : undefined,
        lockArchive: supportsLock ? lockArchive : undefined,
        archiveComment: supportsComment && archiveComment.trim() ? archiveComment.trim() : undefined,
        sevenZipMethod: supportsSevenZipTuning ? sevenZipMethod : undefined,
        dictionarySize: supportsSevenZipTuning ? dictionarySize : undefined,
        wordSize: supportsSevenZipTuning && useCustomWordSize ? wordSize : undefined,
        threadCount: supportsSevenZipTuning && useCustomThreadCount ? threadCount : undefined,
      });

      const archivePath = result.outputPath || `${destination}/${withArchiveExtension(name.trim(), format)}`;
      setDialog('createDialog', false);
      await openArchive(archivePath);
      const outcomeBits: string[] = [effectiveUpdateMode === 'add' ? 'Created archive' : 'Updated archive'];
      if (updateModeRequiresExistingArchive && effectiveUpdateMode === 'add') {
        outcomeBits.push('used Add mode because the target archive did not exist');
      }
      if (result.splitPaths?.length) {
        outcomeBits.push(`split into ${result.splitPaths.length} parts`);
      }
      if (result.sfxPath) {
        outcomeBits.push('generated SFX archive');
      }
      if (supportsComment && archiveComment.trim()) {
        outcomeBits.push('saved archive comment');
      }
      setStatusMessage(outcomeBits.join(' and '));
    } catch (nextError) {
      setError(toErrorMessage(nextError, 'Failed to create archive.'));
    } finally {
      setIsCreating(false);
      cleanup();
    }
  };

  const close = () => setDialog('createDialog', false);

  // While creating, Cancel stops the running tool (main kills the process tree).
  const cancel = () => {
    if (isCreating) {
      void window.api.cancelOperation();
      return;
    }
    close();
  };

  return (
    <div className="dialog-overlay" onClick={isCreating ? undefined : close}>
      <div className="dialog dialog-wide create-archive-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Create Archive</span>
          <button className="close-btn" onClick={cancel}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="form-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <button className="btn btn-small" onClick={() => setDialog('presetsDialog', true)}>Presets</button>
            <button className="btn btn-small" onClick={() => void handleEstimateSize()} disabled={files.length === 0}>
              Estimate Size
            </button>
          </div>

          <div className="form-group">
            <span className="form-label">Archive Name</span>
            <input
              type="text"
              className="form-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="my-archive"
            />
          </div>

          <div className="form-group">
            <span className="form-label">Destination</span>
            <div className="form-row">
              <input
                type="text"
                className="form-input flex-1"
                value={destination}
                readOnly
                placeholder="Select destination folder..."
              />
              <button className="btn" onClick={() => void handleSelectDestination()}>Browse</button>
            </div>
            {targetArchivePath && (
              <div className="create-helper-text" style={{ marginTop: 6 }}>
                Target archive: {targetArchivePath} {' '}
                {targetArchiveExists === null
                  ? '(checking...)'
                  : targetArchiveExists
                    ? '(existing archive)'
                    : '(new archive)'}
              </div>
            )}
          </div>

          <div className="create-archive-grid">
            <div className="form-group">
              <span className="form-label">Format</span>
              <select
                className="form-input"
                value={format}
                onChange={(event) => setFormat(event.target.value as CreateFormat)}
              >
                {availableFormats.map((entry) => (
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

          <div className="form-row" style={{ justifyContent: 'flex-start', marginTop: -8, marginBottom: 8 }}>
            <button className="btn btn-small" onClick={() => setShowAddFormat((value) => !value)}>
              {showAddFormat ? 'Hide Format Installer' : 'Add Format...'}
            </button>
          </div>

          {showAddFormat && (
            <div className="output-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {INSTALLABLE_FORMATS.map((entry) => {
                const status = toolStatus[entry.tool];
                return (
                  <div key={entry.tool} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 12 }}>{entry.label}</div>
                      <div className="text-muted" style={{ fontSize: 11 }}>{entry.description}</div>
                    </div>
                    <button
                      className="btn btn-small"
                      disabled={status?.installed || installingTool !== null}
                      onClick={() => void handleInstallFormat(entry.tool)}
                    >
                      {status?.installed ? 'Installed' : installingTool === entry.tool ? 'Installing...' : 'Install'}
                    </button>
                  </div>
                );
              })}
              {installMessage && <div className="text-muted" style={{ fontSize: 11 }}>{installMessage}</div>}
            </div>
          )}

          {(estimateResult || estimateError) && (
            <div className="output-box" style={{ fontSize: 12 }}>
              {estimateResult ? (
                <>
                  <div style={{ fontWeight: 600 }}>Estimated Size</div>
                  <div className="text-muted" style={{ marginTop: 4 }}>
                    Raw: {formatBytes(estimateResult.rawBytes)} | Estimated compressed: {formatBytes(estimateResult.estimatedBytes)}
                  </div>
                  <div className="text-muted" style={{ marginTop: 2, fontSize: 11 }}>
                    Based on a {formatBytes(estimateResult.sampleBytes)} sample from your current source selection.
                  </div>
                </>
              ) : (
                <div style={{ color: 'var(--danger)' }}>{estimateError}</div>
              )}
            </div>
          )}

          {selectedFormat.supportsPassword && (
            <div className="create-archive-passwords">
              <div className="form-group">
                <span className="form-label">Password</span>
                <input
                  type="password"
                  className="form-input"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Optional password"
                />
              </div>
              <div className="form-group">
                <span className="form-label">Confirm Password</span>
                <input
                  type="password"
                  className="form-input"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter password"
                />
              </div>
            </div>
          )}

          <label className="create-toggle-row">
            <input
              type="checkbox"
              checked={splitArchive}
              onChange={(event) => setSplitArchive(event.target.checked)}
            />
            <span>Split archive into volumes</span>
          </label>

          {splitArchive && (
            <div className="create-inline-row">
              <span className="form-label">Volume Size</span>
              <input
                type="number"
                min={1}
                className="form-input"
                value={splitSize}
                onChange={(event) => setSplitSize(event.target.value)}
              />
              <select
                className="form-input create-inline-select"
                value={splitUnit}
                onChange={(event) => setSplitUnit(event.target.value as SplitUnit)}
              >
                <option value="KB">KB</option>
                <option value="MB">MB</option>
                <option value="GB">GB</option>
              </select>
            </div>
          )}

          {format === 'zip' && (
            <label className="create-toggle-row">
              <input
                type="checkbox"
                checked={createSfx}
                onChange={(event) => setCreateSfx(event.target.checked)}
              />
              <span>Create self-extracting archive ({sfxExtension})</span>
            </label>
          )}

          <button
            className={`create-advanced-toggle ${showAdvanced ? 'is-open' : ''}`}
            onClick={() => setShowAdvanced((value) => !value)}
          >
            <span>{showAdvanced ? '\u25BE' : '\u25B8'}</span>
            <span>Advanced Options</span>
          </button>

          {showAdvanced && (
            <div className="create-advanced-panel">
              <div className="form-group">
                <span className="form-label">Mode</span>
                <div className="create-mode-row">
                  {UPDATE_MODES.map((mode) => (
                    <button
                      key={mode.value}
                      className={`btn btn-small ${updateMode === mode.value ? 'btn-primary' : ''}`}
                      disabled={mode.value !== 'add' && !canUseExistingArchiveModes}
                      onClick={() => setUpdateMode(mode.value)}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                <div className="create-helper-text">
                  {UPDATE_MODES.find((mode) => mode.value === updateMode)?.description}
                </div>
                {!canResolveTargetArchive && (
                  <div className="create-helper-text" style={{ marginTop: 6 }}>
                    Choose an archive name and destination to enable Update, Freshen, and Sync.
                  </div>
                )}
                {canResolveTargetArchive && targetArchiveExists === null && (
                  <div className="create-helper-text" style={{ marginTop: 6 }}>
                    Checking whether the target archive already exists.
                  </div>
                )}
                {targetArchiveExists === false && (
                  <div className="create-helper-text" style={{ color: 'var(--warning)', marginTop: 6 }}>
                    Update, Freshen, and Sync only work when the target archive already exists.
                  </div>
                )}
                {canUseExistingArchiveModes && (
                  <div className="create-helper-text" style={{ marginTop: 6 }}>
                    Existing archive detected. Advanced update modes are available for this target.
                  </div>
                )}
              </div>

              {supportsSolid && (
                <label className="create-toggle-row">
                  <input
                    type="checkbox"
                    checked={solidArchive}
                    onChange={(event) => setSolidArchive(event.target.checked)}
                  />
                  <span>Solid archive for better compression on similar files</span>
                </label>
              )}

              {supportsRecovery && (
                <>
                  <label className="create-toggle-row">
                    <input
                      type="checkbox"
                      checked={enableRecoveryRecord}
                      onChange={(event) => setEnableRecoveryRecord(event.target.checked)}
                    />
                    <span>Add recovery record</span>
                  </label>
                  {enableRecoveryRecord && (
                    <div className="create-inline-row">
                      <span className="form-label">Recovery</span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        className="form-input"
                        value={recoveryRecordPercent}
                        onChange={(event) =>
                          setRecoveryRecordPercent(Math.max(1, Math.min(10, Number(event.target.value) || 1)))
                        }
                      />
                      <span className="create-inline-suffix">% of archive size</span>
                    </div>
                  )}
                </>
              )}

              {supportsLock && (
                <label className="create-toggle-row">
                  <input
                    type="checkbox"
                    checked={lockArchive}
                    onChange={(event) => setLockArchive(event.target.checked)}
                  />
                  <span>Lock archive after creation</span>
                </label>
              )}

              {supportsComment && (
                <div className="form-group">
                  <span className="form-label">Archive Comment</span>
                  <textarea
                    className="form-input create-comment"
                    value={archiveComment}
                    onChange={(event) => setArchiveComment(event.target.value)}
                    placeholder="Optional archive comment..."
                  />
                </div>
              )}

              {supportsSevenZipTuning && (
                <>
                  <button
                    className={`create-advanced-toggle create-advanced-subtoggle ${showSevenZipTuning ? 'is-open' : ''}`}
                    onClick={() => setShowSevenZipTuning((value) => !value)}
                  >
                    <span>{showSevenZipTuning ? '\u25BE' : '\u25B8'}</span>
                    <span>7-Zip Method Settings</span>
                  </button>

                  {showSevenZipTuning && (
                    <div className="create-sevenzip-panel">
                      <div className="create-archive-grid">
                        <div className="form-group">
                          <span className="form-label">Method</span>
                          <select
                            className="form-input"
                            value={sevenZipMethod}
                            onChange={(event) => setSevenZipMethod(event.target.value as SevenZipMethod)}
                          >
                            {SEVEN_ZIP_METHODS.map((method) => (
                              <option key={method} value={method}>{method}</option>
                            ))}
                          </select>
                        </div>

                        <div className="form-group">
                          <span className="form-label">Dictionary</span>
                          <select
                            className="form-input"
                            value={dictionarySize}
                            onChange={(event) => setDictionarySize(event.target.value as DictionarySize)}
                          >
                            {DICTIONARY_SIZES.map((size) => (
                              <option key={size} value={size}>{size}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <label className="create-toggle-row">
                        <input
                          type="checkbox"
                          checked={useCustomWordSize}
                          onChange={(event) => setUseCustomWordSize(event.target.checked)}
                        />
                        <span>Custom word size</span>
                      </label>
                      {useCustomWordSize && (
                        <div className="create-inline-row">
                          <span className="form-label">Word Size</span>
                          <input
                            type="number"
                            min={8}
                            max={273}
                            step={8}
                            className="form-input"
                            value={wordSize}
                            onChange={(event) => setWordSize(Math.max(8, Math.min(273, Number(event.target.value) || 8)))}
                          />
                          <span className="create-inline-suffix">bytes</span>
                        </div>
                      )}

                      <label className="create-toggle-row">
                        <input
                          type="checkbox"
                          checked={useCustomThreadCount}
                          onChange={(event) => setUseCustomThreadCount(event.target.checked)}
                        />
                        <span>Custom thread count</span>
                      </label>
                      {useCustomThreadCount && (
                        <div className="create-inline-row">
                          <span className="form-label">Threads</span>
                          <input
                            type="number"
                            min={1}
                            max={32}
                            className="form-input"
                            value={threadCount}
                            onChange={(event) => setThreadCount(Math.max(1, Math.min(32, Number(event.target.value) || 1)))}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="form-group">
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <span className="form-label">Source Files ({files.length})</span>
              <button className="btn btn-small" onClick={() => void handleAddFiles()}>+ Add Files</button>
            </div>
            <div className="file-items">
              {files.length === 0 && (
                <div className="create-empty-state">No files or folders added yet.</div>
              )}
              {files.map((filePath) => (
                <div key={filePath} className="file-item">
                  <span className="truncate">{filePath}</span>
                  <button className="remove-btn" onClick={() => handleRemoveFile(filePath)}>
                    {'\u2715'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {duplicateGroups.length > 0 && (
            <div className="output-box" style={{ borderColor: 'rgba(255, 184, 77, 0.45)' }}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Duplicate Warning</div>
              <div className="text-muted" style={{ fontSize: 11, marginBottom: 8 }}>
                {duplicateGroups.length} duplicate group{duplicateGroups.length !== 1 ? 's were' : ' was'} detected in the selected sources.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
                {duplicateGroups.slice(0, 3).map((group) => (
                  <div key={group.fingerprint} style={{ fontSize: 11 }}>
                    {group.files.length} files at {formatBytes(group.size)} each
                  </div>
                ))}
                {duplicateGroups.length > 3 && (
                  <div className="text-muted" style={{ fontSize: 11 }}>
                    + {duplicateGroups.length - 3} more groups
                  </div>
                )}
              </div>
              <div className="form-row">
                <button className="btn btn-small" onClick={() => setDuplicateGroups([])}>Cancel</button>
                <button className="btn btn-primary btn-small" onClick={() => void handleCreate(true)}>
                  Continue Anyway
                </button>
              </div>
            </div>
          )}

          {isCreating && (
            <div className="form-group">
              <div className="progress-bar">
                {progress < 0 ? (
                  <div className="progress-fill indeterminate" />
                ) : (
                  <div className="progress-fill" style={{ width: `${progress}%` }} />
                )}
              </div>
              <span className="text-muted" style={{ fontSize: 11 }}>
                {progress < 0 ? 'Working...' : `${progress}% complete`}
              </span>
            </div>
          )}

          {error && <div className="create-error">{error}</div>}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={cancel}>Cancel</button>
          <button className="btn btn-primary" onClick={() => void handleCreate()} disabled={isCreating}>
            {isCreating ? `${createActionLabel}...` : createActionLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

function isSupportedFormat(format: string): format is CreateFormat {
  return FORMATS.some((entry) => entry.value === format);
}

function withArchiveExtension(name: string, format: CreateFormat): string {
  return name.endsWith(`.${format}`) ? name : `${name}.${format}`;
}

function joinArchivePath(directory: string, fileName: string): string {
  return `${directory.replace(/[\\/]+$/, '')}/${fileName}`;
}

function parseSplitSize(value: string, unit: SplitUnit): number | undefined {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return undefined;
  }

  switch (unit) {
    case 'KB':
      return Math.round(numericValue * 1024);
    case 'MB':
      return Math.round(numericValue * 1_048_576);
    case 'GB':
      return Math.round(numericValue * 1_073_741_824);
    default:
      return undefined;
  }
}

function toSplitParts(bytes: number): { value: string; unit: SplitUnit } {
  if (bytes % 1_073_741_824 === 0) {
    return { value: String(bytes / 1_073_741_824), unit: 'GB' };
  }
  if (bytes % 1_048_576 === 0) {
    return { value: String(bytes / 1_048_576), unit: 'MB' };
  }
  return { value: String(Math.max(1, Math.round(bytes / 1024))), unit: 'KB' };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1_073_741_824) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
}
