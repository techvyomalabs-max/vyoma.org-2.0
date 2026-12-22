// Targeted regression tests for Stage B (CMS reference migration,
// scripts/wordpress/import/teamCmsReferenceMigration.mjs). Every network
// call is mocked -- no real HTTP request, no real MongoDB/AWS connection, no
// real credentials anywhere in this file, no live write of any kind.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import { writeCsvAtomic } from '../../../scripts/wordpress/import/teamMediaApiMigration.mjs';
import {
  validateLedgerIntegrity,
  buildLiveEntryIndex,
  matchLedgerToLive,
  applyMatchesToContent,
  assertOnlyImagesChanged,
  assertNoConcurrentChange,
  validateFreshDbBackupEvidence,
  writeContentBackup,
  buildSelectiveRollbackDraft,
  reconcileAmbiguousWrite,
  verifyDraftMatches,
  main,
} from '../../../scripts/wordpress/import/teamCmsReferenceMigration.mjs';

// Every directory this file creates is test-owned (fs.mkdtempSync under the
// system temporary directory) and removed after the file's tests, whether
// they passed or failed. Nothing else is ever removed.
const ownedDirs = new Set();
after(() => {
  for (const dir of ownedDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function isolatedDir(label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `team-cms-test-${label}-`));
  ownedDirs.add(dir);
  return dir;
}

const LEDGER_HEADER = ['Page', 'Section', 'Name', 'OriginalURL', 'UploadFile', 'ImageType', 'SHA256', 'SizeBytes', 'S3ObjectKey', 'CloudFrontURL', 'MediaID', 'UploadStatus', 'Notes'];

function makeRow(overrides = {}) {
  return {
    Page: 'Core Team',
    Section: 'Systems & Processes',
    Name: 'M Manish',
    OriginalURL: 'https://vyoma.org/wp-content/uploads/2026/08/Manish.png',
    UploadFile: '019_M_Manish.png',
    ImageType: 'ORIGINAL_PRESERVED',
    SHA256: 'ABC123',
    SizeBytes: '745815',
    S3ObjectKey: 'media/1797238641471-abc.png',
    CloudFrontURL: 'https://d212p1v4mp4t9l.cloudfront.net/media/1797238641471-abc.png',
    MediaID: 'm1',
    UploadStatus: 'VERIFIED',
    Notes: '',
    ...overrides,
  };
}

function writeLedger(dir, rows, filename = 'ledger.csv') {
  const p = path.join(dir, filename);
  writeCsvAtomic(p, LEDGER_HEADER, rows);
  return p;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase();
}

// --- validateLedgerIntegrity -------------------------------------------------
test('validateLedgerIntegrity: passes for an 81-row (67+14), all-VERIFIED, unique, well-formed ledger reconciled against the original package', () => {
  const dir = isolatedDir('ledger-ok');
  const rows = [];
  for (let i = 0; i < 67; i += 1) rows.push(makeRow({ Page: 'Core Team', Name: `Core ${i}`, UploadFile: `c${i}.png`, S3ObjectKey: `media/c${i}.png`, CloudFrontURL: `https://d212p1v4mp4t9l.cloudfront.net/media/c${i}.png`, MediaID: `cid${i}` }));
  for (let i = 0; i < 14; i += 1) rows.push(makeRow({ Page: 'Leadership', Section: 'BOARD', Name: `Board ${i}`, UploadFile: `b${i}.png`, S3ObjectKey: `media/b${i}.png`, CloudFrontURL: `https://d212p1v4mp4t9l.cloudfront.net/media/b${i}.png`, MediaID: `bid${i}` }));
  const ledgerPath = writeLedger(dir, rows);
  const originalPackageCsvPath = writeLedger(dir, rows, 'original.csv');

  const result = validateLedgerIntegrity({ ledgerPath, expectedSha256: sha256File(ledgerPath), originalPackageCsvPath });
  assert.equal(result.ok, true, result.reasons?.join('; '));
  assert.equal(result.rows.length, 81);
});

test('validateLedgerIntegrity: fails closed on a SHA-256 mismatch', () => {
  const dir = isolatedDir('ledger-sha');
  const ledgerPath = writeLedger(dir, [makeRow()]);
  const result = validateLedgerIntegrity({ ledgerPath, expectedSha256: 'DEADBEEF', originalPackageCsvPath: null });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('SHA-256 mismatch')));
});

test('validateLedgerIntegrity: rejects a row that is not VERIFIED', () => {
  const dir = isolatedDir('ledger-notverified');
  const rows = Array.from({ length: 80 }, (_, i) => makeRow({ Name: `X${i}`, UploadFile: `x${i}.png` }));
  rows.push(makeRow({ Name: 'Pending One', UploadFile: 'pending.png', UploadStatus: 'PENDING' }));
  const ledgerPath = writeLedger(dir, rows);
  const result = validateLedgerIntegrity({ ledgerPath, expectedSha256: sha256File(ledgerPath), originalPackageCsvPath: null });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('not VERIFIED')));
});

test('validateLedgerIntegrity: rejects a duplicate identity (same Page/Section/Name twice)', () => {
  const dir = isolatedDir('ledger-dup-identity');
  const rows = [makeRow({ CloudFrontURL: 'https://d212p1v4mp4t9l.cloudfront.net/media/a.png', S3ObjectKey: 'media/a.png' }), makeRow({ CloudFrontURL: 'https://d212p1v4mp4t9l.cloudfront.net/media/b.png', S3ObjectKey: 'media/b.png', MediaID: 'm2' })];
  const ledgerPath = writeLedger(dir, rows);
  const result = validateLedgerIntegrity({ ledgerPath, expectedSha256: sha256File(ledgerPath), originalPackageCsvPath: null });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('Duplicate Page/Section/Name')));
});

