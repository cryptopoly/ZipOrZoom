/** Decodes errors from main (see src/main/ipcErrors.ts). Pure: no DOM, no store. */
export const IPC_ERROR_MARKER = 'ZOZ_IPC_ERROR::';

export const ErrorCode = {
  PasswordRequired: 'passwordRequired',
  IncorrectPassword: 'incorrectPassword',
  SkippedExistingFiles: 'skippedExistingFiles',
} as const;

export interface AppError {
  code?: string;
  message: string;
  details?: Record<string, unknown>;
}

/** An error the renderer raises itself but wants handled like a main-process one. */
export class CodedError extends Error {
  constructor(readonly code: string, message: string, readonly details?: Record<string, unknown>) {
    super(message);
    this.name = 'CodedError';
  }
}

const REMOTE_PREFIX = /^Error invoking remote method '[^']+': (?:\w*Error: )?/;

export function parseAppError(error: unknown, fallback = 'Something went wrong'): AppError {
  if (error instanceof CodedError) {
    return { code: error.code, message: error.message || fallback, details: error.details };
  }
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const cleaned = raw.replace(REMOTE_PREFIX, '').trim();

  const markerAt = cleaned.indexOf(IPC_ERROR_MARKER);
  if (markerAt >= 0) {
    try {
      const payload = JSON.parse(cleaned.slice(markerAt + IPC_ERROR_MARKER.length)) as Partial<AppError>;
      if (typeof payload.code === 'string') {
        return {
          code: payload.code,
          message: typeof payload.message === 'string' && payload.message ? payload.message : fallback,
          details: payload.details && typeof payload.details === 'object' ? payload.details : undefined,
        };
      }
    } catch {
      // Fall through to the plain message.
    }
    return { message: fallback };
  }

  return { message: cleaned || fallback };
}

/** Readable message from an IPC error (drops Electron's prefix and decodes typed errors). */
export function toErrorMessage(error: unknown, fallback: string): string {
  return parseAppError(error, fallback).message;
}

export function errorCode(error: unknown): string | undefined {
  return parseAppError(error).code;
}

export function isPasswordError(error: unknown): boolean {
  const code = errorCode(error);
  return code === ErrorCode.PasswordRequired || code === ErrorCode.IncorrectPassword;
}

/** File names a SkippedExistingFilesError reported, or null for any other error. */
export function skippedFiles(error: unknown): string[] | null {
  const parsed = parseAppError(error);
  if (parsed.code !== ErrorCode.SkippedExistingFiles) return null;
  const skipped = parsed.details?.skipped;
  return Array.isArray(skipped) ? skipped.filter((name): name is string => typeof name === 'string') : [];
}
