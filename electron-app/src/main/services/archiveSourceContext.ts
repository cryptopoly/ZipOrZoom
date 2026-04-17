import * as path from 'path';

export interface ArchiveSourceContext {
  cwd: string;
  inputs: string[];
}

export function resolveArchiveSourceContext(sources: string[]): ArchiveSourceContext {
  if (sources.length === 0) {
    throw new Error('No input files or folders were provided.');
  }

  const resolvedSources = Array.from(
    new Set(
      sources
        .map((source) => path.resolve(source))
        .filter((source) => source.length > 0)
    )
  );

  if (resolvedSources.length === 0) {
    throw new Error('No valid input files or folders were provided.');
  }

  let cwd = path.dirname(resolvedSources[0]);
  while (!resolvedSources.every((source) => isWithinPath(source, cwd))) {
    const parent = path.dirname(cwd);
    if (parent === cwd) {
      break;
    }
    cwd = parent;
  }

  const inputs = resolvedSources.map((source) => {
    const relativePath = path.relative(cwd, source);
    return relativePath || path.basename(source);
  });

  return { cwd, inputs };
}

function isWithinPath(targetPath: string, parentPath: string): boolean {
  const relativePath = path.relative(parentPath, targetPath);
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}
