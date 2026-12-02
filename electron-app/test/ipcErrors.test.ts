// Typed errors must keep their code when they cross IPC.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { serializeIpcError } from '../src/main/ipcErrors';
import {
  IncorrectPasswordError,
  PasswordRequiredError,
  SkippedExistingFilesError,
} from '../src/main/services/processError';
import { ErrorCode, errorCode, isPasswordError, parseAppError, skippedFiles, toErrorMessage } from '../src/renderer/utils/appError';

/** What the renderer sees after ipcMain.handle rejects with `error`. */
function overIpc(error: unknown, channel = 'archive:list'): Error {
  const thrown = serializeIpcError(error) as Error;
  return new Error(`Error invoking remote method '${channel}': Error: ${thrown.message}`);
}

test('password errors keep their codes', () => {
  const required = overIpc(new PasswordRequiredError());
  assert.equal(errorCode(required), ErrorCode.PasswordRequired);
  assert.equal(toErrorMessage(required, 'x'), 'This archive is password protected');
  assert.equal(isPasswordError(required), true);

  const wrong = overIpc(new IncorrectPasswordError());
  assert.equal(errorCode(wrong), ErrorCode.IncorrectPassword);
  assert.equal(toErrorMessage(wrong, 'x'), 'Incorrect password');
});

test('skipped files travel as details', () => {
  const names = ['a.txt', 'dir/b "quoted".txt', 'ünïcode.md'];
  const error = overIpc(new SkippedExistingFilesError(names), 'archive:extract');
  assert.equal(errorCode(error), ErrorCode.SkippedExistingFiles);
  assert.deepEqual(skippedFiles(error), names);
  assert.match(toErrorMessage(error, 'x'), /3 existing file/);
  assert.equal(skippedFiles(overIpc(new PasswordRequiredError())), null);
});

test('plain errors pass through unchanged', () => {
  const plain = new Error('disk full');
  assert.equal(serializeIpcError(plain), plain);
  const error = overIpc(plain);
  assert.equal(errorCode(error), undefined);
  assert.equal(toErrorMessage(error, 'x'), 'disk full');
  assert.equal(serializeIpcError('text'), 'text');
});

test('node errors with codes keep their message', () => {
  const enoent = Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT', path: '/x' });
  const parsed = parseAppError(overIpc(enoent));
  assert.equal(parsed.code, 'ENOENT');
  assert.equal(parsed.message, 'ENOENT: no such file');
  assert.deepEqual(parsed.details, { path: '/x' });
});

test('fallbacks for empty or garbled messages', () => {
  assert.equal(toErrorMessage(new Error(''), 'Fallback'), 'Fallback');
  assert.equal(toErrorMessage(new Error('ZOZ_IPC_ERROR::{not json'), 'Fallback'), 'Fallback');
  assert.equal(toErrorMessage(undefined, 'Fallback'), 'Fallback');
});
