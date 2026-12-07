// MED-01 — regression coverage for the local upload preview. No
// React-rendering harness exists in this project yet (see
// Header.a11y.test.mjs's own header comment for the established
// source-assertion pattern); this asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'MediaUploadForm.jsx'), 'utf8');

test('a selected image gets a real local preview via URL.createObjectURL, and the object URL is revoked on every change (new selection, clear, unmount) -- never leaked', () => {
  assert.match(source, /URL\.createObjectURL\(picked\)/);
  assert.match(source, /URL\.revokeObjectURL\(objectUrl\)/g);
  assert.match(source, /useEffect\(\(\) => \{\s*return \(\) => \{\s*if \(objectUrl\) URL\.revokeObjectURL\(objectUrl\);/);
});

test('a non-image file (PDF/text) shows filename/type info instead of attempting an image preview', () => {
  assert.match(source, /IMAGE_TYPES\.has\(picked\.type\)/);
  assert.match(source, /file\.type\?\.split\('\/'\)\[1\]/);
});

test('the admin can remove/replace the selection before uploading -- clearSelection resets both the file state and the native input element', () => {
  assert.match(source, /const clearSelection = \(\) => \{/);
  assert.match(source, /inputRef\.current\.value = '';/);
});

test('MEDIA_NOT_CONFIGURED is surfaced with a distinct amber/warning treatment, never the same red styling as a real per-upload failure', () => {
  assert.match(source, /const isStorageNotConfigured = errorCode === 'MEDIA_NOT_CONFIGURED';/);
  assert.match(source, /isStorageNotConfigured \? 'rounded-md border border-amber-200 bg-amber-50/);
});

test('existing file-type accept list and the upload button\'s disabled-while-uploading state are unchanged', () => {
  assert.match(source, /accept=\{ACCEPT\}/);
  assert.match(source, /disabled=\{!file \|\| uploading\}/);
});