test('validateLedgerIntegrity: rejects a CloudFrontURL that does not correspond to its own S3ObjectKey', () => {
  const dir = isolatedDir('ledger-url-key-mismatch');
  const ledgerPath = writeLedger(dir, [makeRow({ CloudFrontURL: 'https://d212p1v4mp4t9l.cloudfront.net/media/WRONG.png', S3ObjectKey: 'media/right.png' })]);
  const result = validateLedgerIntegrity({ ledgerPath, expectedSha256: sha256File(ledgerPath), originalPackageCsvPath: null });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('does not correspond')));
});

test('validateLedgerIntegrity: rejects a ledger row absent from the original source package manifest', () => {
  const dir = isolatedDir('ledger-vs-original');
  const ledgerRow = makeRow({ Name: 'Someone New' });
  const originalRow = makeRow({ Name: 'Someone Else' });
  const ledgerPath = writeLedger(dir, [ledgerRow], 'ledger.csv');
  const originalPackageCsvPath = writeLedger(dir, [originalRow], 'original.csv');
  const result = validateLedgerIntegrity({ ledgerPath, expectedSha256: sha256File(ledgerPath), originalPackageCsvPath });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('do not match any row in the original')));
});

// --- buildLiveEntryIndex / matchLedgerToLive (strict 3-way classification) --
test('matchLedgerToLive: READY_TO_MIGRATE when the live current image equals the ledger OriginalURL exactly', () => {
  const liveData = {
    BOARD: [{ name: 'Dr. X', image: { url: 'https://vyoma.org/old.png' } }],
    ADVISORS: [],
    COMMITTEE: [],
    CORE_TEAMS: [{ heading: 'Systems & Processes', people: [{ name: 'M Manish', image: { url: 'https://vyoma.org/wp-content/uploads/2026/08/Manish.png' } }] }],
  };
  const entries = buildLiveEntryIndex(liveData);
  const rows = [
    makeRow(), // Core Team / M Manish -- current url matches OriginalURL exactly
    makeRow({ Page: 'Leadership', Section: 'BOARD', Name: 'Dr. X', OriginalURL: 'https://vyoma.org/old.png', UploadFile: 'x.png', S3ObjectKey: 'media/x.png', CloudFrontURL: 'https://d212p1v4mp4t9l.cloudfront.net/media/x.png', MediaID: 'mx' }),
  ];
  const match = matchLedgerToLive(rows, entries);
  assert.equal(match.isClean, true);
  assert.equal(match.matches.length, 2);
  assert.equal(match.alreadyMigrated.length, 0);
});

test('matchLedgerToLive: ALREADY_MIGRATED when the live current image equals the ledger\'s own CloudFrontURL exactly (the pilot case)', () => {
  const row = makeRow({ Name: 'Dr. Venkatasubramanian P', OriginalURL: 'https://www.vyoma.org/wp-content/uploads/2022/12/Dr.-Venkata-Subramanian-P.jpeg', CloudFrontURL: 'https://d212p1v4mp4t9l.cloudfront.net/media/1797235274161-3ca5b8ca2616351b.png' });
  const liveData = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'Systems & Processes', people: [{ name: 'Dr. Venkatasubramanian P', image: { url: 'https://d212p1v4mp4t9l.cloudfront.net/media/1797235274161-3ca5b8ca2616351b.png' } }] }] };
  const entries = buildLiveEntryIndex(liveData);
  const match = matchLedgerToLive([row], entries);
  assert.equal(match.isClean, true);
  assert.equal(match.matches.length, 0, 'an already-migrated row must not be proposed for a write');
  assert.equal(match.alreadyMigrated.length, 1);
});

test('matchLedgerToLive: a DIFFERENT CloudFront URL (same approved CDN origin, but not this row\'s own exact URL) is MISMATCHED, never accepted merely for being on the expected CDN', () => {
  const row = makeRow({ CloudFrontURL: 'https://d212p1v4mp4t9l.cloudfront.net/media/this-rows-own-key.png' });
  const liveData = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'Systems & Processes', people: [{ name: 'M Manish', image: { url: 'https://d212p1v4mp4t9l.cloudfront.net/media/SOME-OTHER-PERSONS-key.png' } }] }] };
  const entries = buildLiveEntryIndex(liveData);
  const match = matchLedgerToLive([row], entries);
  assert.equal(match.isClean, false);
  assert.equal(match.alreadyMigrated.length, 0, 'must not be accepted as already-migrated just because it is on the approved CDN origin');
  assert.equal(match.mismatched.length, 1);
});

test('matchLedgerToLive: reports MISSING when no live person has that name/section', () => {
  const entries = buildLiveEntryIndex({ BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [] });
  const match = matchLedgerToLive([makeRow()], entries);
  assert.equal(match.isClean, false);
  assert.equal(match.missing.length, 1);
});

test('matchLedgerToLive: reports MISMATCHED when the live current image equals neither the OriginalURL nor the row\'s own CloudFrontURL', () => {
  const liveData = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'Systems & Processes', people: [{ name: 'M Manish', image: { url: 'https://vyoma.org/some-other-photo.png' } }] }] };
  const entries = buildLiveEntryIndex(liveData);
  const match = matchLedgerToLive([makeRow()], entries);
  assert.equal(match.isClean, false);
  assert.equal(match.mismatched.length, 1);
});

test('matchLedgerToLive: reports AMBIGUOUS when more than one live person shares the exact name/section', () => {
  const liveData = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'Systems & Processes', people: [{ name: 'M Manish', image: null }, { name: 'M Manish', image: null }] }] };
  const entries = buildLiveEntryIndex(liveData);
  const match = matchLedgerToLive([makeRow()], entries);
  assert.equal(match.isClean, false);
  assert.equal(match.ambiguous.length, 1);
});

