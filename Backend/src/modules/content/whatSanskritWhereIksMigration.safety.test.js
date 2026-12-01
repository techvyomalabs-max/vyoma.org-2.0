// Media QA remediation — regression coverage for
// scripts/wordpress/import/what-sanskrit-migration.mjs and
// where-iks-{a,b,c}-series-migration.mjs's database-target safety wiring
// and field scope. All four were found (QA investigation into "What
// Sanskrit showing 0 entries" / "Where IKS resource directory not
// migrated") to use the same weaker, blocklist-only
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
  'what-sanskrit-migration.mjs': new URL('../../../scripts/wordpress/import/what-sanskrit-migration.mjs', import.meta.url),
  'where-iks-a-series-migration.mjs': new URL('../../../scripts/wordpress/import/where-iks-a-series-migration.mjs', import.meta.url),
  'where-iks-b-series-migration.mjs': new URL('../../../scripts/wordpress/import/where-iks-b-series-migration.mjs', import.meta.url),
  'where-iks-c-series-migration.mjs': new URL('../../../scripts/wordpress/import/where-iks-c-series-migration.mjs', import.meta.url),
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

  test(`${label} never references Testimonial, Gallery, Events, Newsletter, or Press fields (no cross-script field overlap)`, () => {
    assert.ok(
      !/'data\.(HOME_TESTIMONIALS|TESTIMONIALS_FEATURED|TESTIMONIALS_ALL|GALLERY_ALBUMS|GALLERY_VIDEOS|PAST_EVENTS|UPCOMING_EVENTS|NEWSLETTER_LATEST|NEWSLETTER_ARCHIVE|NEWSLETTER_SPECIAL|PRESS_RADIO|PRESS_CLIPPING_SECTIONS)'/.test(source),
      `${label} must only ever touch its own What-Sanskrit/Where-IKS fields`
    );
  });

  test(`${label} never references Blog fields (BlogPost/BlogCategory models, or their collections)`, () => {
    assert.ok(!/BlogPostModel|BlogCategoryModel/.test(source), `${label} must never read or write Blog content`);
  });

  test(`${label} never touches Where-Sanskrit's RESOURCE_CATEGORIES/RESOURCE_ROWS (documented as explicitly out of scope)`, () => {
    assert.ok(!/\$set: \{[^}]*'data\.RESOURCE_(CATEGORIES|ROWS)'/.test(source), `${label} must never write Where-Sanskrit's fields`);
  });
}

test('what-sanskrit-migration.mjs writes only WHAT_SANSKRIT_CATEGORIES / WHAT_SANSKRIT_ROWS via a targeted dot-notation $set', () => {
  assert.match(
    sources['what-sanskrit-migration.mjs'],
    /\$set: \{ 'data\.WHAT_SANSKRIT_CATEGORIES': APPROVED_WHAT_SANSKRIT_CATEGORIES, 'data\.WHAT_SANSKRIT_ROWS': APPROVED_WHAT_SANSKRIT_ROWS \}/
  );
});

test('what-sanskrit-migration.mjs never references WHERE_IKS fields (separate migration, separate scope)', () => {
  assert.ok(!/WHERE_IKS/.test(sources['what-sanskrit-migration.mjs']));
});

for (const label of ['where-iks-a-series-migration.mjs', 'where-iks-b-series-migration.mjs', 'where-iks-c-series-migration.mjs']) {
  test(`${label} writes only WHERE_IKS_SERIES / WHERE_IKS_CATEGORIES / WHERE_IKS_ROWS via a targeted dot-notation $set (additive merge, never a whole-document replace)`, () => {
    assert.match(
      sources[label],
      /\$set: \{ 'data\.WHERE_IKS_SERIES': WHERE_IKS_SERIES, 'data\.WHERE_IKS_CATEGORIES': nextState\[type\]\.categories, 'data\.WHERE_IKS_ROWS': nextState\[type\]\.rows \}/
    );
  });

  test(`${label} never reads or writes a WHAT_SANSKRIT field (separate migration, separate scope; a documentation mention of the field name in a comment is fine)`, () => {
    assert.ok(!/'data\.WHAT_SANSKRIT_(CATEGORIES|ROWS)'/.test(sources[label]), `${label} must never reference the actual WHAT_SANSKRIT_CATEGORIES/ROWS data keys`);
    assert.ok(!/\.data\.WHAT_SANSKRIT_(CATEGORIES|ROWS)\b/.test(sources[label]), `${label} must never read docs[...].data.WHAT_SANSKRIT_CATEGORIES/ROWS`);
  });
}

test('the three where-iks series scripts each own a disjoint set of categories (no two scripts approve the same category key)', () => {
  const categoryBlockRe = /const APPROVED_[ABC]_CATEGORIES = \[([\s\S]*?)\];/;
  const extractCategories = (source) => {
    const match = source.match(categoryBlockRe);
    assert.ok(match, 'expected an APPROVED_[ABC]_CATEGORIES array literal');
    return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  };
  const aCats = extractCategories(sources['where-iks-a-series-migration.mjs']);
  const bCats = extractCategories(sources['where-iks-b-series-migration.mjs']);
  const cCats = extractCategories(sources['where-iks-c-series-migration.mjs']);

  assert.equal(aCats.length, 4);
  assert.equal(bCats.length, 16);
  assert.equal(cCats.length, 9);

  const all = [...aCats, ...bCats, ...cCats];
  assert.equal(all.length, 29, 'A + B + C series categories must total exactly 29 (the full taxonomy)');
  assert.equal(new Set(all).size, 29, 'no category name may be claimed by more than one series script');
});
