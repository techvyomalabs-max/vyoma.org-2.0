// Donation Scheme Images QA remediation — regression coverage for
// scripts/wordpress/import/donation-scheme-images-migration.mjs's
// database-target safety wiring and field scope. Found (QA investigation
// into "/donate — Choose a scheme: all 9 schemes missing their images")
// to use the same weaker, blocklist-only connectToMigrationDb() as every
// other script before its own Stage 7 / Media QA upgrade; it must now use
// the stricter, exact-allowlist connectToMigrationDbWithExactTarget()
// instead (see migrationDb.test.js for that guard's own direct coverage)
// -- never a live database connection, never
// mongodb://127.0.0.1:27017/vyoma_migration_dryrun, never any real or
// remote database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SCRIPT_URL = new URL('../../../scripts/wordpress/import/donation-scheme-images-migration.mjs', import.meta.url);
const source = fs.readFileSync(SCRIPT_URL, 'utf8');

test('connects to MongoDB only through the shared, guarded connectToMigrationDbWithExactTarget()', () => {
  const guardedCalls = [...source.matchAll(/await connectToMigrationDbWithExactTarget\(\{ commit \}\);/g)];
  assert.equal(guardedCalls.length, 1, 'expected exactly one connectToMigrationDbWithExactTarget() call site in main()');
  assert.ok(!/\bawait connectDb\(\)/.test(source), 'must not call connectDb() directly -- only through connectToMigrationDbWithExactTarget()');
  assert.ok(
    !/\bawait connectToMigrationDb\(\)/.test(source),
    'must not use the weaker, blocklist-only connectToMigrationDb() -- this script requires the exact-target allowlist'
  );
});

test('imports connectToMigrationDbWithExactTarget from the shared migrationDb.mjs (no duplicated guard logic)', () => {
  assert.match(source, /import \{ connectToMigrationDbWithExactTarget \} from '\.\/migrationDb\.mjs';/);
  assert.ok(!/const\s+PROTECTED_DB_NAMES/.test(source), 'must not define its own copy of PROTECTED_DB_NAMES');
  assert.ok(!/function\s+assertSafeDatabaseTarget/.test(source), 'must not define its own copy of assertSafeDatabaseTarget');
});

test('only runs main() on direct CLI invocation, never as an import side effect', () => {
  assert.match(
    source,
    /const isDirectCliInvocation = process\.argv\[1\] && import\.meta\.url === pathToFileURL\(process\.argv\[1\]\)\.href;/
  );
  const guardIdx = source.indexOf('if (isDirectCliInvocation)');
  const mainCallIdx = source.indexOf('main().catch');
  assert.ok(guardIdx !== -1 && mainCallIdx !== -1, 'must have both the guard and the main().catch call');
  assert.ok(guardIdx < mainCallIdx, 'main() must only run inside the isDirectCliInvocation guard');
});

test('writes only `image` on DonationScheme documents, via a targeted $set, never name/description/note/amountOptions/paymentMode/status/displayOrder', () => {
  assert.match(source, /\$set: \{ image: \{ url \} \} ?\}\);/, 'expected a targeted $set of only the image field');
  assert.ok(!/\$set:\s*\{[^}]*\b(name|description|note|amountOptions|paymentMode|status|displayOrder)\b/.test(source), 'must never write any field other than image');
});

test('never touches any Content document, Media key, or any model other than DonationSchemeModel', () => {
  assert.ok(!/ContentModel/.test(source), 'must never import or reference ContentModel');
  assert.ok(!/'data\.[A-Z_]+'/.test(source), 'must never reference a Content data key');
  assert.match(source, /import \{ DonationSchemeModel \} from '\.\.\/\.\.\/\.\.\/src\/modules\/donations\/donationScheme\.model\.js';/);
});

test('the 9-scheme image mapping covers exactly the 9 real scheme slugs, with no placeholder/unrelated URLs', () => {
  const EXPECTED_SLUGS = [
    'guru-dakshina',
    'vidya-danam',
    'grantha-danam',
    'vidyarthi-nidhi',
    'sabha-ujjivanam',
    'anna-danam',
    'bala-gurukulam',
    'events-and-projects',
    'general-donation',
  ];
  const mappingMatch = source.match(/const SCHEME_IMAGES = \{([\s\S]*?)\};/);
  assert.ok(mappingMatch, 'expected a SCHEME_IMAGES object literal');
  const entries = [...mappingMatch[1].matchAll(/'([a-z0-9-]+)':\s*'(https:\/\/vyoma\.org\/wp-content\/uploads\/[^']+)'/g)];
  assert.equal(entries.length, 9, 'expected exactly 9 scheme-image entries');
  const slugs = entries.map((m) => m[1]).sort();
  assert.deepEqual(slugs, [...EXPECTED_SLUGS].sort(), 'mapping must cover exactly the 9 real scheme slugs, no more, no less');
  for (const [, , url] of entries) {
    assert.match(url, /^https:\/\/vyoma\.org\/wp-content\/uploads\//, 'every source image URL must be a real vyoma.org upload, never an invented/unrelated host');
  }
});

test('never references Corpus Fund / Join Us content or the samrakshananidhi page (confirmed out of scope for this donation-scheme fix)', () => {
  assert.ok(!/corpus[-_]?fund/i.test(source));
  assert.ok(!/samrakshananidhi/i.test(source));
});

test('aborts (never overwrites blindly) when a scheme already has an unexpected, non-null, non-matching image', () => {
  assert.match(source, /VALIDATION FAILED: some schemes already have an unexpected `image` value/);
});

test('treats "all schemes already have the correct image" as a safe no-op re-run, not a failure', () => {
  assert.match(source, /All schemes already have the correct image -- nothing to do \(safe re-run \/ already migrated\)\./);
});

test('writes its pre-change backup before any write, and only inside the --commit branch', () => {
  const backupIdx = source.indexOf('fs.writeFileSync(backupPath');
  const commitLoopIdx = source.indexOf('for (const [slug, url] of Object.entries(SCHEME_IMAGES))');
  assert.ok(backupIdx !== -1 && commitLoopIdx !== -1);
  assert.ok(backupIdx < commitLoopIdx, 'backup must be written before the write loop');
});

test('importing the module opens no database connection as a side effect', async () => {
  const mongoose = (await import('mongoose')).default;
  const before = mongoose.connection.readyState;
  await import(SCRIPT_URL.href);
  assert.equal(mongoose.connection.readyState, before, 'importing must not change the connection state');
  assert.equal(mongoose.connection.readyState, 0, 'no connection should exist merely from importing');
});
