export function formatProcessFailure(
  context: string,
  result: {
    exitCode: number;
    stderr: string;
    stdout?: string;
  }
): string {
  const details = [result.stderr, result.stdout]
    .map((value) => value?.trim() ?? '')
    .filter((value) => value.length > 0)
    .join('\n')
    .trim();

  if (details.length > 0) {
    return `${context}: ${details}`;
  }

  return `${context} (exit code ${result.exitCode})`;
}

/** The archive (or its listing) is encrypted and no password was supplied. */
export class PasswordRequiredError extends Error {
  readonly code = 'passwordRequired';
  constructor(message = 'This archive is password protected') {
    super(message);
    this.name = 'PasswordRequiredError';
  }
}

/** Extraction finished but existing files were left alone (overwrite disabled). */
export class SkippedExistingFilesError extends Error {
  readonly code = 'skippedExistingFiles';
  constructor(readonly skipped: string[]) {
    const preview = skipped.slice(0, 5).join(', ');
    const more = skipped.length > 5 ? `, and ${skipped.length - 5} more` : '';
    super(`Extraction finished, but ${skipped.length} existing file(s) were not overwritten: ${preview}${more}`);
    this.name = 'SkippedExistingFilesError';
  }
}

/** The format cannot be handled on this platform (e.g. brotli on Windows). */
export class UnsupportedFormatError extends Error {
  readonly code = 'unsupportedFormat';
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedFormatError';
  }
}

/** A password was supplied but the tool rejected it. */
export class IncorrectPasswordError extends Error {
  readonly code = 'incorrectPassword';
  constructor(message = 'Incorrect password') {
    super(message);
    this.name = 'IncorrectPasswordError';
  }
}