// --- applyMatchesToContent / assertOnlyImagesChanged (K. Raghavendra Rao
// preservation + "only approved image.url paths changed" proof) ------------
test('applyMatchesToContent updates only the matched image.url, preserving other image metadata and every unrelated person; assertOnlyImagesChanged confirms exactly the approved substitution', () => {
  const liveData = {
    BOARD: [],
    ADVISORS: [],
    COMMITTEE: [],
    CORE_TEAMS: [
      {
        heading: 'Systems & Processes',
        people: [
          { name: 'M Manish', role: 'Project Executive', image: { url: 'https://vyoma.org/old.png', attachmentId: 42 } },
          { name: 'K. Raghavendra Rao', role: 'Associate', image: null },
        ],
      },
    ],
  };
  const entries = buildLiveEntryIndex(liveData);
  const match = matchLedgerToLive([makeRow({ OriginalURL: 'https://vyoma.org/old.png' })], entries);
  assert.equal(match.isClean, true);

  const next = applyMatchesToContent(liveData, match.matches);
  assert.equal(next.CORE_TEAMS[0].people[0].image.url, 'https://d212p1v4mp4t9l.cloudfront.net/media/1797238641471-abc.png');
  assert.equal(next.CORE_TEAMS[0].people[0].image.attachmentId, 42, 'other image metadata must be preserved, not discarded');
  assert.equal(next.CORE_TEAMS[0].people[0].role, 'Project Executive');
  assert.equal(next.CORE_TEAMS[0].people[1].image, null, 'K. Raghavendra Rao (no ledger row) must remain exactly as-is');
  assert.equal(next.CORE_TEAMS[0].people[1].role, 'Associate');

  const check = assertOnlyImagesChanged(liveData, next, match.matches);
  assert.equal(check.ok, true, check.reason);
  // Original object must not have been mutated in place.
  assert.equal(liveData.CORE_TEAMS[0].people[0].image.url, 'https://vyoma.org/old.png');
});

test('assertOnlyImagesChanged detects a non-image change and fails', () => {
  const before = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'S', people: [{ name: 'X', role: 'Old Role', image: null }] }] };
  const after = structuredClone(before);
  after.CORE_TEAMS[0].people[0].role = 'New Role'; // unrelated field changed
  const check = assertOnlyImagesChanged(before, after, []);
  assert.equal(check.ok, false);
  assert.match(check.reason, /outside `image`/);
});

test('assertOnlyImagesChanged: an unmatched person\'s image url changing (no approved row for them) is rejected, never silently allowed', () => {
  const before = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'S', people: [{ name: 'X', image: { url: 'https://vyoma.org/old.png' } }] }] };
  const after = structuredClone(before);
  after.CORE_TEAMS[0].people[0].image.url = 'https://d212p1v4mp4t9l.cloudfront.net/media/unexpected.png';
  const check = assertOnlyImagesChanged(before, after, []); // no approved matches at all
  assert.equal(check.ok, false);
  assert.match(check.reason, /not an approved match/);
});

test('assertOnlyImagesChanged: image metadata (other than url) must be preserved even for an unmatched person', () => {
  const before = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'S', people: [{ name: 'X', image: { url: 'https://vyoma.org/old.png', attachmentId: 7 } }] }] };
  const after = structuredClone(before);
  delete after.CORE_TEAMS[0].people[0].image.attachmentId; // metadata silently dropped
  const check = assertOnlyImagesChanged(before, after, []);
  assert.equal(check.ok, false);
  assert.match(check.reason, /metadata/);
});

test('assertOnlyImagesChanged: rejects a write whose resulting url does not exactly equal the approved destination', () => {
  const liveData = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'Systems & Processes', people: [{ name: 'M Manish', image: { url: 'https://vyoma.org/old.png' } }] }] };
  const row = makeRow({ OriginalURL: 'https://vyoma.org/old.png' });
  const entries = buildLiveEntryIndex(liveData);
  const match = matchLedgerToLive([row], entries);
  const next = structuredClone(liveData);
  next.CORE_TEAMS[0].people[0].image.url = 'https://d212p1v4mp4t9l.cloudfront.net/media/WRONG-destination.png'; // not row.CloudFrontURL
  const check = assertOnlyImagesChanged(liveData, next, match.matches);
  assert.equal(check.ok, false);
  assert.match(check.reason, /post-write url/);
});

// --- Concurrency (requirement 4) --------------------------------------------
test('assertNoConcurrentChange throws when updatedAt differs between the two reads', () => {
  assert.throws(() => assertNoConcurrentChange({ updatedAt: '2026-01-01T00:00:00.000Z' }, { updatedAt: '2026-01-01T00:00:01.000Z' }), /Concurrent modification detected/);
});

test('assertNoConcurrentChange passes when updatedAt is unchanged', () => {
  assert.doesNotThrow(() => assertNoConcurrentChange({ updatedAt: 'same' }, { updatedAt: 'same' }));
});

// --- Full database backup prerequisite (requirement 3) ----------------------
function makeDbBackupDir(root, dirName) {
  const backupPath = path.join(root, dirName);
  fs.mkdirSync(backupPath, { recursive: true });
  return path.join(backupPath, 'vyoma_2_0_test'); // the restorePath convention
}

// Writes a REGULAR FILE directly in `root`, named `name` -- used to
// reproduce the exact real-world layout: a same-prefixed encrypted archive
// (or a plain .zip, or anything else) sitting alongside the real backup
// directory it was made from.
function makeSiblingFile(root, name, contents = 'not a directory') {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, name), contents);
}

