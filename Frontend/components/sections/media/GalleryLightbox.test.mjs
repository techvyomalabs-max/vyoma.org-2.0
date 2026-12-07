// GAL-02 — regression coverage for removing the grey/blurred side and
// top/bottom extensions around Gallery photos that don't match their
// container's aspect ratio. Root cause: both the album-cover thumbnail and
// the lightbox's full-album detail photos used SmartImage with its
// default fit ("contain"), which fills any leftover letterboxed space with
// a blurred, darkened copy of the same photo -- that blurred fallback is
// what read as "grey or blurred side backgrounds." fit="flat" shows the
// exact, authentic photo via object-contain (never cropped, never
// stretched) and fills leftover space with a real solid colour matching
// each image's own real surroundings instead (white for the album-grid
// card, this modal's own dark colour for the full-screen lightbox).
// GalleryLightbox.jsx is a client component with no React-rendering
// harness in this project (see Header.a11y.test.mjs's own header comment
// for the same source-assertion convention); this asserts the real source
// text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'GalleryLightbox.jsx'), 'utf8');

test('the album-cover thumbnail uses fit="flat" with a white backdrop matching its own card -- never the default blurred-copy fallback', () => {
  assert.match(source, /<SmartImage src=\{images\[0\]\.url\} alt=\{images\[0\]\.alt \|\| album\.title\} fit="flat" backdropColor="#ffffff" \/>/);
});

test('the full-screen lightbox\'s album photos use fit="flat" with a dark backdrop matching this modal\'s own real background colour, not a jarring white box on a dark modal', () => {
  assert.match(source, /<SmartImage src=\{img\.url\} alt=\{img\.alt \|\| openAlbum\.title\} fit="flat" backdropColor="#0b1420" \/>/);
  // The flat backdrop is the modal's own literal colour, not a separately
  // invented one -- the modal's own className already uses this value.
  assert.match(source, /bg-\[rgba\(11,20,32,0\.92\)\]/);
});

test('video thumbnails are unaffected -- they already use a plain object-cover <img>, never SmartImage\'s blur fallback, so nothing there needed changing', () => {
  assert.match(source, /className="h-full w-full object-cover"/);
  assert.doesNotMatch(source, /<SmartImage[^>]*video/);
});

test('captions, album titles, photo counts, the Escape-to-close handler, and the close button are all unchanged -- this is a fit/backdrop-only fix', () => {
  assert.match(source, /\{img\.caption && /);
  assert.match(source, /\{openAlbum\.title\}/);
  assert.match(source, /\{albumPhotoCount\(openAlbum\) \|\| 6\} photos/);
  assert.match(source, /if \(e\.key === 'Escape'\) setOpenAlbum\(null\);/);
  assert.match(source, /aria-label="Close"/);
});

test('no new image-processing dependency or automatic background removal was introduced -- this is a pure CSS/props change reusing the existing SmartImage component', () => {
  assert.doesNotMatch(source, /BACKGROUND_REMOVAL|sharp\(|import .*sharp/);
});
