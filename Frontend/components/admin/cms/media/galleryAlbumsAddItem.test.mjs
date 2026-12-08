// CMS-01 — regression coverage confirming GalleryAlbumsForm's album list
// AND its nested image list both rely on RepeatableList's shared, now-fixed
// default (cloneLastItem: false) rather than ever cloning the previous
// album/image's own url/caption/alt. No React-rendering harness exists in
// this project (see Header.a11y.test.mjs's own header comment); this
// asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'GalleryAlbumsForm.jsx'), 'utf8');

test('neither the outer album list nor the nested image list opts into cloneLastItem -- both inherit the shared, now-blank-by-default "+ Add" behavior', () => {
  assert.doesNotMatch(source, /cloneLastItem/);
  assert.match(source, /const NEW_ALBUM = \{ title: '', images: \[\] \};/, 'a new album\'s own template must already be blank');
  assert.match(source, /const NEW_IMAGE = \{ url: '', caption: '', alt: '' \};/, 'a new image\'s own template must already be blank');
});