test('validateFreshDbBackupEvidence: passes when the manifest validates and this is the only (most recent) backup available', () => {
  const dir = isolatedDir('dbbackup-ok');
  const dbBackupRoot = path.join(dir, 'db-backups');
  const dbBackupRestorePath = makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath, dbBackupRoot, validateManifest: () => ({ ok: true }) });
  assert.equal(result.ok, true, result.reason);
});

// Regression test for the exact confirmed bug: a same-prefixed encrypted
// archive file (e.g. "<dirName>-AES256.7z") sitting directly alongside its
// own backup directory, lexicographically "greater" than the plain
// directory name, must NEVER be mistaken for a newer backup directory.
test('validateFreshDbBackupEvidence: PASSES for the latest valid backup directory even when its own matching AES256.7z archive sits alongside it', () => {
  const dir = isolatedDir('dbbackup-archive-sibling');
  const dbBackupRoot = path.join(dir, 'db-backups');
  const dirName = 'vyoma_2_0_test-2026-12-14T10-00-44-164Z';
  const dbBackupRestorePath = makeDbBackupDir(dbBackupRoot, dirName);
  makeSiblingFile(dbBackupRoot, `${dirName}-AES256.7z`);
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath, dbBackupRoot, validateManifest: () => ({ ok: true }) });
  assert.equal(result.ok, true, result.reason);
});

test('validateFreshDbBackupEvidence: a .zip and other matching-prefix regular files are ignored as freshness candidates', () => {
  const dir = isolatedDir('dbbackup-zip-sibling');
  const dbBackupRoot = path.join(dir, 'db-backups');
  const dirName = 'vyoma_2_0_test-2026-12-14T10-00-44-164Z';
  const dbBackupRestorePath = makeDbBackupDir(dbBackupRoot, dirName);
  makeSiblingFile(dbBackupRoot, `${dirName}-ZZZ-looks-newer.zip`);
  makeSiblingFile(dbBackupRoot, `${dirName}.zip`);
  makeSiblingFile(dbBackupRoot, `${dirName}-notes.txt`);
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath, dbBackupRoot, validateManifest: () => ({ ok: true }) });
  assert.equal(result.ok, true, result.reason);
});

test('validateFreshDbBackupEvidence: fails closed when no restore path is provided at all (missing evidence)', () => {
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath: undefined, dbBackupRoot: 'irrelevant' });
  assert.equal(result.ok, false);
  assert.match(result.reason, /No database backup restore path/);
});

test('validateFreshDbBackupEvidence: fails closed when the underlying manifest validator rejects it (invalid/wrong-database evidence)', () => {
  const dir = isolatedDir('dbbackup-invalid');
  const dbBackupRoot = path.join(dir, 'db-backups');
  const dbBackupRestorePath = makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath, dbBackupRoot, validateManifest: () => ({ ok: false, reason: 'wrong database' }) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /wrong database/);
});

test('validateFreshDbBackupEvidence: fails closed on STALE evidence -- a genuinely newer backup DIRECTORY exists for the same database', () => {
  const dir = isolatedDir('dbbackup-stale');
  const dbBackupRoot = path.join(dir, 'db-backups');
  const olderRestorePath = makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-06-01T00-00-00-000Z'); // newer sibling directory
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath: olderRestorePath, dbBackupRoot, validateManifest: () => ({ ok: true }) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /not the most recent/);
});

// A newer directory exists but is itself incomplete/unfinished (e.g. an
// interrupted backup run with no real content) -- the ordinal freshness
// check only ever looks at directory NAMES, never at a sibling's own
// completeness, so the older, fully-valid backup must still fail closed
// rather than being silently treated as "the newer one doesn't really
// count."
test('validateFreshDbBackupEvidence: fails closed for the older backup even when the newer sibling directory is itself incomplete/empty', () => {
  const dir = isolatedDir('dbbackup-stale-incomplete');
  const dbBackupRoot = path.join(dir, 'db-backups');
  const olderRestorePath = makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  // Newer directory exists but is empty -- no manifest, no restore subpath,
  // nothing -- still must count as "a newer one exists."
  fs.mkdirSync(path.join(dbBackupRoot, 'vyoma_2_0_test-2026-06-01T00-00-00-000Z'), { recursive: true });
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath: olderRestorePath, dbBackupRoot, validateManifest: () => ({ ok: true }) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /not the most recent/);
});

