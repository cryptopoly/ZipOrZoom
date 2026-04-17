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
