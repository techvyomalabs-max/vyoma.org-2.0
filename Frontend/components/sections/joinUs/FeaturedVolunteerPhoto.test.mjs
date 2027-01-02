// Featured Volunteers photo fit (/people/volunteers). Root cause: only one
// volunteer, matched by name, got `object-cover`; every other card went
// through SmartImage fit="flat" (object-contain on a white backdrop), so
// any photo whose shape differed from the portrait frame was letterboxed
// (a near-square upload showed white bands above and below). No React
// rendering harness exists in this project, so these assert the source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const photoSource = fs.readFileSync(path.join(__dirname, 'FeaturedVolunteerPhoto.jsx'), 'utf8');
const pageSource = fs.readFileSync(
  path.join(__dirname, '..', '..', '..', 'app', '(public)', 'people', 'volunteers', 'page.js'),
  'utf8',
);
const featuredSection = pageSource.slice(
  pageSource.indexOf('id="featured-volunteers"'),
  pageSource.indexOf('<VolunteerPhotoShowcase'),
);

test('the featured photo fills its frame with object-cover and a top-biased focal point, never object-contain', () => {
  assert.match(photoSource, /className="block h-full w-full object-cover"/);
  assert.match(photoSource, /objectPosition: FEATURED_VOLUNTEER_PHOTO_POSITION/);
  assert.match(photoSource, /FEATURED_VOLUNTEER_PHOTO_POSITION = '50% 10%'/);
  assert.doesNotMatch(photoSource, /className="[^"]*object-contain/);
});

test('the featured photo stays lazy-loaded and renders nothing without a source', () => {
  assert.match(photoSource, /loading="lazy"/);
  assert.match(photoSource, /decoding="async"/);
  assert.match(photoSource, /if \(!src\) return null;/);
});

test('every featured volunteer card uses the same photo component, with no per-name special case', () => {
  assert.ok(featuredSection.length > 0, 'featured volunteers section found');
  assert.match(featuredSection, /<FeaturedVolunteerPhoto src=\{v\.image\.url\} alt=\{v\.image\?\.alt \|\| v\.name\} \/>/);
  assert.doesNotMatch(featuredSection, /v\.name === '/);
  assert.doesNotMatch(featuredSection, /fit="flat"/);
  assert.doesNotMatch(featuredSection, /<SmartImage/);
});

test('cards without a photo still show the placeholder', () => {
  assert.match(featuredSection, /<ImagePlaceholder src=\{v\.image\?\.url\} alt=\{v\.image\?\.alt \|\| v\.name\} shape="rounded-xl" caption="Photo" \/>/);
});

test('photo frame: 4:3 when stacked on phones/Fold (no fixed 220px strip), unchanged 165x210 beside the text from sm up', () => {
  assert.match(featuredSection, /className="aspect-\[4\/3\] w-full flex-shrink-0 overflow-hidden bg-white p-2 sm:aspect-auto sm:h-\[210px\] sm:w-\[165px\] /);
  assert.doesNotMatch(featuredSection, /h-\[220px\]/);
  // image beside the text from sm up (existing rule, unchanged)
  assert.match(featuredSection, /flex flex-1 flex-col items-stretch sm:flex-row sm:items-start sm:gap-5 sm:p-5/);
});

test('one card per row below lg (iPad 768/820), two per row from lg up as on laptop and desktop', () => {
  assert.match(featuredSection, /className="grid grid-cols-1 gap-6 lg:grid-cols-2"/);
  assert.doesNotMatch(featuredSection, /md:grid-cols-2/);
});
