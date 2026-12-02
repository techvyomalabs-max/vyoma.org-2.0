// Media Migration Stage 7 Priority 3 — regression coverage for
// scripts/wordpress/import/newsletter-migration.mjs,
// newsletter-cover-migration.mjs, and press-media-migration.mjs's
// database-target safety wiring and field scope. All three were found
// (Stage 7 investigation) to use the same weaker, blocklist-only
// connectToMigrationDb() as gallery-migration.mjs did before Media
// Migration Stage 3; they must now use the stricter, exact-allowlist
// connectToMigrationDbWithExactTarget() instead (see migrationDb.test.js
// for that guard's own direct coverage) -- never a live database
// connection, never mongodb://127.0.0.1:27017/vyoma_migration_dryrun,
// never any real or remote database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const FILES = {
  'newsletter-migration.mjs': new URL('../../../scripts/wordpress/import/newsletter-migration.mjs', import.meta.url),
  'newsletter-cover-migration.mjs': new URL('../../../scripts/wordpress/import/newsletter-cover-migration.mjs', import.meta.url),
  'press-media-migration.mjs': new URL('../../../scripts/wordpress/import/press-media-migration.mjs', import.meta.url),
};
const sources = Object.fromEntries(Object.entries(FILES).map(([name, url]) => [name, fs.readFileSync(url, 'utf8')]));

for (const [label, source] of Object.entries(sources)) {
  test(`${label} connects to MongoDB only through the shared, guarded connectToMigrationDbWithExactTarget()`, () => {
    const guardedCalls = [...source.matchAll(/await connectToMigrationDbWithExactTarget\(\{ commit \}\);/g)];
    assert.equal(guardedCalls.length, 1, `expected exactly one connectToMigrationDbWithExactTarget() call site in ${label}'s main()`);
    assert.ok(!/\bawait connectDb\(\)/.test(source), `${label} must not call connectDb() directly -- only through connectToMigrationDbWithExactTarget()`);
    assert.ok(
      !/\bawait connectToMigrationDb\(\)/.test(source),
      `${label} must not use the weaker, blocklist-only connectToMigrationDb() -- this script requires the exact-target allowlist`
    );
  });

  test(`${label} imports connectToMigrationDbWithExactTarget from the shared migrationDb.mjs (no duplicated guard logic)`, () => {
    assert.match(source, /import \{ connectToMigrationDbWithExactTarget \} from '\.\/migrationDb\.mjs';/);
  });

  test(`${label} never references Testimonial, Gallery, or Events fields (no cross-script field overlap)`, () => {
    assert.ok(
      !/'data\.(HOME_TESTIMONIALS|TESTIMONIALS_FEATURED|TESTIMONIALS_ALL|GALLERY_ALBUMS|GALLERY_VIDEOS|PAST_EVENTS|UPCOMING_EVENTS)'/.test(source),
      `${label} must only ever touch its own Newsletter/Press fields`
    );
  });

  test(`${label} never references Blog fields (BlogPost/BlogCategory models, or their collections)`, () => {
    assert.ok(!/BlogPostModel|BlogCategoryModel/.test(source), `${label} must never read or write Blog content`);
  });
}

test('newsletter-migration.mjs writes only NEWSLETTER_LATEST / NEWSLETTER_ARCHIVE / NEWSLETTER_SPECIAL via a targeted dot-notation $set', () => {
  assert.match(
    sources['newsletter-migration.mjs'],
    /\$set: \{ 'data\.NEWSLETTER_LATEST': NEWSLETTER_LATEST, 'data\.NEWSLETTER_ARCHIVE': NEWSLETTER_ARCHIVE, 'data\.NEWSLETTER_SPECIAL': NEWSLETTER_SPECIAL \}/
  );
});

test('newsletter-cover-migration.mjs writes only NEWSLETTER_ARCHIVE via a targeted dot-notation $set (never a whole-document replace)', () => {
  assert.match(sources['newsletter-cover-migration.mjs'], /\$set: \{ 'data\.NEWSLETTER_ARCHIVE': nextArchive \}/);
});

test('press-media-migration.mjs writes only PRESS_RADIO / PRESS_CLIPPING_SECTIONS, and explicitly $unsets the fabricated PRESS_FEATURED / PRESS_CLIPPINGS placeholders', () => {
  const source = sources['press-media-migration.mjs'];
  assert.match(source, /\$set: \{ 'data\.PRESS_RADIO': nextRadio, 'data\.PRESS_CLIPPING_SECTIONS': PRESS_CLIPPING_SECTIONS \}/);
  assert.match(source, /\$unset: \{ 'data\.PRESS_FEATURED': '', 'data\.PRESS_CLIPPINGS': '' \}/);
});

test('press-media-migration.mjs never touches PRESS_PUBLICATIONS (documented as explicitly out of scope)', () => {
  assert.ok(!/'data\.PRESS_PUBLICATIONS'/.test(sources['press-media-migration.mjs']));
});
