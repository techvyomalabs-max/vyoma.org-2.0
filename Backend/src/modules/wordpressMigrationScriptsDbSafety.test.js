// Task 7H.2 Phase 3 — shared regression coverage for every WordPress
// migration import script under scripts/wordpress/import/ (the 27 scripts
// fixed in this task, plus the 3 already fixed in earlier tasks --
// batch1-import.mjs, batch2-import.mjs, panchatantra-redirect-migration.mjs,
// each of which keeps its own, more detailed test file) and the deploy-time
// scripts/deploy/generate-redirect-manifest.mjs.
//
// Task 7D.33 (Phase 2B) — patrons-migration.mjs, patron-categories-unify-
// migration.mjs, and leadership-awards-images-migration.mjs were
// deliberately moved OFF the shared connectToMigrationDb() and onto a
// separate, stricter guard (migrationTargetGuard.mjs's
// connectToExplicitMigrationTarget(), requiring an explicit
// MIGRATION_TARGET_MONGODB_URI + MIGRATION_TARGET_CONFIRM pointed at exactly
// one allowlisted database, never the app's ambient MONGODB_URI) for this
// specific restoration. Removed from MIGRATION_SCRIPTS below for exactly
// that reason -- this file's own stated purpose is confirming every script
// still wired to the ambient-configuration helper, which is no longer true
// (nor intended to be) for these three. Their correct wiring to the new
// guard, and the new guard's own behavior, has its own dedicated coverage:
// Backend/src/modules/content/migrationTargetGuard.test.js,
// migrationRevision.test.js, patronsRestorationMigrations.test.js, and
// leadershipAwardsImagesMigration.test.js.
//
// Media Migration Stage 3 — gallery-migration.mjs moved OFF the shared,
// blocklist-only connectToMigrationDb() for the same reason as the three
// scripts above: it is now commit-capable against the one approved Atlas
// TEST database and must use the stricter, exact-allowlist
// connectToMigrationDbWithExactTarget() (migrationDb.mjs) instead. Removed
// from MIGRATION_SCRIPTS below; its own dedicated wiring/field-scope
// coverage lives in Backend/src/modules/content/galleryMigration.safety.test.js,
// and the new guard's own behavior is covered directly in migrationDb.test.js.
//
// Media Migration Stage 7 Priority 1 — events-migration.mjs and
// events-general-migration.mjs moved OFF connectToMigrationDb() for the
// same reason: both are now commit-capable against the one approved Atlas
// TEST database (events-general-migration.mjs additionally depends on
// events-migration.mjs's own committed baseline, making exact-target
// enforcement especially important here). Removed from MIGRATION_SCRIPTS
// below; dedicated wiring/field-scope coverage lives in
// Backend/src/modules/content/eventsMigration.safety.test.js.
//
// Media Migration Stage 7 Priority 3 — newsletter-migration.mjs,
// newsletter-cover-migration.mjs, and press-media-migration.mjs moved OFF
// connectToMigrationDb() for the same reason: all three are now commit-
// capable against the one approved Atlas TEST database. Removed from
// MIGRATION_SCRIPTS below; dedicated wiring/field-scope coverage lives in
// Backend/src/modules/content/newsletterPressMigration.safety.test.js.
//
// Media QA remediation (What Sanskrit / Where IKS) — what-sanskrit-
// migration.mjs and where-iks-{a,b,c}-series-migration.mjs moved OFF
// connectToMigrationDb() for the same reason: all four are now commit-
// capable against the one approved Atlas TEST database. Removed from
// MIGRATION_SCRIPTS below; dedicated wiring/field-scope coverage lives in
// Backend/src/modules/content/whatSanskritWhereIksMigration.safety.test.js.
//
// Donation Scheme Images QA remediation — donation-scheme-images-
// migration.mjs moved OFF connectToMigrationDb() for the same reason: it
// is now commit-capable against the one approved Atlas TEST database.
// Removed from MIGRATION_SCRIPTS below; dedicated wiring/field-scope
// coverage lives in
// Backend/src/modules/donations/donationSchemeImagesMigration.safety.test.js.
//
// Credibility documents QA remediation (MIG-03/04/05) —
// credibility-documents-migration.mjs and collaterals-remaining-
// migration.mjs moved OFF connectToMigrationDb() for the same reason:
// both are now commit-capable against the one approved Atlas TEST
// database. Removed from MIGRATION_SCRIPTS below; dedicated wiring/
// field-scope coverage lives in
// Backend/src/modules/content/credibilityDocumentsMigration.safety.test.js.
//
// Social Impact FY25 QA remediation — social-impact-fy25-migration.mjs
// moved OFF connectToMigrationDb() for the same reason: it is now
// commit-capable against the one approved Atlas TEST database. Removed
// from MIGRATION_SCRIPTS below; dedicated wiring/field-scope coverage
// lives in Backend/src/modules/content/credibilityDocumentsMigration.safety.test.js
// (same file as the other Credibility-document migrations, since this
// script targets the identical Content{type:"pages/credibility"} document).
//
// QA Bug 11 / Stage 3 (pre-existing, found during CI-blocker investigation,
// 2026-12-02) — where-sanskrit-migration.mjs was ALREADY moved OFF
// connectToMigrationDb() before this file's two generic tests below were
// ever written against it, onto migrationTargetGuard.mjs's stricter
// connectToExplicitMigrationTarget() (confirmed directly by reading the
// script: it imports and calls that guard, not connectToMigrationDb(), and
// was never on this generic list's companion scripts' later removal passes
// above -- an oversight, not a deliberate choice). This is the SAME
// per-script stricter-guard pattern as patrons-migration.mjs and friends
// (see this file's own header comment above), just never reflected here.
// Removed from MIGRATION_SCRIPTS below; its exact-target wiring already has
// its own dedicated, and more rigorous, LIVE behavioral coverage (actual
// fail-closed connection attempts, not just source-text pattern matching)
// in Backend/src/modules/content/whereSanskritMigration.test.js.
//
// What this file checks, and why it's enough:
//   - Every script now delegates its database connection to the single,
//     shared, already-and-separately-tested connectToMigrationDb()
//     (see src/modules/blog/migrationDb.test.js for direct coverage of the
//     protected-name rejection, pre-connection validation order, and
//     malformed/missing-configuration behavior). Re-testing that same
//     rejection/acceptance behavior identically in all 28 callers would be
//     pure duplication, not additional coverage -- what actually needs
//     verifying PER SCRIPT is that each one is correctly WIRED to that
//     shared guard, with no leftover direct connectDb() call and no
//     reintroduced duplicate validation logic of its own.
//   - Every script's import-safety guard (isDirectCliInvocation) is checked
//     both statically and live (by actually importing all 28 modules and
//     confirming none of them opens a database connection as a side
//     effect) -- this is the one property that does need live verification
//     per script, since an import-time side effect is exactly the kind of
//     mistake a purely static/textual check could miss (e.g. a stray
//     top-level call outside any guarded block).
//
// No real or persistent MongoDB is ever touched by this file -- these
// scripts are only ever `import()`-ed (never have their own main() invoked),
// and dynamic import alone must never open a connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import mongoose from 'mongoose';