test('validateFreshDbBackupEvidence: fails closed when no matching backup directories exist at all (only unrelated files/dirs present)', () => {
  const dir = isolatedDir('dbbackup-none');
  const dbBackupRoot = path.join(dir, 'db-backups');
  fs.mkdirSync(dbBackupRoot, { recursive: true });
  makeSiblingFile(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z-AES256.7z'); // archive only, no real directory
  fs.mkdirSync(path.join(dbBackupRoot, 'unrelated_db-2026-01-01T00-00-00-000Z'), { recursive: true }); // wrong prefix
  const result = validateFreshDbBackupEvidence({
    dbBackupRestorePath: path.join(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z', 'vyoma_2_0_test'),
    dbBackupRoot,
    validateManifest: () => ({ ok: true }),
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /No backup directories found/);
});

test('validateFreshDbBackupEvidence: fails closed when the supplied backup is outside the configured backup root', () => {
  const dir = isolatedDir('dbbackup-outside-root');
  const dbBackupRoot = path.join(dir, 'db-backups');
  fs.mkdirSync(dbBackupRoot, { recursive: true });
  makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  // A directory with the exact right name, but living somewhere else
  // entirely -- never actually under dbBackupRoot.
  const elsewhere = path.join(dir, 'elsewhere');
  const outsideRestorePath = makeDbBackupDir(elsewhere, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath: outsideRestorePath, dbBackupRoot, validateManifest: () => ({ ok: true }) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /not located directly under the configured backup root/);
});

test('validateFreshDbBackupEvidence: fails closed when the backup root itself does not exist', () => {
  const result = validateFreshDbBackupEvidence({ dbBackupRestorePath: 'C:\\nonexistent\\vyoma_2_0_test-x\\vyoma_2_0_test', dbBackupRoot: 'C:\\definitely-does-not-exist-123', validateManifest: () => ({ ok: true }) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /not found/);
});

// --- Backup + selective rollback safety --------------------------------------
test('writeContentBackup writes the exact pre-change data/draftData/status', () => {
  const dir = isolatedDir('backup');
  const content = { data: { CORE_TEAMS: [{ heading: 'S', people: [{ name: 'X', image: { url: 'https://vyoma.org/old.png' } }] }] }, draftData: null, status: 'published', updatedAt: '2026-01-01T00:00:00.000Z' };
  const { backupPath, payload } = writeContentBackup(dir, 'pages/about', content);
  assert.ok(fs.existsSync(backupPath));
  const onDisk = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  assert.deepEqual(onDisk, payload);
});

test('buildSelectiveRollbackDraft: reverts only the migrated people whose current url still matches the migration\'s own destination, from the LATEST live content', () => {
  const row = makeRow({ OriginalURL: 'https://vyoma.org/old.png' });
  const latestLiveData = {
    BOARD: [],
    ADVISORS: [],
    COMMITTEE: [],
    CORE_TEAMS: [
      {
        heading: 'Systems & Processes',
        people: [
          { name: 'M Manish', image: { url: 'https://d212p1v4mp4t9l.cloudfront.net/media/1797238641471-abc.png' } }, // still at the migration's destination
          { name: 'K. Raghavendra Rao', image: null }, // unrelated, untouched
        ],
      },
    ],
  };
  const { next, reverted, skipped } = buildSelectiveRollbackDraft({ latestLiveData, matches: [{ row, liveEntry: buildLiveEntryIndex(latestLiveData)[0] }] });
  assert.deepEqual(reverted, ['M Manish']);
  assert.deepEqual(skipped, []);
  assert.equal(next.CORE_TEAMS[0].people[0].image.url, 'https://vyoma.org/old.png');
  assert.equal(next.CORE_TEAMS[0].people[1].image, null, 'K. Raghavendra Rao must remain untouched by a rollback too');
});

test('buildSelectiveRollbackDraft: does NOT restore the entire historical roster blindly -- skips a person whose current value no longer matches the expected destination (someone else changed it since)', () => {
  const row = makeRow({ OriginalURL: 'https://vyoma.org/old.png' });
  const latestLiveData = { BOARD: [], ADVISORS: [], COMMITTEE: [], CORE_TEAMS: [{ heading: 'Systems & Processes', people: [{ name: 'M Manish', image: { url: 'https://vyoma.org/someone-elses-newer-photo.png' } }] }] };
  const { next, reverted, skipped } = buildSelectiveRollbackDraft({ latestLiveData, matches: [{ row, liveEntry: buildLiveEntryIndex(latestLiveData)[0] }] });
  assert.deepEqual(reverted, []);
  assert.equal(skipped.length, 1);
  assert.equal(next.CORE_TEAMS[0].people[0].image.url, 'https://vyoma.org/someone-elses-newer-photo.png', 'must not be overwritten when it no longer matches the migration\'s own destination');
});

// --- Interrupted/ambiguous write reconciliation -----------------------------
test('reconcileAmbiguousWrite: "applied" when the draft already matches the intended write despite the error', async () => {
  const apiClient = { getContentByType: async () => ({ draftData: { X: 1 } }) };
  const outcome = await reconcileAmbiguousWrite({ apiClient, type: 'pages/about', expectedNextDraftData: { X: 1 }, preWriteDraftData: null });
  assert.equal(outcome.resolved, 'applied');
});

test('reconcileAmbiguousWrite: "not-applied" when the draft is still exactly the pre-write state', async () => {
  const apiClient = { getContentByType: async () => ({ draftData: null }) };
  const outcome = await reconcileAmbiguousWrite({ apiClient, type: 'pages/about', expectedNextDraftData: { X: 1 }, preWriteDraftData: null });
  assert.equal(outcome.resolved, 'not-applied');
});

test('reconcileAmbiguousWrite: "ambiguous" when the draft matches neither state', async () => {
  const apiClient = { getContentByType: async () => ({ draftData: { Y: 2 } }) };
  const outcome = await reconcileAmbiguousWrite({ apiClient, type: 'pages/about', expectedNextDraftData: { X: 1 }, preWriteDraftData: null });
  assert.equal(outcome.resolved, 'ambiguous');
});

test('reconcileAmbiguousWrite: "ambiguous" when the reconciliation read itself fails', async () => {
  const apiClient = { getContentByType: async () => { throw new Error('network down'); } };
  const outcome = await reconcileAmbiguousWrite({ apiClient, type: 'pages/about', expectedNextDraftData: { X: 1 }, preWriteDraftData: null });
  assert.equal(outcome.resolved, 'ambiguous');
});

test('verifyDraftMatches compares against a fresh read, not a cached value', async () => {
  const apiClient = { getContentByType: async () => ({ draftData: { X: 1 } }) };
  assert.equal(await verifyDraftMatches(apiClient, 'pages/about', { X: 1 }), true);
  assert.equal(await verifyDraftMatches(apiClient, 'pages/about', { X: 2 }), false);
});

// --- main() integration tests -----------------------------------------------
// Builds a full, realistic 81-row (67 Core Team + 14 Leadership) ledger AND
// a matching live `pages/about` roster where every one of those 81 people's
// CURRENT image.url already equals their own ledger row's OriginalURL (a
// clean match by construction), plus K. Raghavendra Rao as an extra,
// unrelated 82nd person with no ledger row at all and no image -- exactly
// the real migration's own shape. Individual tests clone and perturb exactly
// one row/person as needed; the other 80 stay clean.
function buildFullFixtureSet() {
  const rows = [];
  const corePeople = [];
  for (let i = 0; i < 67; i += 1) {
    const name = `Core Person ${i}`;
    const originalUrl = `https://vyoma.org/wp-content/uploads/core-${i}.png`;
    rows.push(
      makeRow({
        Page: 'Core Team',
        Section: 'Systems & Processes',
        Name: name,
        OriginalURL: originalUrl,
        UploadFile: `core-${i}.png`,
        S3ObjectKey: `media/core-${i}.png`,
        CloudFrontURL: `https://d212p1v4mp4t9l.cloudfront.net/media/core-${i}.png`,
        MediaID: `core-id-${i}`,
      })
    );
    corePeople.push({ name, image: { url: originalUrl } });
  }
  corePeople.push({ name: 'K. Raghavendra Rao', image: null });

  const board = [];
  const advisors = [];
  const committee = [];
  for (const [arr, section, count] of [
    [board, 'BOARD', 6],
    [advisors, 'ADVISORS', 3],
    [committee, 'COMMITTEE', 5],
  ]) {
    for (let i = 0; i < count; i += 1) {
      const name = `${section} Person ${i}`;
      const originalUrl = `https://vyoma.org/wp-content/uploads/${section.toLowerCase()}-${i}.png`;
      rows.push(
        makeRow({
          Page: 'Leadership',
          Section: section,
          Name: name,
          OriginalURL: originalUrl,
          UploadFile: `${section}-${i}.png`,
          S3ObjectKey: `media/${section}-${i}.png`,
          CloudFrontURL: `https://d212p1v4mp4t9l.cloudfront.net/media/${section}-${i}.png`,
          MediaID: `${section}-id-${i}`,
        })
      );
      arr.push({ name, image: { url: originalUrl } });
    }
  }

  const liveData = { BOARD: board, ADVISORS: advisors, COMMITTEE: committee, CORE_TEAMS: [{ heading: 'Systems & Processes', people: corePeople }] };
  return { rows, liveData };
}

function liveAboutFixture({ liveData, updatedAt = '2026-01-01T00:00:00.000Z', draftData = null, data } = {}) {
  return { data: data ?? liveData, draftData, status: 'published', updatedAt };
}

function makeFakeClient(overrides = {}) {
  return {
    login: async () => ({ accessToken: 'tok' }),
    verifyMfa: async () => ({ accessToken: 'tok' }),
    getContentByType: async () => { throw new Error('getContentByType must be overridden per test'); },
    putContentByType: async () => ({}),
    publishContentByType: async () => ({}),
    ...overrides,
  };
}

function setupFullValidLedger(dir) {
  const { rows, liveData } = buildFullFixtureSet();
  const ledgerPath = writeLedger(dir, rows);
  const expectedLedgerSha256 = sha256File(ledgerPath);
  return { ledgerPath, expectedLedgerSha256, liveData };
}

// Requirement 3: every COMMIT-path test needs this to get past the new
// fresh-database-backup gate -- a real (only, therefore "most recent")
// backup directory on disk, with the deep manifest-content check mocked out
// (that logic belongs to, and is already tested by, backupDatabase.mjs
// itself; this file only needs to prove Stage B's own wiring/ordinal check).
function validDbBackupArgs(dir) {
  const dbBackupRoot = path.join(dir, 'db-backups');
  const dbBackupRestorePath = makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  return { dbBackupRestorePath, dbBackupRoot, validateDbBackupManifest: () => ({ ok: true }) };
}

function parseLedgerRows(ledgerPath) {
  return validateLedgerIntegrity({ ledgerPath, expectedSha256: sha256File(ledgerPath), originalPackageCsvPath: null }).rows;
}

test('main(): dry-run reports a clean match (all 81) and performs no write', async () => {
  const dir = isolatedDir('main-dryrun');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    commit: false,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({ getContentByType: async () => liveAboutFixture({ liveData }), putContentByType: async () => { putCalled = true; return {}; } }),
  });
  assert.equal(result.dryRun, true);
  assert.equal(result.match.isClean, true);
  assert.equal(result.match.matches.length, 81);
  assert.equal(putCalled, false);
});

test('main(): mixed roster -- 80 READY_TO_MIGRATE + 1 ALREADY_MIGRATED (the pilot) -- writes only the 80, preserves the pilot untouched', async () => {
  const dir = isolatedDir('main-mixed');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  // Make the pilot's own row/person already point at its own CloudFrontURL.
  const pilotLive = liveData.CORE_TEAMS[0].people[0];
  const pilotRow = parseLedgerRows(ledgerPath)[0];
  pilotLive.image = { url: pilotRow.CloudFrontURL };

  const backupDir = path.join(dir, 'backups');
  let writtenDraft = null;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    backupDir,
    ...validDbBackupArgs(dir),
    commit: true,
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      putContentByType: async (type, data) => { writtenDraft = data; return {}; },
      getContentByType: async () => (writtenDraft ? liveAboutFixture({ liveData, draftData: writtenDraft }) : liveAboutFixture({ liveData })),
    }),
  });
  assert.equal(result.committed, true);
  assert.equal(result.match.matches.length, 80);
  assert.equal(result.match.alreadyMigrated.length, 1);
  // The pilot's own url in the written draft must be completely untouched.
  assert.equal(writtenDraft.CORE_TEAMS[0].people[0].image.url, pilotRow.CloudFrontURL);
});

