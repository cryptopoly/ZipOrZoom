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

/** A password was supplied but the tool rejected it. */
export class IncorrectPasswordError extends Error {
  readonly code = 'incorrectPassword';
  constructor(message = 'Incorrect password') {
    super(message);
    this.name = 'IncorrectPasswordError';
  }
}
