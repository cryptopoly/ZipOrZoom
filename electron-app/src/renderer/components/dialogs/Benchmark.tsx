import React, { useEffect, useMemo, useState } from 'react';
import { useArchive } from '../../hooks/useArchive';
import type { BenchmarkResult, BenchmarkRunSummary, BenchmarkSystemInfo } from '../../types';

const FORMATS: Array<{ key: 'zip' | 'tarGz' | 'tarBz2' | 'tarXz'; label: string }> = [
  { key: 'zip', label: 'ZIP' },
  { key: 'tarGz', label: 'TAR.GZ' },
  { key: 'tarBz2', label: 'TAR.BZ2' },
  { key: 'tarXz', label: 'TAR.XZ' },
];

const defaultSystemInfo: BenchmarkSystemInfo = {
  cpuName: 'Unknown CPU',
  cpuCores: 0,
  memoryGB: 0,
};

export const Benchmark: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const [systemInfo, setSystemInfo] = useState<BenchmarkSystemInfo>(defaultSystemInfo);
  const [dataSizeMB, setDataSizeMB] = useState(10);
  const [selectedFormats, setSelectedFormats] = useState<Array<'zip' | 'tarGz' | 'tarBz2' | 'tarXz'>>(
    FORMATS.map((format) => format.key)
  );
  const [results, setResults] = useState<BenchmarkResult[]>([]);
  const [failures, setFailures] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [currentTest, setCurrentTest] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    window.api.getBenchmarkSystemInfo().then(setSystemInfo).catch(() => {});
    const cleanup = window.api.onBenchmarkProgress((progress) => {
      setCurrentTest(progress.currentTest);
    });

    return cleanup;
  }, []);

  const sortedResults = useMemo(
    () => [...results].sort((a, b) => {
      if (a.format === b.format) return a.compressionLevel - b.compressionLevel;
      return a.format.localeCompare(b.format);
    }),
    [results]
  );

  const toggleFormat = (key: 'zip' | 'tarGz' | 'tarBz2' | 'tarXz') => {
    setSelectedFormats((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const runBenchmark = async () => {
    setIsRunning(true);
    setResults([]);
    setFailures([]);
    setCurrentTest('');
    setError('');

    try {
      const summary: BenchmarkRunSummary = await window.api.runBenchmark({
        formats: selectedFormats,
        dataSizeMB,
      });
      setResults(summary.results);
      setFailures(summary.failures);
      if (summary.results.length === 0 && summary.failures.length > 0) {
        setError('No benchmark runs completed successfully.');
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Benchmark failed');
    } finally {
      setCurrentTest('');
      setIsRunning(false);
    }
  };

  const close = () => setDialog('benchmark', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide benchmark-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Compression Benchmark</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body">
          <div className="benchmark-header">
            <div className="benchmark-heading">
              <div className="benchmark-icon">{'\u23F1'}</div>
              <div>
                <div className="benchmark-title">Compression Benchmark</div>
                <div className="benchmark-meta">CPU: {systemInfo.cpuName}</div>
                <div className="benchmark-meta">Cores: {systemInfo.cpuCores} | RAM: {systemInfo.memoryGB} GB</div>
              </div>
            </div>
          </div>

          <div className="benchmark-controls">
            <label className="benchmark-field">
              <span>Data size</span>
              <div className="benchmark-input-row">
                <input
                  type="number"
                  min={1}
                  className="form-input"
                  value={dataSizeMB}
                  onChange={(event) => setDataSizeMB(Math.max(1, Number(event.target.value) || 1))}
                />
                <span className="benchmark-suffix">MB</span>
              </div>
            </label>

            <div className="benchmark-field">
              <span>Formats</span>
              <div className="benchmark-format-list">
                {FORMATS.map((format) => (
                  <label key={format.key} className="benchmark-checkbox">
                    <input
                      type="checkbox"
                      checked={selectedFormats.includes(format.key)}
                      onChange={() => toggleFormat(format.key)}
                    />
                    <span>{format.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="benchmark-actions">
            <button
              className="btn btn-primary"
              onClick={runBenchmark}
              disabled={isRunning || selectedFormats.length === 0}
            >
              {isRunning ? 'Running...' : 'Run Benchmark'}
            </button>
            {(results.length > 0 || failures.length > 0 || error) && (
              <button
                className="btn"
                onClick={() => {
                  setResults([]);
                  setFailures([]);
                  setError('');
                }}
                disabled={isRunning}
              >
                Clear
              </button>
            )}
            {isRunning && currentTest && (
              <span className="benchmark-running">{currentTest}</span>
            )}
          </div>

          {error && (
            <div className="benchmark-error">{error}</div>
          )}

          {sortedResults.length > 0 ? (
            <div className="benchmark-results">
              <table>
                <thead>
                  <tr>
                    <th>Format</th>
                    <th>Level</th>
                    <th>Ratio</th>
                    <th>Compressed</th>
                    <th>Compress Speed</th>
                    <th>Decompress Speed</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedResults.map((result) => (
                    <tr key={result.id}>
                      <td>{displayFormat(result.format)}</td>
                      <td>{result.compressionLevel}</td>
                      <td>{(ratio(result) * 100).toFixed(1)}%</td>
                      <td>{formatSize(result.compressedSizeBytes)}</td>
                      <td>{speed(result.inputSizeBytes, result.compressionTimeSeconds).toFixed(1)} MB/s</td>
                      <td>{speed(result.inputSizeBytes, result.decompressionTimeSeconds).toFixed(1)} MB/s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !isRunning ? (
            <div className="benchmark-empty">Run a benchmark to see results.</div>
          ) : null}

          {failures.length > 0 && (
            <div className="benchmark-failures">
              <div className="benchmark-failures-title">Skipped combinations</div>
              {failures.map((failure) => (
                <div key={failure} className="benchmark-failure-row">
                  {failure}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

function ratio(result: BenchmarkResult): number {
  if (result.inputSizeBytes <= 0) return 0;
  return 1 - result.compressedSizeBytes / result.inputSizeBytes;
}

function speed(bytes: number, seconds: number): number {
  if (seconds <= 0) return 0;
  return bytes / (1_048_576 * seconds);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function displayFormat(format: BenchmarkResult['format']): string {
  switch (format) {
    case 'tarGz':
      return 'TAR.GZ';
    case 'tarBz2':
      return 'TAR.BZ2';
    case 'tarXz':
      return 'TAR.XZ';
    default:
      return format.toUpperCase();
  }
}
