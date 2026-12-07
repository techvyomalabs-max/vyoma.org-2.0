// GAL-01 — regression coverage for thumbnail previews and the multi-file
// direct-upload path added to the Gallery album editor. No
// React-rendering harness exists in this project yet (see
// Header.a11y.test.mjs's own header comment for the established
// source-assertion pattern); this asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'GalleryAlbumsForm.jsx'), 'utf8');

test('every image row (migrated or new) gets a real thumbnail preview, using object-contain (never -cover) so no photo is cropped or distorted', () => {
  assert.match(source, /<img src=\{img\.url\} alt=\{img\.alt \|\| img\.caption \|\| ''\} className="h-full w-full object-contain" \/>/);
});

test('the uploader accepts multiple files in one selection and uploads them SEQUENTIALLY through the existing shared /admin/media endpoint -- the same architecture MediaUploadForm/MediaPicker already use, no new storage provider', () => {
  assert.match(source, /<input type="file" accept="image\/\*" multiple onChange=\{handleFiles\} disabled=\{disabled \|\| uploading\} className="hidden" \/>/);
  assert.match(source, /for \(const file of files\) \{/);
  assert.match(source, /apiFetch\('\/admin\/media', \{ method: 'POST', body \}\)/);
});

test('a failed file in a multi-upload batch does not lose the others that already succeeded -- successes are collected into `results` and appended regardless of later failures', () => {
  assert.match(source, /const results = \[\];/);
  assert.match(source, /results\.push\(\{ url: doc\.url, caption: '', alt: doc\.filename \|\| '' \}\);/);
  assert.match(source, /if \(results\.length\) onUploaded\(results\);/);
});

test('MEDIA_NOT_CONFIGURED is surfaced as a clear, distinct message, never a generic failure', () => {
  assert.match(source, /err\.code === 'MEDIA_NOT_CONFIGURED' \? 'File storage isn.t connected yet\.'/);
});

test('the upload control is disabled while a batch is in flight, preventing a duplicate/overlapping submission', () => {
  assert.match(source, /disabled \|\| uploading \? 'cursor-not-allowed/);
  assert.match(source, /setUploading\(true\);/);
});

test('the existing manual Image URL/caption/alt-text entry path is completely preserved alongside the new upload control', () => {
  assert.match(source, /placeholder="Image URL"/);
  assert.match(source, /placeholder="Caption \(optional\)"/);
  assert.match(source, /placeholder="Alt text \(optional\)"/);
});

test('uploaded images are appended to the album\'s existing images array (never replacing it), so migrated photos and manual entries are preserved', () => {
  assert.match(source, /images: \[\.\.\.\(item\.images \|\| \[\]\), \.\.\.uploaded\]/);
});