const IMPORT_DIR = new URL('../../scripts/wordpress/import/', import.meta.url);
const DEPLOY_DIR = new URL('../../scripts/deploy/', import.meta.url);

const MIGRATION_SCRIPTS = [
  'audit-reports-migration.mjs',
  'batch-redirects-remaining.mjs',
  'coreteam-dedupe-associates.mjs',
  'donate-subscription-link-migration.mjs',
  'fix-legal-body.mjs',
  'leadership-coreteam-bg-removal-apply.mjs',
  'patron-test-category-cleanup.mjs',
  'testimonial-images-migration.mjs',
  'volunteer-images-migration.mjs',
].map((name) => ({ name, url: new URL(name, IMPORT_DIR), kind: 'import' }));

const DEPLOY_SCRIPTS = [{ name: 'generate-redirect-manifest.mjs', url: new URL('generate-redirect-manifest.mjs', DEPLOY_DIR), kind: 'deploy' }];

const ALL_SCRIPTS = [...MIGRATION_SCRIPTS, ...DEPLOY_SCRIPTS];

test(`exactly ${MIGRATION_SCRIPTS.length} migration scripts + ${DEPLOY_SCRIPTS.length} deploy script are covered by this file`, () => {
  // Task 7D.33 — 27 -> 24: patrons-migration.mjs, patron-categories-unify-
  // migration.mjs, and leadership-awards-images-migration.mjs moved to
  // their own dedicated test coverage (see this file's header comment).
  // Media Migration Stage 3 — 24 -> 23: gallery-migration.mjs moved to its
  // own dedicated test coverage for the same reason (see header comment).
  // Media Migration Stage 7 Priority 1 — 23 -> 21: events-migration.mjs and
  // events-general-migration.mjs moved to their own dedicated test coverage
  // for the same reason (see header comment).
  // Media Migration Stage 7 Priority 3 — 21 -> 18: newsletter-migration.mjs,
  // newsletter-cover-migration.mjs, and press-media-migration.mjs moved to
  // their own dedicated test coverage for the same reason (see header
  // comment).
  // Media QA remediation — 18 -> 14: what-sanskrit-migration.mjs and
  // where-iks-{a,b,c}-series-migration.mjs moved to their own dedicated
  // test coverage for the same reason (see header comment).
  // Donation Scheme Images QA remediation — 14 -> 13: donation-scheme-
  // images-migration.mjs moved to its own dedicated test coverage for the
  // same reason (see header comment).
  // Credibility documents QA remediation (MIG-03/04/05) — 13 -> 11:
  // credibility-documents-migration.mjs and collaterals-remaining-
  // migration.mjs moved to their own dedicated test coverage for the same
  // reason (see header comment).
  // Social Impact FY25 QA remediation — 11 -> 10: social-impact-fy25-
  // migration.mjs moved to its own dedicated test coverage for the same
  // reason (see header comment).
  // QA Bug 11 / Stage 3 oversight fix — 10 -> 9: where-sanskrit-migration.mjs
  // was already on the stricter per-script guard and never actually
  // belonged on this list; removed (see header comment).
  assert.equal(MIGRATION_SCRIPTS.length, 9);
  assert.equal(DEPLOY_SCRIPTS.length, 1);
});