test('main(): ALL 81 already migrated -- clean match, no write required, nothing sent to putContentByType', async () => {
  const dir = isolatedDir('main-all-migrated');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const rows = parseLedgerRows(ledgerPath);
  const entries = buildLiveEntryIndex(liveData);
  // Point every single live person's image at their own row's CloudFrontURL.
  for (const row of rows) {
    const entry = entries.find((e) => e.name === row.Name && e.section === row.Section);
    entry.image.url = row.CloudFrontURL;
  }
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    ...validDbBackupArgs(dir),
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => liveAboutFixture({ liveData }),
      putContentByType: async () => { putCalled = true; return {}; },
    }),
  });
  assert.equal(result.match.isClean, true);
  assert.equal(result.match.matches.length, 0);
  assert.equal(result.match.alreadyMigrated.length, 81);
  assert.equal(result.idempotent, true);
  assert.equal(putCalled, false, 'no write is required when every record is already migrated');
});

test('main(): an INCORRECT CloudFront URL for the same member (on the approved CDN, but not their own exact key) is MISMATCHED and aborts before any write', async () => {
  const dir = isolatedDir('main-wrong-cdn-key');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const perturbed = structuredClone(liveData);
  // A plausible-looking but WRONG CloudFront URL -- same origin, different object key.
  perturbed.CORE_TEAMS[0].people[0].image.url = 'https://d212p1v4mp4t9l.cloudfront.net/media/completely-different-key.png';
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    ...validDbBackupArgs(dir),
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => liveAboutFixture({ liveData: perturbed }),
      putContentByType: async () => { putCalled = true; return {}; },
    }),
  });
  assert.equal(result.aborted, true);
  assert.equal(result.match.mismatched.length, 1);
  assert.equal(result.match.alreadyMigrated.length, 0);
  assert.equal(putCalled, false);
  process.exitCode = 0;
});

