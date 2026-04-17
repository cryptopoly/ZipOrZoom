const fs = require('fs');
const os = require('os');
const path = require('path');

const { ArchiveService } = require('../dist/main/services/archiveService.js');
const { ArchiveWorkflowService } = require('../dist/main/services/archiveWorkflowService.js');
const { BenchmarkService } = require('../dist/main/services/benchmarkService.js');
const { DiffService } = require('../dist/main/services/diffService.js');
const { SplitArchiveService } = require('../dist/main/services/splitArchiveService.js');
const { SfxService } = require('../dist/main/services/sfxService.js');

async function main() {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'ziporzoom-smoke-'));
  const sourceDir = path.join(workspace, 'src');
  const extractDir = path.join(workspace, 'extract');
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.mkdirSync(path.join(sourceDir, 'folder'), { recursive: true });

  fs.writeFileSync(path.join(sourceDir, 'hello.txt'), 'hello ziporzoom\n', 'utf8');
  fs.writeFileSync(path.join(sourceDir, 'folder', 'nested.txt'), 'nested payload\n', 'utf8');

  const sources = [
    path.join(sourceDir, 'hello.txt'),
    path.join(sourceDir, 'folder'),
  ];

  const results = [];

  const formats = [
    { name: 'zip', format: 'zip', extension: 'zip' },
    { name: 'tar.gz', format: 'tarGz', extension: 'tar.gz' },
    { name: 'tar.bz2', format: 'tarBz2', extension: 'tar.bz2' },
    { name: 'tar.xz', format: 'tarXz', extension: 'tar.xz' },
  ];

  for (const entry of formats) {
    const archivePath = path.join(workspace, `sample.${entry.extension}`);
    await ArchiveService.create(archivePath, sources, {
      format: entry.format,
      compressionLevel: 6,
      updateMode: 'add',
    });
    const listed = await ArchiveService.listContents(archivePath);
    await ArchiveService.extract(archivePath, {
      destination: path.join(extractDir, entry.name.replace(/\W+/g, '-')),
      overwriteExisting: true,
      preservePermissions: true,
    });
    const tested = await ArchiveService.test(archivePath);

    results.push({
      check: `archive:${entry.name}`,
      success: listed.length > 0 && tested.success,
      details: `${listed.length} items`,
    });
  }

  const toolStatus = ArchiveWorkflowService.getToolStatus();
  if (toolStatus.sevenZip?.installed) {
    const archivePath = path.join(workspace, 'sample.7z');
    await ArchiveService.create(archivePath, sources, {
      format: 'sevenZip',
      compressionLevel: 6,
      updateMode: 'add',
    });
    const tested = await ArchiveService.test(archivePath);
    results.push({ check: 'archive:7z', success: tested.success, details: tested.output.split('\n')[0] || 'ok' });
  } else {
    results.push({ check: 'archive:7z', success: true, details: 'skipped (tool not installed)' });
  }

  if (toolStatus.rar?.installed) {
    const archivePath = path.join(workspace, 'sample.rar');
    await ArchiveService.create(archivePath, sources, {
      format: 'rar',
      compressionLevel: 6,
      updateMode: 'add',
    });
    const tested = await ArchiveService.test(archivePath);
    results.push({ check: 'archive:rar', success: tested.success, details: tested.output.split('\n')[0] || 'ok' });
  } else {
    results.push({ check: 'archive:rar', success: true, details: 'skipped (tool not installed)' });
  }

  const zipPath = path.join(workspace, 'sample.zip');
  const splitPaths = await SplitArchiveService.split(zipPath, 64);
  results.push({ check: 'split:zip', success: splitPaths.length > 1, details: `${splitPaths.length} parts` });

  const sfxPath = await SfxService.createSfx(zipPath, 'sample');
  results.push({ check: 'sfx:zip', success: fs.existsSync(sfxPath), details: path.basename(sfxPath) });

  const dragPaths = await ArchiveWorkflowService.extractItemsForDrag(zipPath, ['hello.txt', 'folder/']);
  results.push({
    check: 'drag-export',
    success: dragPaths.every((entry) => fs.existsSync(entry)),
    details: `${dragPaths.length} extracted paths`,
  });

  await ArchiveWorkflowService.deleteItemsFromArchive(zipPath, ['hello.txt']);
  const afterDelete = await ArchiveService.listContents(zipPath);
  results.push({
    check: 'delete:zip',
    success: afterDelete.every((item) => item.path !== 'hello.txt'),
    details: `${afterDelete.length} items remain`,
  });

  const repaired = await ArchiveWorkflowService.repairArchive(zipPath);
  const repairedTest = await ArchiveService.test(repaired.outputPath);
  results.push({
    check: 'repair:zip',
    success: repairedTest.success && fs.existsSync(repaired.outputPath),
    details: path.basename(repaired.outputPath),
  });

  const updatedSource = path.join(workspace, 'updated');
  fs.mkdirSync(updatedSource, { recursive: true });
  fs.writeFileSync(path.join(updatedSource, 'hello.txt'), 'hello ziporzoom updated\n', 'utf8');
  fs.writeFileSync(path.join(updatedSource, 'new.txt'), 'new file\n', 'utf8');
  const updatedZip = path.join(workspace, 'sample-updated.zip');
  await ArchiveService.create(updatedZip, [updatedSource], {
    format: 'zip',
    compressionLevel: 6,
    updateMode: 'add',
  });
  const diff = await DiffService.diff(zipPath, updatedZip);
  results.push({
    check: 'diff',
    success: diff.hasChanges,
    details: `added=${diff.added.length} removed=${diff.removed.length} changed=${diff.changed.length}`,
  });

  const benchmarkLevels = process.platform === 'win32' ? [6] : [1];
  const benchmark = await BenchmarkService.runSuite({
    formats: ['zip', 'tarGz', 'tarBz2', 'tarXz'],
    levels: benchmarkLevels,
    dataSizeBytes: 128 * 1024,
  });
  results.push({
    check: 'benchmark',
    success: benchmark.results.length > 0,
    details: `${benchmark.results.length} result(s), ${benchmark.failures.length} skipped`,
  });

  ArchiveWorkflowService.cleanupTemporaryDragExports();

  const failed = results.filter((entry) => !entry.success);
  for (const entry of results) {
    console.log(`${entry.success ? 'PASS' : 'FAIL'}  ${entry.check}  ${entry.details}`);
  }

  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