for (const { name, url, kind } of ALL_SCRIPTS) {
  const source = fs.readFileSync(url, 'utf8');
  const expectedHelperImport =
    kind === 'import' ? "from './migrationDb.mjs';" : "from '../wordpress/import/migrationDb.mjs';";

  test(`${name}: imports connectToMigrationDb from the shared migrationDb.mjs, not a raw connectDb()`, () => {
    assert.match(source, /import\s*\{\s*connectToMigrationDb\s*\}\s*/, `${name} must import connectToMigrationDb`);
    assert.ok(source.includes(expectedHelperImport), `${name} must import it from the shared module at the expected relative path`);
    assert.ok(!/import\s*\{[^}]*\bconnectDb\b[^}]*\}\s*from\s*['"][^'"]*\/db\.js['"]/.test(source), `${name} must not import connectDb directly`);
    assert.ok(!/\bawait\s+connectDb\(\)/.test(source), `${name} must not call connectDb() directly -- only through connectToMigrationDb()`);
  });

  test(`${name}: does not duplicate the protected-database-name validation logic`, () => {
    assert.ok(!/const\s+PROTECTED_DB_NAMES/.test(source), `${name} must not define its own copy of PROTECTED_DB_NAMES`);
    assert.ok(!/function\s+assertSafeDatabaseTarget/.test(source), `${name} must not define its own copy of assertSafeDatabaseTarget`);
  });

  test(`${name}: calls connectToMigrationDb() before entering its try block / first query`, () => {
    const connectIdx = source.indexOf('await connectToMigrationDb();');
    assert.ok(connectIdx !== -1, `${name} must call connectToMigrationDb()`);
    const tryIdx = source.indexOf('try {', connectIdx);
    assert.ok(tryIdx !== -1, `${name} must enter a try block after connecting`);
    assert.ok(connectIdx < tryIdx, `${name}: the guarded connect must happen before the try block that runs queries/writes`);
  });

  test(`${name}: only runs main() on direct CLI invocation, never as an import side effect`, () => {
    assert.match(
      source,
      /const isDirectCliInvocation = process\.argv\[1\] && import\.meta\.url === pathToFileURL\(process\.argv\[1\]\)\.href;/,
      `${name} must define the isDirectCliInvocation guard`
    );
    const guardIdx = source.indexOf('if (isDirectCliInvocation)');
    const mainCallIdx = source.indexOf('main().catch');
    assert.ok(guardIdx !== -1 && mainCallIdx !== -1, `${name} must have both the guard and the main().catch call`);
    assert.ok(guardIdx < mainCallIdx, `${name}: main() must only run inside the isDirectCliInvocation guard`);
  });

  test(`${name}: importing the module opens no database connection as a side effect`, async () => {
    const before = mongoose.connection.readyState;
    await import(url.href);
    assert.equal(mongoose.connection.readyState, before, `importing ${name} must not change the connection state`);
    assert.equal(mongoose.connection.readyState, 0, `no connection should exist merely from importing ${name}`);
  });
}
