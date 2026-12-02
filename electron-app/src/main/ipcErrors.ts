/**
 * Electron drops custom error classes and properties over IPC: the renderer
 * only gets `message`. Errors that carry a string `code` (PasswordRequiredError,
 * IncorrectPasswordError, SkippedExistingFilesError, ...) are re-thrown with
 * their code, message and extra fields encoded in the message, and the
 * renderer decodes them (src/renderer/utils/appError.ts).
 */
export const IPC_ERROR_MARKER = 'ZOZ_IPC_ERROR::';

export interface SerializedIpcError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export function serializeIpcError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const code = (error as { code?: unknown }).code;
  if (typeof code !== 'string' || code.length === 0) return error;

  const details: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(error)) {
    if (key !== 'code' && key !== 'message' && key !== 'name' && key !== 'stack') {
      details[key] = value;
    }
  }

  const payload: SerializedIpcError = { code, message: error.message };
  if (Object.keys(details).length > 0) payload.details = details;

  let encoded: string;
  try {
    encoded = JSON.stringify(payload);
  } catch {
    encoded = JSON.stringify({ code, message: error.message });
  }
  return new Error(IPC_ERROR_MARKER + encoded);
}