test('main(): COMMIT writes the draft, backs it up first, verifies via read-back, updates all 81 and preserves K. Raghavendra Rao', async () => {
  const dir = isolatedDir('main-commit');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const backupDir = path.join(dir, 'backups');
  let writtenDraft = null;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    backupDir,
    ...validDbBackupArgs(dir),
    commit: true,
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      putContentByType: async (type, data) => { writtenDraft = data; return {}; },
      getContentByType: async () => (writtenDraft ? liveAboutFixture({ liveData, draftData: writtenDraft }) : liveAboutFixture({ liveData })),
    }),
  });
  assert.equal(result.committed, true);
  assert.equal(result.verified, true);
  assert.ok(fs.existsSync(result.backupPath), 'a backup file must exist before any write');
  assert.equal(writtenDraft.CORE_TEAMS[0].people[0].image.url, 'https://d212p1v4mp4t9l.cloudfront.net/media/core-0.png');
  assert.equal(writtenDraft.BOARD[0].image.url, 'https://d212p1v4mp4t9l.cloudfront.net/media/BOARD-0.png');
  const raghavendra = writtenDraft.CORE_TEAMS[0].people.find((p) => p.name === 'K. Raghavendra Rao');
  assert.equal(raghavendra.image, null, 'the additional roster member with no image must remain untouched');
});

// --- Database backup prerequisite blocking COMMIT (requirement 3) ----------
test('main(): COMMIT aborts when no database backup evidence is supplied at all (missing)', async () => {
  const dir = isolatedDir('main-dbbackup-missing');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    // dbBackupRestorePath intentionally omitted
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({ getContentByType: async () => liveAboutFixture({ liveData }), putContentByType: async () => { putCalled = true; return {}; } }),
  });
  assert.equal(result.aborted, true);
  assert.equal(putCalled, false);
  process.exitCode = 0;
});

test('main(): COMMIT aborts on STALE database backup evidence (a newer backup exists)', async () => {
  const dir = isolatedDir('main-dbbackup-stale');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const dbBackupRoot = path.join(dir, 'db-backups');
  const olderRestorePath = makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-06-01T00-00-00-000Z');
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    dbBackupRestorePath: olderRestorePath,
    dbBackupRoot,
    validateDbBackupManifest: () => ({ ok: true }),
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({ getContentByType: async () => liveAboutFixture({ liveData }), putContentByType: async () => { putCalled = true; return {}; } }),
  });
  assert.equal(result.aborted, true);
  assert.equal(putCalled, false);
  process.exitCode = 0;
});

test('main(): COMMIT aborts on INVALID database backup evidence (manifest validator rejects it)', async () => {
  const dir = isolatedDir('main-dbbackup-invalid');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const dbBackupRoot = path.join(dir, 'db-backups');
  const dbBackupRestorePath = makeDbBackupDir(dbBackupRoot, 'vyoma_2_0_test-2026-01-01T00-00-00-000Z');
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    dbBackupRestorePath,
    dbBackupRoot,
    validateDbBackupManifest: () => ({ ok: false, reason: 'incomplete mongodump' }),
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({ getContentByType: async () => liveAboutFixture({ liveData }), putContentByType: async () => { putCalled = true; return {}; } }),
  });
  assert.equal(result.aborted, true);
  assert.equal(putCalled, false);
  process.exitCode = 0;
});

test('main(): an existing, unrelated draft aborts before any write (and before the database backup check even runs)', async () => {
  const dir = isolatedDir('main-existing-draft');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => liveAboutFixture({ liveData, draftData: { someUnrelatedEdit: true } }),
      putContentByType: async () => { putCalled = true; return {}; },
    }),
  });
  assert.equal(result.aborted, true);
  assert.equal(putCalled, false);
  process.exitCode = 0;
});

