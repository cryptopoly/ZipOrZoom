// ziporzoom:// URLs from the Finder extension can also come from any web page,
// so only well-formed requests naming existing local files may pass.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { describePaths, extractHereDestination, parseShellRequestUrl } from '../src/main/shellRequests';
import { tempDir } from './helpers';

const dir = tempDir('zoz-shell');
const zip = path.join(dir, 'a & b+c #1 ü.zip');
const tgz = path.join(dir, 'x.tar.gz');
const text = path.join(dir, 'notes.txt');
const folder = path.join(dir, 'folder');
fs.writeFileSync(zip, 'x');
fs.writeFileSync(tgz, 'x');
fs.writeFileSync(text, 'x');
fs.mkdirSync(folder);

/** Same encoding as HandOffURL.swift: everything but [A-Za-z0-9-._~/] escaped. */
function url(action: string, paths: string[]): string {
  const encode = (p: string) => Array.from(Buffer.from(p, 'utf8'))
    .map((byte) => (/[A-Za-z0-9\-._~/]/.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`))
    .join('');
  return `ziporzoom://${action}?${paths.map((p) => `path=${encode(p)}`).join('&')}`;
}

// Hand-off URLs come from the macOS Finder extension and carry POSIX paths.
const posixOnly = process.platform === 'win32' ? 'skipped: shell hand-off URLs carry POSIX paths (macOS only)' : false;

test('accepts the whole selection with any file name characters', { skip: posixOnly }, () => {
  assert.deepEqual(parseShellRequestUrl(url('compress', [zip, text, folder, zip])), {
    action: 'compress',
    paths: [zip, text, folder],
  });
  assert.deepEqual(parseShellRequestUrl(url('extract', [zip, tgz])), { action: 'extract', paths: [zip, tgz] });
  assert.deepEqual(parseShellRequestUrl(url('open', [`${zip}`])), { action: 'open', paths: [zip] });
  assert.deepEqual(parseShellRequestUrl(url('compress', [`${folder}/`])), { action: 'compress', paths: [folder] });
});

test('rejects unknown actions, schemes and extra path segments', () => {
  assert.equal(parseShellRequestUrl(url('delete', [zip])), null);
  assert.equal(parseShellRequestUrl(url('compress', [zip]).replace('ziporzoom:', 'https:')), null);
  assert.equal(parseShellRequestUrl(url('compress', [zip]).replace('compress?', 'compress/run?')), null);
  assert.equal(parseShellRequestUrl('ziporzoom://compress'), null);
  assert.equal(parseShellRequestUrl('not a url'), null);
  assert.equal(parseShellRequestUrl(`ziporzoom://compress?path=${'a'.repeat(600 * 1024)}`), null);
});

test('rejects relative, traversing, missing and non-archive paths', () => {
  assert.equal(parseShellRequestUrl(url('compress', ['relative.txt'])), null);
  assert.equal(parseShellRequestUrl(url('compress', [`${dir}/../${path.basename(dir)}/notes.txt`])), null);
  assert.equal(parseShellRequestUrl(url('compress', [`${dir}//notes.txt`])), null);
  assert.equal(parseShellRequestUrl(url('compress', [path.join(dir, 'missing.txt')])), null);
  assert.equal(parseShellRequestUrl(url('compress', [`${text}\0`])), null);
  // One bad path rejects the whole request.
  assert.equal(parseShellRequestUrl(url('compress', [text, 'relative.txt'])), null);
  // Extract and open need an existing archive file.
  assert.equal(parseShellRequestUrl(url('extract', [text])), null);
  assert.equal(parseShellRequestUrl(url('extract', [folder])), null);
  assert.equal(parseShellRequestUrl(url('open', [text])), null);
});

test('rejects more than 1000 paths', () => {
  assert.equal(parseShellRequestUrl(url('compress', Array(1001).fill(text))), null);
});

test('extract-here destination strips archive extensions and never reuses a folder', () => {
  const d = path.resolve('/d');
  const taken = new Set([path.join(d, 'x'), path.join(d, 'x 2')]);
  assert.equal(extractHereDestination(path.join(d, 'x.tar.gz'), (p) => taken.has(p)), path.join(d, 'x 3'));
  assert.equal(extractHereDestination(path.join(d, 'y.zip'), () => false), path.join(d, 'y'));
  assert.equal(extractHereDestination(path.join(d, 'Photos.2024.7z'), () => false), path.join(d, 'Photos.2024'));
});

test('describePaths lists a few paths then a count', () => {
  assert.equal(describePaths(['/a', '/b', '/c'], 2), '/a\n/b\n…and 1 more');
});
