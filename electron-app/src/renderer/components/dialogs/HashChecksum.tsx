import React, { useState, useCallback } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { HashResult } from '../../types';

const ALGORITHMS = ['MD5', 'SHA1', 'SHA256', 'SHA512', 'CRC32'];

export const HashChecksum: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const [files, setFiles] = useState<string[]>([]);
  const [selectedAlgorithms, setSelectedAlgorithms] = useState<Set<string>>(
    new Set(['SHA256'])
  );
  const [results, setResults] = useState<HashResult[]>([]);
  const [isComputing, setIsComputing] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleAddFiles = useCallback(async () => {
    const selected = await window.api.selectFiles();
    if (selected.length > 0) {
      setFiles((prev) => [...prev, ...selected.filter((f) => !prev.includes(f))]);
    }
  }, []);

  const toggleAlgorithm = useCallback((algo: string) => {
    setSelectedAlgorithms((prev) => {
      const next = new Set(prev);
      if (next.has(algo)) {
        next.delete(algo);
      } else {
        next.add(algo);
      }
      return next;
    });
  }, []);

  const handleCompute = useCallback(async () => {
    if (files.length === 0 || selectedAlgorithms.size === 0) return;
    setIsComputing(true);
    try {
      const res = await window.api.computeHash(files, Array.from(selectedAlgorithms));
      setResults(res);
    } catch (err: any) {
      setResults([]);
    } finally {
      setIsComputing(false);
    }
  }, [files, selectedAlgorithms]);

  const handleCopy = useCallback((hash: string, index: number) => {
    navigator.clipboard.writeText(hash);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 1500);
  }, []);

  const close = () => setDialog('hashDialog', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>Hash / Checksum</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="form-group">
            <div className="form-row" style={{ justifyContent: 'space-between' }}>
              <span className="form-label">Files ({files.length})</span>
              <button className="btn btn-small" onClick={handleAddFiles}>+ Add Files</button>
            </div>
            <div className="file-items">
              {files.length === 0 && (
                <div style={{ padding: 12, textAlign: 'center', color: 'var(--text-muted)' }}>
                  No files added
                </div>
              )}
              {files.map((f) => (
                <div key={f} className="file-item">
                  <span className="truncate">{f.split('/').pop()}</span>
                  <button
                    className="remove-btn"
                    onClick={() => setFiles((prev) => prev.filter((x) => x !== f))}
                  >
                    {'\u2715'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="form-group">
            <span className="form-label">Algorithms</span>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
              {ALGORITHMS.map((algo) => (
                <label key={algo}>
                  <input
                    type="checkbox"
                    checked={selectedAlgorithms.has(algo)}
                    onChange={() => toggleAlgorithm(algo)}
                  />
                  {algo}
                </label>
              ))}
            </div>
          </div>

          {results.length > 0 && (
            <div className="form-group mt-8">
              <span className="form-label">Results</span>
              <table style={{ marginTop: 4 }}>
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Algorithm</th>
                    <th>Hash</th>
                    <th style={{ width: 60 }} />
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => (
                    <tr key={i}>
                      <td className="truncate" style={{ maxWidth: 150 }}>
                        {r.file.split('/').pop()}
                      </td>
                      <td>{r.algorithm}</td>
                      <td className="text-mono truncate" style={{ maxWidth: 250, fontSize: 11 }}>
                        {r.hash}
                      </td>
                      <td>
                        <button
                          className="btn btn-small"
                          onClick={() => handleCopy(r.hash, i)}
                        >
                          {copiedIndex === i ? '\u2713' : 'Copy'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="dialog-footer">
          <button className="btn" onClick={close}>Close</button>
          <button
            className="btn btn-primary"
            onClick={handleCompute}
            disabled={isComputing || files.length === 0 || selectedAlgorithms.size === 0}
          >
            {isComputing ? 'Computing...' : 'Compute'}
          </button>
        </div>
      </div>
    </div>
  );
};
