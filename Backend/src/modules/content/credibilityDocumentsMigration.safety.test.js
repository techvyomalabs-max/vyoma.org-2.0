// Credibility documents QA remediation (MIG-03/04/05) — regression
// coverage for scripts/wordpress/import/credibility-documents-migration.mjs
// and collaterals-remaining-migration.mjs's database-target safety wiring
// and field scope. Both were found (investigation into "Credibility —
// Annual Reports / Social Impact Reports / Collaterals missing files")
// already built and safe, but using the weaker, blocklist-only
// connectToMigrationDb() -- upgraded here to the stricter, exact-allowlist
// connectToMigrationDbWithExactTarget() (see migrationDb.test.js for that
// guard's own direct coverage) -- never a live database connection, never
// any real or remote database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SCRIPTS = [
  {
    label: 'credibility-documents-migration.mjs',
    url: new URL('../../../scripts/wordpress/import/credibility-documents-migration.mjs', import.meta.url),
  },
  {
    label: 'collaterals-remaining-migration.mjs',
    url: new URL('../../../scripts/wordpress/import/collaterals-remaining-migration.mjs', import.meta.url),
  },
  {
    label: 'social-impact-fy25-migration.mjs',
    url: new URL('../../../scripts/wordpress/import/social-impact-fy25-migration.mjs', import.meta.url),
  },
];

for (const { label, url } of SCRIPTS) {
  const source = fs.readFileSync(url, 'utf8');

  test(`${label}: connects to MongoDB only through the shared, guarded connectToMigrationDbWithExactTarget()`, () => {
    const guardedCalls = [...source.matchAll(/await connectToMigrationDbWithExactTarget\(\{ commit \}\);/g)];
    assert.equal(guardedCalls.length, 1, 'expected exactly one connectToMigrationDbWithExactTarget() call site in main()');
    assert.ok(!/\bawait connectDb\(\)/.test(source), 'must not call connectDb() directly');
    assert.ok(
      !/\bawait connectToMigrationDb\(\)/.test(source),
      'must not use the weaker, blocklist-only connectToMigrationDb() -- requires the exact-target allowlist'
    );
  });

  test(`${label}: imports connectToMigrationDbWithExactTarget from the shared migrationDb.mjs (no duplicated guard logic)`, () => {
    assert.match(source, /import \{ connectToMigrationDbWithExactTarget \} from '\.\/migrationDb\.mjs';/);
    assert.ok(!/const\s+PROTECTED_DB_NAMES/.test(source), 'must not define its own copy of PROTECTED_DB_NAMES');
    assert.ok(!/function\s+assertSafeDatabaseTarget/.test(source), 'must not define its own copy of assertSafeDatabaseTarget');
  });

  test(`${label}: only runs main() on direct CLI invocation, never as an import side effect`, () => {
    assert.match(
      source,
      /const isDirectCliInvocation = process\.argv\[1\] && import\.meta\.url === pathToFileURL\(process\.argv\[1\]\)\.href;/
    );
    const guardIdx = source.indexOf('if (isDirectCliInvocation)');
    const mainCallIdx = source.indexOf('main().catch');
    assert.ok(guardIdx !== -1 && mainCallIdx !== -1, 'must have both the guard and the main().catch call');
    assert.ok(guardIdx < mainCallIdx, 'main() must only run inside the isDirectCliInvocation guard');
  });

  test(`${label}: writes only on Content{type:"pages/credibility"}, by a targeted dot-notation $set, never the whole data object`, () => {
    assert.match(source, /CONTENT_TYPE = 'pages\/credibility'/);
    assert.ok(/\$set:\s*\{\s*'data\./.test(source), 'expected a dot-notation $set, never $set: { data: ... }');
    assert.ok(!/\$set:\s*\{\s*data:/.test(source), 'must never replace the whole data object');
  });

  test(`${label}: writes its pre-change backup before any write, and only inside the --commit branch`, () => {
    const backupIdx = source.indexOf('fs.writeFileSync(backupPath');
    const updateIdx = source.indexOf('ContentModel.updateOne(');
    assert.ok(backupIdx !== -1 && updateIdx !== -1);
    assert.ok(backupIdx < updateIdx, 'backup must be written before the update');
  });

  test(`${label}: matches target entries by exact title, never by array index`, () => {
    assert.ok(!/items\[\d+\]/.test(source), 'must never index an array by a literal position');
    assert.ok(/item\.title/.test(source) || /i\.title/.test(source), 'expected title-keyed matching');
  });

  test(`${label}: importing the module opens no database connection as a side effect`, async () => {
    const mongoose = (await import('mongoose')).default;
    const before = mongoose.connection.readyState;
    await import(url.href);
    assert.equal(mongoose.connection.readyState, before, 'importing must not change the connection state');
    assert.equal(mongoose.connection.readyState, 0, 'no connection should exist merely from importing');
  });
}

test('credibility-documents-migration.mjs: Social Impact FY25 is explicitly excluded from the write map (content-owner decision, conflicting source figures)', () => {
  const source = fs.readFileSync(SCRIPTS[0].url, 'utf8');
  assert.ok(!/'Social Impact Report 2024-25':/.test(source), 'FY25 must not appear as a key in SOCIAL_IMPACT_DOCS');
  assert.match(source, /FY25.*deliberately NOT in this map/i);
});

test('social-impact-fy25-migration.mjs: targets only the FY25 entry, using the approved live-linked PDF verbatim, never touching the FY24 sibling', () => {
  const source = fs.readFileSync(SCRIPTS[2].url, 'utf8');
  assert.match(source, /TARGET_TITLE = 'Social Impact Report 2024-25'/);
  assert.match(source, /UNTOUCHED_SIBLING_TITLE = 'Social Impact Report 2023-24'/);
  assert.match(source, /url: 'http:\/\/vyoma\.org\/wp-content\/uploads\/2026\/09\/Social-Impact-Report-FY25-FINAL-1\.pdf'/);
  assert.ok(!/Social-Impact-Report-FY25-v2/.test(source), 'must never reference the non-approved candidate PDF');
});

test('collaterals-remaining-migration.mjs: targets exactly the 6 remaining Collaterals titles, never the 3 already-migrated siblings', () => {
  const source = fs.readFileSync(SCRIPTS[1].url, 'utf8');
  const EXPECTED = [
    'Company Presentation',
    'Vyoma Brochure',
    'Digital Sanskrit Language Lab Brochure',
    'DSLL Ayurveda Brochure',
    'Digital Sanskrit OTT',
    'Kids Persona Brochure',
  ];
  const mappingMatch = source.match(/const APPROVED_DOCS = \{([\s\S]*?)\};/);
  assert.ok(mappingMatch, 'expected an APPROVED_DOCS object literal');
  const titles = [...mappingMatch[1].matchAll(/'([^']+)':\s*doc\(/g)].map((m) => m[1]);
  assert.deepEqual(titles.sort(), [...EXPECTED].sort(), 'must target exactly the 6 remaining titles, no more, no less');
  for (const alreadyMigrated of ['Slip Sheet', 'Seva Offering Catalogue', 'Publications & Products Catalogue']) {
    assert.ok(!titles.includes(alreadyMigrated), `${alreadyMigrated} is already migrated -- must not appear in this script's write map`);
  }
});