test('main(): a concurrent change between the two pre-write reads aborts without writing', async () => {
  const dir = isolatedDir('main-concurrent');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  let call = 0;
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    ...validDbBackupArgs(dir),
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => {
        call += 1;
        return liveAboutFixture({ liveData, updatedAt: call === 1 ? '2026-01-01T00:00:00.000Z' : '2026-01-01T00:05:00.000Z' });
      },
      putContentByType: async () => { putCalled = true; return {}; },
    }),
  });
  assert.equal(fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('team-cms-reference-migration-backup-')).length, 1, 'the pre-change backup is written only to the test-owned directory');
  assert.equal(result.aborted, true);
  assert.equal(putCalled, false);
  process.exitCode = 0;
});

test('main(): a concurrent change detected immediately before PUBLISH aborts without publishing', async () => {
  const dir = isolatedDir('main-concurrent-publish');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const expectedNext = applyMatchesToContent(liveData, matchLedgerToLive(parseLedgerRows(ledgerPath), buildLiveEntryIndex(liveData)).matches);
  let call = 0;
  let publishCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    publish: true,
    confirmTarget: async () => true,
    confirmPublish: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => {
        call += 1;
        return liveAboutFixture({ liveData, draftData: expectedNext, updatedAt: call === 1 ? '2026-01-01T00:00:00.000Z' : '2026-01-01T00:05:00.000Z' });
      },
      publishContentByType: async () => { publishCalled = true; return {}; },
    }),
  });
  assert.equal(result.aborted, true);
  assert.equal(publishCalled, false);
  process.exitCode = 0;
});

test('main(): an interrupted write that reconciliation confirms DID land is treated as committed, not retried', async () => {
  const dir = isolatedDir('main-interrupted-applied');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  let putCallCount = 0;
  let expectedNext = null;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    ...validDbBackupArgs(dir),
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => (expectedNext ? liveAboutFixture({ liveData, draftData: expectedNext }) : liveAboutFixture({ liveData })),
      putContentByType: async (type, data) => {
        putCallCount += 1;
        expectedNext = data; // the write DID land server-side...
        throw new Error('connection reset'); // ...but the client never saw the response
      },
    }),
  });
  assert.equal(fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('team-cms-reference-migration-backup-')).length, 1, 'the pre-change backup is written only to the test-owned directory');
  assert.equal(putCallCount, 1, 'must never blindly retry the PUT itself');
  assert.equal(result.committed, true);
  assert.equal(result.verified, true);
});

test('main(): an interrupted write that reconciliation confirms did NOT land is reported as a safe, non-destructive failure', async () => {
  const dir = isolatedDir('main-interrupted-notapplied');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    ...validDbBackupArgs(dir),
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      putContentByType: async () => { throw new Error('timeout'); },
      getContentByType: async () => liveAboutFixture({ liveData }), // unchanged -- confirms nothing landed
    }),
  });
  assert.equal(fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('team-cms-reference-migration-backup-')).length, 1, 'the pre-change backup is written only to the test-owned directory');
  assert.equal(result.aborted, true);
  process.exitCode = 0;
});

// --- Idempotency -------------------------------------------------------------
test('main(): COMMIT is idempotent -- re-running after a prior successful write recognizes its own draft and writes nothing again', async () => {
  const dir = isolatedDir('main-idempotent');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const expectedNext = applyMatchesToContent(liveData, matchLedgerToLive(parseLedgerRows(ledgerPath), buildLiveEntryIndex(liveData)).matches);
  let putCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    commit: true,
    backupDir: path.join(dir, 'backups'),
    confirmTarget: async () => true,
    confirmWrite: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => liveAboutFixture({ liveData, draftData: expectedNext }),
      putContentByType: async () => { putCalled = true; return {}; },
    }),
  });
  assert.equal(result.idempotent, true);
  assert.equal(putCalled, false, 'an already-applied draft must never be written again');
});

test('main(): PUBLISH re-verifies the draft matches freshly recomputed state before publishing', async () => {
  const dir = isolatedDir('main-publish');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  const expectedNext = applyMatchesToContent(liveData, matchLedgerToLive(parseLedgerRows(ledgerPath), buildLiveEntryIndex(liveData)).matches);
  let publishCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    publish: true,
    confirmTarget: async () => true,
    confirmPublish: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => liveAboutFixture({ liveData, draftData: expectedNext }),
      publishContentByType: async () => { publishCalled = true; return {}; },
    }),
  });
  assert.equal(publishCalled, true);
  assert.equal(result.published, true);
});

test('main(): PUBLISH refuses when the current draft does not match what would be computed fresh today', async () => {
  const dir = isolatedDir('main-publish-stale');
  const { ledgerPath, expectedLedgerSha256, liveData } = setupFullValidLedger(dir);
  let publishCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    ledgerPath,
    expectedLedgerSha256,
    originalPackageCsvPath: ledgerPath,
    publish: true,
    confirmTarget: async () => true,
    confirmPublish: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getContentByType: async () => liveAboutFixture({ liveData, draftData: { somethingStale: true } }),
      publishContentByType: async () => { publishCalled = true; return {}; },
    }),
  });
  assert.equal(result.aborted, true);
  assert.equal(publishCalled, false);
  process.exitCode = 0;
});

test('main(): rejects running --commit and --publish together', async () => {
  await assert.rejects(() => main({ apiBase: 'x', expectedCdnOrigin: 'y', commit: true, publish: true }), /never together/);
});
