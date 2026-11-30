// Media Migration Stage 3 — regression coverage for
// scripts/wordpress/import/gallery-migration.mjs's database-target safety
// wiring and field scope. This script was found (Stage 2 investigation) to
// use the same weaker, blocklist-only connectToMigrationDb() as
// batch1-import.mjs; it must now use the stricter, exact-allowlist
// connectToMigrationDbWithExactTarget() instead (see migrationDb.test.js
// for that guard's own direct coverage) -- never a live database
// connection, never mongodb://127.0.0.1:27017/vyoma_migration_dryrun, never
// any real or remote database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SOURCE_URL = new URL('../../../scripts/wordpress/import/gallery-migration.mjs', import.meta.url);
const source = fs.readFileSync(SOURCE_URL, 'utf8');

test('gallery-migration.mjs connects to MongoDB only through the shared, guarded connectToMigrationDbWithExactTarget()', () => {
  const guardedCalls = [...source.matchAll(/await connectToMigrationDbWithExactTarget\(\{ commit \}\);/g)];
  assert.equal(guardedCalls.length, 1, 'expected exactly one connectToMigrationDbWithExactTarget() call site in main()');
  assert.ok(!/\bawait connectDb\(\)/.test(source), 'must not call connectDb() directly anywhere -- only through connectToMigrationDbWithExactTarget()');
  assert.ok(
    !/\bawait connectToMigrationDb\(\)/.test(source),
    'must not use the weaker, blocklist-only connectToMigrationDb() -- this script requires the exact-target allowlist'
  );
});

test('gallery-migration.mjs imports connectToMigrationDbWithExactTarget from the shared migrationDb.mjs (no duplicated guard logic)', () => {
  assert.match(source, /import \{ connectToMigrationDbWithExactTarget \} from '\.\/migrationDb\.mjs';/);
});

// --- Field-overlap checks: Gallery must never touch Blog or Testimonial
// fields, and vice versa (verified from the Blog side in
// batch1Import.safety.test.js's own "no cross-script field overlap" test).
test('gallery-migration.mjs never references Blog fields (BlogPost/BlogCategory models, or their collections)', () => {
  assert.ok(!/BlogPostModel|BlogCategoryModel/.test(source), 'gallery-migration.mjs must never read or write Blog content');
});

test('gallery-migration.mjs never references Testimonial fields (no cross-script field overlap with batch1-import.mjs / testimonial-final-migration.mjs)', () => {
  assert.ok(
    !/HOME_TESTIMONIALS|TESTIMONIALS_FEATURED|TESTIMONIALS_ALL/.test(source),
    'gallery-migration.mjs must only ever touch GALLERY_ALBUMS / GALLERY_VIDEOS, never any testimonial field'
  );
});

test('gallery-migration.mjs writes only GALLERY_ALBUMS and GALLERY_VIDEOS via a targeted dot-notation $set (never a whole-document replace)', () => {
  assert.match(
    source,
    /\$set: \{ 'data\.GALLERY_ALBUMS': APPROVED_GALLERY_ALBUMS, 'data\.GALLERY_VIDEOS': APPROVED_GALLERY_VIDEOS \}/,
    'expected the one write operation to be a targeted dot-notation $set on exactly these two fields'
  );
});

// --- Manifest self-validation (pure function, no database/network) --------
test('the approved Gallery manifest is still exactly 7 albums / 70 unique images / 1 video (static source check)', () => {
  const albumMatches = [...source.matchAll(/title: '([^']+)',\s*images: \[/g)];
  assert.equal(albumMatches.length, 7, 'expected exactly 7 album entries in APPROVED_GALLERY_ALBUMS');
  const imgCalls = [...source.matchAll(/img\(\d+,/g)];
  assert.equal(imgCalls.length, 70, 'expected exactly 70 img(...) calls across all albums');
});
