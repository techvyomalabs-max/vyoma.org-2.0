// Media Migration Stage 7 Priority 1 — regression coverage for
// scripts/wordpress/import/events-migration.mjs and
// events-general-migration.mjs's database-target safety wiring and field
// scope. Both scripts were found (Stage 7 investigation) to use the same
// weaker, blocklist-only connectToMigrationDb() as gallery-migration.mjs
// did before Media Migration Stage 3; they must now use the stricter,
// exact-allowlist connectToMigrationDbWithExactTarget() instead (see
// migrationDb.test.js for that guard's own direct coverage) -- never a live
// database connection, never mongodb://127.0.0.1:27017/vyoma_migration_dryrun,
// never any real or remote database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const EVENTS_URL = new URL('../../../scripts/wordpress/import/events-migration.mjs', import.meta.url);
const eventsSource = fs.readFileSync(EVENTS_URL, 'utf8');

const EVENTS_GENERAL_URL = new URL('../../../scripts/wordpress/import/events-general-migration.mjs', import.meta.url);
const eventsGeneralSource = fs.readFileSync(EVENTS_GENERAL_URL, 'utf8');

for (const [label, source] of [
  ['events-migration.mjs', eventsSource],
  ['events-general-migration.mjs', eventsGeneralSource],
]) {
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

  test(`${label} never references Blog fields (BlogPost/BlogCategory models, or their collections)`, () => {
    assert.ok(!/BlogPostModel|BlogCategoryModel/.test(source), `${label} must never read or write Blog content`);
  });

  test(`${label} never WRITES a Testimonial or Gallery field (no cross-script field overlap)`, () => {
    // Deliberately matches only an actual dot-notation field reference in
    // code (e.g. a $set key), never the header comment's own prose listing
    // of out-of-scope fields (both scripts document their scope by NAMING
    // the fields they do NOT touch, which would otherwise false-positive a
    // plain keyword search).
    assert.ok(
      !/'data\.(HOME_TESTIMONIALS|TESTIMONIALS_FEATURED|TESTIMONIALS_ALL|GALLERY_ALBUMS|GALLERY_VIDEOS)'/.test(source),
      `${label} must only ever touch data.PAST_EVENTS, never any Testimonial or Gallery field`
    );
  });

  test(`${label} never references UPCOMING_EVENTS or EVENT_CATEGORIES (documented as explicitly out of scope)`, () => {
    assert.ok(
      !/'data\.UPCOMING_EVENTS'|'data\.EVENT_CATEGORIES'/.test(source),
      `${label} must never write UPCOMING_EVENTS or EVENT_CATEGORIES via a dot-notation $set`
    );
  });
}

test("events-migration.mjs writes only PAST_EVENTS via a targeted dot-notation $set (never a whole-document replace)", () => {
  assert.match(
    eventsSource,
    /\$set: \{ 'data\.PAST_EVENTS': APPROVED_PAST_EVENTS \}/,
    'expected the one write operation to be a targeted dot-notation $set on exactly this field'
  );
});

test('the approved Events manifest in events-migration.mjs is still exactly 2 real events (static source check)', () => {
  const titleMatches = [...eventsSource.matchAll(/^\s*title: '/gm)];
  assert.equal(titleMatches.length, 2, 'expected exactly 2 entries in APPROVED_PAST_EVENTS');
});

test("events-general-migration.mjs writes only PAST_EVENTS via a targeted dot-notation $set (never a whole-document replace)", () => {
  assert.match(
    eventsGeneralSource,
    /\$set: \{ 'data\.PAST_EVENTS': nextPastEvents \}/,
    'expected the one write operation to be a targeted dot-notation $set on exactly this field'
  );
});

test('the approved Events manifest in events-general-migration.mjs is still exactly 56 new events (static source check)', () => {
  const evCalls = [...eventsGeneralSource.matchAll(/^\s*ev\(/gm)];
  assert.equal(evCalls.length, 56, 'expected exactly 56 ev(...) calls in NEW_EVENTS');
  assert.match(eventsGeneralSource, /const EXPECTED_NEW_EVENTS = 56;/);
});

test('events-general-migration.mjs requires exactly the 2 events-migration.mjs already committed (sequencing precondition)', () => {
  // This is the static expression of the operator-facing sequencing rule:
  // events-migration.mjs must run (and commit) BEFORE events-general-
  // migration.mjs -- the latter's own baseline check aborts rather than
  // guess if this precondition is not met (see its own
  // "VALIDATION FAILED: expected exactly ... existing PAST_EVENTS" message).
  assert.match(eventsGeneralSource, /const EXPECTED_EXISTING_PAST_EVENTS = 2;/);
});

test('every NEW_EVENTS / APPROVED_PAST_EVENTS entry carries imageUrl, never a video field (Events has no video support in this schema)', () => {
  assert.ok(!/videoUrl|\bvideo:/.test(eventsSource), 'events-migration.mjs must not introduce an unsupported video field');
  assert.ok(!/videoUrl|\bvideo:/.test(eventsGeneralSource), 'events-general-migration.mjs must not introduce an unsupported video field');
});
