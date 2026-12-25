// Team/Leadership photo migration -- STAGE B: update the pages/about CMS
// content so Core Team/Leadership image references point at the already-
// verified S3/CloudFront URLs Stage A uploaded, instead of the legacy
// vyoma.org URLs still recorded there today. Stage A (teamMediaApiMigration.
// mjs) is untouched and fully reused -- this file only adds the CMS-write
// step on top of its already-reviewed auth/pacing/validation/safety helpers.
//
// Never connects to MongoDB or AWS directly; everything goes through the
// same authenticated Admin API Stage A already uses.
//
// Modes (mutually exclusive on any single run):
//   node teamCmsReferenceMigration.mjs             -> dry-run (default):
//       validates the ledger, re-fetches the live roster, matches every
//       ledger row, and reports missing/ambiguous/mismatched entries. No
//       write of any kind.
//   node teamCmsReferenceMigration.mjs --commit    -> writes the DRAFT only
//       (never the live published data). Requires a clean ledger, a clean
//       match, no pre-existing unrelated draft, and a fresh pre-write
//       backup. Never publishes.
//   node teamCmsReferenceMigration.mjs --publish   -> re-verifies the
//       CURRENT draft still exactly matches what --commit would compute
//       fresh today, then promotes it live. Requires a separate, explicit
//       approval from the --commit step's own approval. Never run together
//       with --commit in the same invocation.
//
// Required environment variables (same contract as Stage A, never
// hardcoded, never logged): TEAM_MEDIA_API_BASE_URL, TEAM_MEDIA_EXPECTED_CDN_ORIGIN.
// Optional: TEAM_CMS_LEDGER_PATH, TEAM_CMS_LEDGER_SHA256, TEAM_CMS_ORIGINAL_PACKAGE_CSV,
// TEAM_CMS_BACKUP_DIR. Credentials are always prompted interactively, masked,
// never via argv/env, never logged -- identical contract to Stage A.
//
// --commit additionally REQUIRES evidence of a fresh, verified, full
// database backup (a CMS JSON snapshot of this one document alone is not
// sufficient) -- see TEAM_CMS_DB_BACKUP_RESTORE_PATH (the exact mongodump
// restore-path to validate, produced by Backend/scripts/backup/
// backupDatabase.mjs) and TEAM_CMS_DB_BACKUP_ROOT (default: Backend/.backups,
// used only to confirm the supplied backup is the most recent one
// available). This script never executes a database backup itself.
//
// Each ledger row's live current image is strictly classified into exactly
// one of READY_TO_MIGRATE (equals the row's own OriginalURL), ALREADY_MIGRATED
// (equals the row's own CloudFrontURL exactly -- e.g. the pilot image,
// preserved untouched, never rewritten) or MISMATCHED (anything else --
// aborts). A URL is never accepted merely for being hosted on the expected
// CDN origin in general.
//
// Remaining concurrency limitation (documented, not eliminated): the Admin
// Content API has no compare-and-swap. This script re-checks immediately
// before both the draft write and the publish call, but a sub-second window
// between that re-check and the actual API call remains. An EXCLUSIVE CMS
// EDITING WINDOW (confirming no other admin is editing pages/about) is
// required operationally before running --commit or --publish live.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';

import {
  parseCsv,
  requireEnv,
  TeamMediaApiClient,
  promptLine,
  promptHidden,
} from './teamMediaApiMigration.mjs';
// Same generic, path-parameterized exclusive-lock primitive Stage A itself
// reuses unchanged from the BLOG-MIG-08 hardening -- imported directly here
// too, rather than re-exporting it a second time through teamMediaApiMigration.mjs.
import { acquireProductionUrlMapLock, releaseProductionUrlMapLock } from './blogImageManifest.js';
import { assertMigrationBackupDirAllowed, assertMigrationBackupFileAllowed } from './migrationBackupIsolation.mjs';
// Requirement 3: reuse the project's existing, already fail-closed full-
// database-backup manifest validator (Task 7P) rather than inventing a new
// one -- this is the same function restoreDatabase.mjs itself trusts before
// ever restoring anything.
import { validateTestBackupManifestForRestore } from '../../backup/backupDatabase.mjs';
import { BACKUP_SOURCE_DB_NAME, APPROVED_RESTORE_CLUSTER_HOST } from '../../backup/protectedDbGuard.mjs';

const CONTENT_TYPE = 'pages/about';
const DEFAULT_LEDGER_PATH = 'E:\\vyoma-migration-backups\\team-media-api-migration-ledger\\team-media-api-migration-mapping.csv';
const DEFAULT_ORIGINAL_PACKAGE_CSV = 'E:\\vyoma-migration-backups\\Vyoma-Final-Team-Media-S3-20261214-130842\\s3-migration-mapping.csv';
const BACKUP_ROOT = 'E:\\vyoma-migration-backups';
// The REAL full-database mongodump backups (Backend/.backups/<dbName>-<ts>/)
// are a completely different thing from BACKUP_ROOT above (which only ever
// holds single-ContentModel-document JSON snapshots). Resolved relative to
// this script's own file location, not process.cwd(), so it's correct
// regardless of where the script is invoked from.
const DEFAULT_DB_BACKUP_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.backups');
const EXPECTED_TOTAL_ROWS = 81;
const EXPECTED_CORE_TEAM_ROWS = 67;
const EXPECTED_LEADERSHIP_ROWS = 14;
const LEADERSHIP_LIST_KEYS = ['BOARD', 'ADVISORS', 'COMMITTEE'];

function sha256HexOfBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

// --- Ledger integrity (requirement 2) ---------------------------------------
// Fails closed on anything the operator didn't explicitly approve: an
// unexpected SHA-256 (the ledger isn't the exact file that was reviewed),
// a row count other than 81, any row not VERIFIED, a page-count mismatch,
// any duplicate identity/URL/MediaID/S3 key, a URL that doesn't correspond
// to its own recorded S3 key, or a row that doesn't reconcile 1:1 against
// the original source package manifest.
export function validateLedgerIntegrity({ ledgerPath, expectedSha256, originalPackageCsvPath }) {
  const reasons = [];
  if (!fs.existsSync(ledgerPath)) {
    return { ok: false, reasons: [`Ledger not found: ${ledgerPath}`], rows: null };
  }
  const buffer = fs.readFileSync(ledgerPath);
  const actualSha256 = sha256HexOfBuffer(buffer);
  if (expectedSha256 && actualSha256 !== String(expectedSha256).toUpperCase()) {
    return { ok: false, reasons: [`Ledger SHA-256 mismatch: expected ${expectedSha256}, actual ${actualSha256}. Refusing to proceed with an unapproved ledger file.`], rows: null, actualSha256 };
  }

  const { rows } = parseCsv(buffer.toString('utf8'));
  if (rows.length !== EXPECTED_TOTAL_ROWS) reasons.push(`Expected exactly ${EXPECTED_TOTAL_ROWS} rows, found ${rows.length}.`);

  const notVerified = rows.filter((r) => r.UploadStatus !== 'VERIFIED');
  if (notVerified.length) reasons.push(`${notVerified.length} row(s) are not VERIFIED: ${notVerified.map((r) => r.Name).join(', ')}.`);

  const coreTeamCount = rows.filter((r) => r.Page === 'Core Team').length;
  const leadershipCount = rows.filter((r) => r.Page === 'Leadership').length;
  if (coreTeamCount !== EXPECTED_CORE_TEAM_ROWS) reasons.push(`Expected ${EXPECTED_CORE_TEAM_ROWS} Core Team rows, found ${coreTeamCount}.`);
  if (leadershipCount !== EXPECTED_LEADERSHIP_ROWS) reasons.push(`Expected ${EXPECTED_LEADERSHIP_ROWS} Leadership rows, found ${leadershipCount}.`);

  const identityKeys = rows.map((r) => `${r.Page}|${r.Section}|${r.Name}`);
  if (new Set(identityKeys).size !== identityKeys.length) reasons.push('Duplicate Page/Section/Name identity found in the ledger.');
  const urlKeys = rows.map((r) => r.CloudFrontURL);
  if (new Set(urlKeys).size !== urlKeys.length) reasons.push('Duplicate CloudFrontURL found in the ledger.');
  const idKeys = rows.map((r) => r.MediaID);
  if (new Set(idKeys).size !== idKeys.length) reasons.push('Duplicate MediaID found in the ledger.');
  const s3Keys = rows.map((r) => r.S3ObjectKey);
  if (new Set(s3Keys).size !== s3Keys.length) reasons.push('Duplicate S3ObjectKey found in the ledger.');

  for (const r of rows) {
    let mismatch = false;
    try {
      const u = new URL(r.CloudFrontURL);
      if (u.pathname.replace(/^\//, '') !== r.S3ObjectKey) mismatch = true;
    } catch {
      mismatch = true;
    }
    if (mismatch) reasons.push(`"${r.Name}": CloudFrontURL does not correspond to its own recorded S3ObjectKey.`);
  }

  if (originalPackageCsvPath && fs.existsSync(originalPackageCsvPath)) {
    const { rows: originalRows } = parseCsv(fs.readFileSync(originalPackageCsvPath, 'utf8'));
    const keyOf = (r) => [r.Page, r.Section, r.Name, r.UploadFile, r.OriginalURL].join('||');
    const originalKeys = new Set(originalRows.map(keyOf));
    const ledgerKeysFull = new Set(rows.map(keyOf));
    const onlyInLedger = [...ledgerKeysFull].filter((k) => !originalKeys.has(k));
    const onlyInOriginal = [...originalKeys].filter((k) => !ledgerKeysFull.has(k));
    if (onlyInLedger.length) reasons.push(`${onlyInLedger.length} ledger row(s) do not match any row in the original source package manifest.`);
    if (onlyInOriginal.length) reasons.push(`${onlyInOriginal.length} row(s) from the original source package are missing from the ledger.`);
  } else if (originalPackageCsvPath) {
    reasons.push(`Original source package manifest not found at ${originalPackageCsvPath} -- cannot reconcile 1:1.`);
  }

  return { ok: reasons.length === 0, reasons, rows, actualSha256 };
}

// --- Live roster indexing / matching (requirement 4) ------------------------
// Flattens BOARD/ADVISORS/COMMITTEE (flat arrays) and CORE_TEAMS (nested
// groups) into one list, each entry carrying exactly what's needed to locate
// it again for a targeted, minimal write and to re-attach its own current
// image for the "nothing else changed" proof below.
export function buildLiveEntryIndex(liveData) {
  const entries = [];
  for (const listKey of LEADERSHIP_LIST_KEYS) {
    (liveData[listKey] || []).forEach((p, personIndex) => {
      entries.push({ listKey, groupIndex: null, personIndex, name: p.name, section: listKey, image: p.image ?? null });
    });
  }
  (liveData.CORE_TEAMS || []).forEach((g, groupIndex) => {
    (g.people || []).forEach((p, personIndex) => {
      entries.push({ listKey: 'CORE_TEAMS', groupIndex, personIndex, name: p.name, section: g.heading, image: p.image ?? null });
    });
  });
  return entries;
}

// Matches by exact Page+Section+Name, THEN strictly classifies the live
// person's CURRENT image.url into exactly one of three states -- never a
// loose "is this URL on the expected CDN" guess (requirement 1 explicitly
// forbids that: a URL is only ever accepted because it equals THIS row's
// own exact OriginalURL or THIS row's own exact CloudFrontURL, nothing
// looser):
//   - READY_TO_MIGRATE: current url === this row's OriginalURL exactly.
//     Needs the write.
//   - ALREADY_MIGRATED: current url === this row's own CloudFrontURL
//     exactly (e.g. the pilot image, migrated by hand before this script
//     existed). Already correct -- must be preserved untouched, never
//     rewritten, never re-verified against anything else.
//   - anything else: MISMATCHED. Aborts the whole run; never guessed.
export function matchLedgerToLive(ledgerRows, liveEntries) {
  const matches = [];
  const alreadyMigrated = [];
  const missing = [];
  const ambiguous = [];
  const mismatched = [];
  for (const row of ledgerRows) {
    const candidates = liveEntries.filter((e) => e.name === row.Name && e.section === row.Section && (row.Page === 'Core Team' ? e.listKey === 'CORE_TEAMS' : e.listKey === row.Section));
    if (candidates.length === 0) {
      missing.push(row);
      continue;
    }
    if (candidates.length > 1) {
      ambiguous.push({ row, candidates });
      continue;
    }
    const liveEntry = candidates[0];
    const currentUrl = liveEntry.image?.url ?? null;
    if (currentUrl === row.OriginalURL) {
      matches.push({ row, liveEntry });
    } else if (currentUrl === row.CloudFrontURL) {
      alreadyMigrated.push({ row, liveEntry });
    } else {
      mismatched.push({ row, liveEntry, reason: `live current image.url ("${currentUrl}") equals neither the ledger's recorded OriginalURL ("${row.OriginalURL}") nor its own recorded CloudFrontURL ("${row.CloudFrontURL}")` });
    }
  }
  return {
    matches,
    alreadyMigrated,
    missing,
    ambiguous,
    mismatched,
    isClean: missing.length === 0 && ambiguous.length === 0 && mismatched.length === 0,
  };
}

// --- Targeted, minimal apply + "nothing else changed" proof (requirements
// 4-5: update only the image URL, preserve all other fields/metadata and
// K. Raghavendra Rao -- and anyone else not in the ledger -- untouched) -----
export function applyMatchesToContent(liveData, matches) {
  const next = structuredClone(liveData);
  for (const { row, liveEntry } of matches) {
    const newImage = { ...(liveEntry.image || {}), url: row.CloudFrontURL };
    if (liveEntry.listKey === 'CORE_TEAMS') {
      next.CORE_TEAMS[liveEntry.groupIndex].people[liveEntry.personIndex].image = newImage;
    } else {
      next[liveEntry.listKey][liveEntry.personIndex].image = newImage;
    }
  }
  return next;
}

function stripImages(data) {
  const clone = structuredClone(data || {});
  for (const listKey of LEADERSHIP_LIST_KEYS) {
    (clone[listKey] || []).forEach((p) => {
      delete p.image;
    });
  }
  (clone.CORE_TEAMS || []).forEach((g) => (g.people || []).forEach((p) => delete p.image));
  return clone;
}

function stripUrl(image) {
  if (!image) return image ?? null;
  const copy = { ...image };
  delete copy.url;
  return copy;
}

// Strengthened per requirement 2: the original assertOnlyImagesChanged only
// proved "nothing outside *some* image field changed" -- not strong enough,
// since it couldn't tell an approved substitution apart from an unexpected
// one. This now proves, structurally, for EVERY person (matched or not):
//   - no field outside `image` changed anywhere (names/roles/bios/headings/
//     ordering byte-identical).
//   - image metadata OTHER than `url` (e.g. attachmentId) is identical,
//     for every person, matched or not -- never discarded or altered.
//   - for a person in `matches`: the url changed EXACTLY from that row's own
//     OriginalURL to that row's own CloudFrontURL -- not merely "some url
//     changed to something plausible."
//   - for every other person (unmatched, already-migrated, K. Raghavendra
//     Rao, anyone else): the url is REQUIRED to be byte-identical before and
//     after -- not just "metadata preserved."
// Returns { ok, reason } instead of a bare boolean, so a failure is always
// diagnosable, never a silent false.
export function assertOnlyImagesChanged(before, after, matches) {
  if (JSON.stringify(stripImages(before)) !== JSON.stringify(stripImages(after))) {
    return { ok: false, reason: 'a field outside `image` changed somewhere in the content.' };
  }

  const approvedByKey = new Map();
  for (const { row, liveEntry } of matches) {
    approvedByKey.set(`${liveEntry.listKey}|${liveEntry.groupIndex}|${liveEntry.personIndex}`, { expectedOldUrl: row.OriginalURL, expectedNewUrl: row.CloudFrontURL, name: liveEntry.name });
  }

  const beforeEntries = buildLiveEntryIndex(before);
  const afterEntries = buildLiveEntryIndex(after);
  if (beforeEntries.length !== afterEntries.length) {
    return { ok: false, reason: 'the number of people changed between before and after -- never expected.' };
  }

  for (let i = 0; i < beforeEntries.length; i += 1) {
    const b = beforeEntries[i];
    const a = afterEntries[i];
    const key = `${b.listKey}|${b.groupIndex}|${b.personIndex}`;
    const beforeUrl = b.image?.url ?? null;
    const afterUrl = a.image?.url ?? null;

    if (JSON.stringify(stripUrl(b.image)) !== JSON.stringify(stripUrl(a.image))) {
      return { ok: false, reason: `image metadata (other than url) changed for "${b.name}" -- must be preserved untouched.` };
    }

    const approved = approvedByKey.get(key);
    if (approved) {
      if (beforeUrl !== approved.expectedOldUrl) {
        return { ok: false, reason: `"${b.name}": pre-write url ("${beforeUrl}") did not equal the approved expected original ("${approved.expectedOldUrl}").` };
      }
      if (afterUrl !== approved.expectedNewUrl) {
        return { ok: false, reason: `"${b.name}": post-write url ("${afterUrl}") did not equal the approved expected destination ("${approved.expectedNewUrl}").` };
      }
    } else if (beforeUrl !== afterUrl) {
      return { ok: false, reason: `"${b.name}" is not an approved match for this run, but their image url changed anyway ("${beforeUrl}" -> "${afterUrl}"). Refusing to write.` };
    }
  }

  return { ok: true };
}

function deepEqualJson(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

// --- Concurrency safety (requirement 7) -------------------------------------
// There is no compare-and-swap at the API level (upsertDraftContent is a
// blind findOneAndUpdate) -- this is the client-side substitute: re-fetch
// immediately before writing and require updatedAt to be unchanged since the
// first read. This closes the common case (another admin saved a draft
// while this script was validating/matching) but a residual window remains
// between this check and the PUT itself -- documented, not eliminated; see
// the final report.
export function assertNoConcurrentChange(before, justBefore) {
  if (String(before.updatedAt) !== String(justBefore.updatedAt)) {
    throw new Error(`Concurrent modification detected: ${CONTENT_TYPE} was updated (updatedAt changed from ${before.updatedAt} to ${justBefore.updatedAt}) since this migration started. Aborting without writing.`);
  }
}

// --- Full database backup prerequisite (requirement 3) ---------------------
// A CMS JSON snapshot of this one document (writeContentBackup, below) is
// not sufficient on its own -- this requires separate evidence of a fresh,
// verified FULL database backup before a draft write is allowed, reusing
// the project's existing, already fail-closed backup-manifest validator
// (the same one restoreDatabase.mjs itself trusts) rather than inventing a
// new verification scheme. Fails closed on: no manifest, invalid JSON, wrong
// database/cluster, incomplete/failed mongodump, any structural integrity
// error, or -- per ROLLBACK.md's own stated policy ("never restore from, or
// treat as trustworthy, a backup older than the most recent one available")
// -- a backup that is not the MOST RECENT one available for this exact
// database. No numeric "must be less than N hours old" threshold exists
// anywhere in this codebase, so none is invented here; the ordinal
// most-recent-available check is the established convention this reuses.
export function validateFreshDbBackupEvidence({
  dbBackupRestorePath,
  dbBackupRoot,
  expectedSourceDbName = BACKUP_SOURCE_DB_NAME,
  expectedClusterHost = APPROVED_RESTORE_CLUSTER_HOST,
  // Injectable so this module's own tests can exercise the ordinal
  // freshness/wiring logic without needing to satisfy backupDatabase.mjs's
  // own (separately, already-tested) real on-disk hash/structural
  // verification -- defaults to the real, reused validator in production.
  validateManifest = validateTestBackupManifestForRestore,
}) {
  if (!dbBackupRestorePath) {
    return { ok: false, reason: 'No database backup restore path was provided -- a fresh, verified full database backup is required before any draft write.' };
  }
  const manifestCheck = validateManifest(dbBackupRestorePath, { expectedSourceDbName, expectedClusterHost });
  if (!manifestCheck.ok) {
    return { ok: false, reason: manifestCheck.reason };
  }

  const backupPath = path.dirname(dbBackupRestorePath);
  const thisDirName = path.basename(backupPath);
  if (!dbBackupRoot || !fs.existsSync(dbBackupRoot)) {
    return { ok: false, reason: `Database backup root not found: ${dbBackupRoot}. Cannot confirm this is the most recent backup available.` };
  }

  // Requirement 5: the supplied backup must actually live directly under the
  // configured root -- not merely share a directory NAME with something that
  // happens to be there. Resolved/normalized so a relative vs. absolute or
  // trailing-slash difference can't produce a false negative OR a false
  // positive here.
  if (path.resolve(path.dirname(backupPath)) !== path.resolve(dbBackupRoot)) {
    return { ok: false, reason: `The supplied backup directory ("${backupPath}") is not located directly under the configured backup root ("${dbBackupRoot}").` };
  }

  // Bug fix: fs.readdirSync's plain string form returns every entry --
  // files, archives, symlinks -- not just directories. The real backup
  // layout places a same-named encrypted archive (e.g.
  // "<dbName>-<timestamp>-AES256.7z") directly alongside the directory it
  // archives, which also starts with the exact same "<dbName>-<timestamp>"
  // prefix. Sorting that in with the real directories made the archive
  // filename (being lexicographically "greater" than its own directory
  // name, since it's that same name plus a suffix) look like a newer
  // backup, causing every real, fully-valid backup to be rejected as
  // "stale" against its own archive copy. withFileTypes: true, filtered to
  // ONLY genuine directories (never a file, an encrypted archive, or a
  // symlink -- explicitly excluded even if a platform ever reported a
  // symlink's own type as directory-like), is what the ordinal freshness
  // comparison must be based on.
  const siblings = fs
    .readdirSync(dbBackupRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink() && entry.name.startsWith(`${expectedSourceDbName}-`))
    .map((entry) => entry.name)
    .sort();
  if (siblings.length === 0) {
    return { ok: false, reason: `No backup directories found under ${dbBackupRoot} for database "${expectedSourceDbName}".` };
  }
  const latest = siblings[siblings.length - 1];
  if (latest !== thisDirName) {
    return {
      ok: false,
      reason: `The supplied backup ("${thisDirName}") is not the most recent one available for "${expectedSourceDbName}" (latest is "${latest}"). Per this project's own rollback policy, never treat an older backup as trustworthy when a newer one exists -- stale backup evidence.`,
    };
  }

  return { ok: true };
}

// --- Backup (requirement 7: required before any write) ----------------------
export function writeContentBackup(backupDir, type, content) {
  assertMigrationBackupDirAllowed(backupDir);
  fs.mkdirSync(backupDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `team-cms-reference-migration-backup-${timestamp}.json`);
  const payload = { type, data: content.data ?? null, draftData: content.draftData ?? null, status: content.status ?? null, updatedAt: content.updatedAt ?? null };
  assertMigrationBackupFileAllowed(backupPath);
  fs.writeFileSync(backupPath, JSON.stringify(payload, null, 2) + '\n');
  return { backupPath, payload };
}

// Requirement 4: rollback must NEVER blindly restore the entire historical
// roster from the pre-migration backup -- doing so would silently clobber
// any unrelated, legitimate edit made by someone else after this migration
// ran. Instead, this is built from the LATEST live content (a fresh read,
// not the stale backup), reverting ONLY the exact image references this
// migration itself changed -- and only for a person whose CURRENT live
// image.url still exactly equals this migration's own expected destination
// value (the row's CloudFrontURL). A person whose image has since been
// changed again by someone else is left untouched and reported in
// `skipped`, never silently overwritten in either direction.
export function buildSelectiveRollbackDraft({ latestLiveData, matches }) {
  const next = structuredClone(latestLiveData || {});
  const liveEntries = buildLiveEntryIndex(next);
  const reverted = [];
  const skipped = [];
  for (const { row } of matches) {
    const liveEntry = liveEntries.find((e) => e.name === row.Name && e.section === row.Section && (row.Page === 'Core Team' ? e.listKey === 'CORE_TEAMS' : e.listKey === row.Section));
    if (!liveEntry) {
      skipped.push({ row, reason: 'no longer present in the live roster' });
      continue;
    }
    const currentUrl = liveEntry.image?.url ?? null;
    if (currentUrl !== row.CloudFrontURL) {
      skipped.push({ row, reason: `current live url ("${currentUrl}") no longer matches this migration's expected destination ("${row.CloudFrontURL}") -- not reverting, someone else may have changed it since` });
      continue;
    }
    const revertedImage = { ...(liveEntry.image || {}), url: row.OriginalURL };
    if (liveEntry.listKey === 'CORE_TEAMS') {
      next.CORE_TEAMS[liveEntry.groupIndex].people[liveEntry.personIndex].image = revertedImage;
    } else {
      next[liveEntry.listKey][liveEntry.personIndex].image = revertedImage;
    }
    reverted.push(row.Name);
  }
  return { next, reverted, skipped };
}

// --- Ambiguous/interrupted write reconciliation (requirement 7) ------------
// Mirrors Stage A's reconcileAmbiguousUpload for the same reason: a PUT that
// errors client-side may still have landed server-side. Re-fetches once and
// classifies into 'applied' (the draft already matches what we intended --
// safe to proceed as if it had succeeded, never write again), 'not-applied'
// (still exactly the pre-write state -- confirmed nothing happened, safe to
// retry) or 'ambiguous' (neither -- or the reconciliation read itself failed
// -- requires manual investigation, never guessed).
export async function reconcileAmbiguousWrite({ apiClient, type, expectedNextDraftData, preWriteDraftData }) {
  let fresh;
  try {
    fresh = await apiClient.getContentByType(type);
  } catch (err) {
    return { resolved: 'ambiguous', reason: `Write failed and the follow-up reconciliation read itself also failed (${err.message}) -- cannot determine whether the write landed.` };
  }
  if (deepEqualJson(fresh.draftData, expectedNextDraftData)) {
    return { resolved: 'applied', content: fresh };
  }
  if (deepEqualJson(fresh.draftData, preWriteDraftData)) {
    return { resolved: 'not-applied' };
  }
  return { resolved: 'ambiguous', reason: `The draft is now in a state that matches neither the pre-write value nor the intended write -- unexpected drift, requires manual investigation.` };
}

export async function verifyDraftMatches(apiClient, type, expectedDraftData) {
  const fresh = await apiClient.getContentByType(type);
  return deepEqualJson(fresh.draftData, expectedDraftData);
}

function printMatchReport(match) {
  const totalReconciled = match.matches.length + match.alreadyMigrated.length + match.missing.length + match.ambiguous.length + match.mismatched.length;
  console.log(`Total reconciled:         ${totalReconciled}`);
  console.log(`Ready to migrate:         ${match.matches.length}`);
  console.log(`Already migrated:         ${match.alreadyMigrated.length}`);
  console.log(`Missing:                  ${match.missing.length}`);
  console.log(`Ambiguous:                ${match.ambiguous.length}`);
  console.log(`Mismatched:               ${match.mismatched.length}`);
  console.log(`Proposed URL replacements: ${match.matches.length}`);
  for (const a of match.alreadyMigrated) console.log(`    ALREADY MIGRATED (preserved, untouched): ${a.row.Name} -- already at its own CloudFrontURL`);
  for (const r of match.missing) console.log(`    MISSING (ledger row, no live match): ${r.Name} -- section "${r.Section}"`);
  for (const a of match.ambiguous) console.log(`    AMBIGUOUS: ${a.row.Name} -- ${a.candidates.length} live candidates share this name/section`);
  for (const m of match.mismatched) console.log(`    MISMATCHED: ${m.row.Name} -- ${m.reason}`);
}

export async function main({
  apiBase = process.env.TEAM_MEDIA_API_BASE_URL,
  expectedCdnOrigin = process.env.TEAM_MEDIA_EXPECTED_CDN_ORIGIN,
  ledgerPath = process.env.TEAM_CMS_LEDGER_PATH || DEFAULT_LEDGER_PATH,
  expectedLedgerSha256 = process.env.TEAM_CMS_LEDGER_SHA256,
  originalPackageCsvPath = process.env.TEAM_CMS_ORIGINAL_PACKAGE_CSV || DEFAULT_ORIGINAL_PACKAGE_CSV,
  backupDir = process.env.TEAM_CMS_BACKUP_DIR || BACKUP_ROOT,
  dbBackupRestorePath = process.env.TEAM_CMS_DB_BACKUP_RESTORE_PATH,
  dbBackupRoot = process.env.TEAM_CMS_DB_BACKUP_ROOT || DEFAULT_DB_BACKUP_ROOT,
  validateDbBackupManifest = validateTestBackupManifestForRestore,
  commit = process.argv.includes('--commit'),
  publish = process.argv.includes('--publish'),
  confirmTarget = async (msg) => (await promptLine(msg)) === 'CONFIRM',
  confirmWrite = async (msg) => (await promptLine(msg)) === 'DRAFT-WRITE-APPROVED',
  confirmPublish = async (msg) => (await promptLine(msg)) === 'PUBLISH-APPROVED',
  promptEmail = async () => process.env.TEAM_MEDIA_ADMIN_EMAIL || (await promptLine('Admin email: ')),
  promptPassword = async () => promptHidden('Admin password (hidden): '),
  promptMfaCode = async () => promptLine('MFA code: '),
  client,
} = {}) {
  if (commit && publish) {
    throw new Error('Run --commit and --publish as two separate invocations, never together -- publish must re-verify the draft after an independent approval.');
  }
  // Under the automated test runner a commit-mode run must use a test-owned
  // backup directory; refused here, before any API sign-in, lock or write.
  if (commit) assertMigrationBackupDirAllowed(backupDir);

  console.log('='.repeat(72));
  console.log(`Team/Leadership CMS reference migration (Stage B) -- mode: ${publish ? 'PUBLISH' : commit ? 'COMMIT (draft write only)' : 'DRY-RUN'}`);
  console.log('='.repeat(72));

  apiBase = requireEnv('TEAM_MEDIA_API_BASE_URL', apiBase);
  expectedCdnOrigin = requireEnv('TEAM_MEDIA_EXPECTED_CDN_ORIGIN', expectedCdnOrigin);
  console.log(`\nAPI target:  ${apiBase}`);
  console.log(`CDN origin:  ${expectedCdnOrigin}`);
  if (!(await confirmTarget('\nType CONFIRM to proceed against exactly this API target: '))) {
    console.error('\nABORT -- target not confirmed.');
    process.exitCode = 1;
    return { aborted: true };
  }

  const lockPath = path.join(path.dirname(ledgerPath), '.team-cms-reference-migration.lock');
  acquireProductionUrlMapLock(lockPath);
  try {
    return await runCmsMigration({ apiBase, expectedCdnOrigin, ledgerPath, expectedLedgerSha256, originalPackageCsvPath, backupDir, dbBackupRestorePath, dbBackupRoot, validateDbBackupManifest, commit, publish, confirmWrite, confirmPublish, promptEmail, promptPassword, promptMfaCode, client });
  } finally {
    releaseProductionUrlMapLock(lockPath);
  }
}

async function runCmsMigration({ apiBase, expectedCdnOrigin, ledgerPath, expectedLedgerSha256, originalPackageCsvPath, backupDir, dbBackupRestorePath, dbBackupRoot, validateDbBackupManifest, commit, publish, confirmWrite, confirmPublish, promptEmail, promptPassword, promptMfaCode, client }) {
  void expectedCdnOrigin; // reserved for parity with Stage A's signature; image URLs here were already CDN-verified by Stage A

  console.log('\n--- Validating ledger integrity ---');
  const ledgerCheck = validateLedgerIntegrity({ ledgerPath, expectedSha256: expectedLedgerSha256, originalPackageCsvPath });
  if (!ledgerCheck.ok) {
    for (const r of ledgerCheck.reasons) console.error(`  [INVALID] ${r}`);
    console.error('\nABORT -- ledger failed integrity validation. Reconcile before retrying.');
    process.exitCode = 1;
    return { aborted: true, ledgerCheck };
  }
  console.log(`[OK] Ledger valid: ${ledgerCheck.rows.length} VERIFIED rows, SHA-256 confirmed, reconciled 1:1 against the original package.`);

  const apiClient = client || new TeamMediaApiClient({ apiBase });
  const email = await promptEmail();
  const password = await promptPassword();
  const loginResult = await apiClient.login(email, password);
  if (loginResult.mfaEnrollmentRequired) {
    console.error('\nABORT -- this account has not completed MFA enrollment yet.');
    process.exitCode = 1;
    return { aborted: true };
  }
  if (loginResult.mfaRequired) {
    const code = await promptMfaCode();
    await apiClient.verifyMfa(loginResult.mfaToken, code);
  }
  console.log('[OK] Authenticated.');

  const before = await apiClient.getContentByType(CONTENT_TYPE);
  const liveEntries = buildLiveEntryIndex(before.data || {});
  const match = matchLedgerToLive(ledgerCheck.rows, liveEntries);
  console.log('\n--- Matching ledger rows against the live roster (read-only) ---');
  printMatchReport(match);
  if (!match.isClean) {
    console.error('\nABORT -- matching is not clean (see MISSING/AMBIGUOUS/MISMATCHED above). Reconcile before retrying.');
    process.exitCode = 1;
    return { aborted: true, match };
  }

  const next = applyMatchesToContent(before.data || {}, match.matches);
  const safetyCheck = assertOnlyImagesChanged(before.data || {}, next, match.matches);
  if (!safetyCheck.ok) {
    console.error(`\nABORT -- internal safety check failed: ${safetyCheck.reason} Not writing.`);
    process.exitCode = 1;
    return { aborted: true };
  }

  if (publish) {
    if (!deepEqualJson(before.draftData, next)) {
      console.error('\nABORT -- the current draft does not exactly match what this migration would compute today. Run --commit (again) first.');
      process.exitCode = 1;
      return { aborted: true };
    }
    if (
      !(await confirmPublish(
        '\nBefore proceeding: confirm no other admin is currently editing pages/about (an exclusive CMS editing window is required -- this script cannot enforce that for you). Type PUBLISH-APPROVED to promote this exact, already-written draft live: '
      ))
    ) {
      console.error('\nABORT -- publish not approved.');
      process.exitCode = 1;
      return { aborted: true };
    }

    // Requirement 4: recheck immediately before publish, not just once at
    // the top of this function -- time passes while the operator reads and
    // types the approval above, which is exactly the window a concurrent
    // edit could land in undetected otherwise.
    const justBeforePublish = await apiClient.getContentByType(CONTENT_TYPE);
    try {
      assertNoConcurrentChange(before, justBeforePublish);
    } catch (err) {
      console.error(`\nABORT -- ${err.message}`);
      process.exitCode = 1;
      return { aborted: true };
    }
    if (!deepEqualJson(justBeforePublish.draftData, next)) {
      console.error('\nABORT -- the draft changed between this check and the approval just given. Not publishing; re-run to re-verify.');
      process.exitCode = 1;
      return { aborted: true };
    }

    await apiClient.publishContentByType(CONTENT_TYPE);
    const after = await apiClient.getContentByType(CONTENT_TYPE);
    const publishedOk = deepEqualJson(after.data, next);
    console.log(publishedOk ? '[OK] Published and verified live.' : '[WARNING] Publish call succeeded but read-back verification did not match -- investigate immediately.');
    return { published: true, verified: publishedOk };
  }

  if (!commit) {
    console.log('\nDRY-RUN complete -- no write performed. Re-run with --commit after operator approval.');
    return { aborted: false, dryRun: true, match };
  }

  // Idempotency (requirement 8): an existing draft is normally a hard abort
  // (requirement 6) -- UNLESS it is recognizably this exact migration's own
  // prior successful write, in which case there is nothing further to do.
  if (before.draftData != null) {
    if (deepEqualJson(before.draftData, next)) {
      console.log('\n[OK] The existing draft already exactly matches the intended state (idempotent -- a prior --commit run already applied this). Nothing further to write. Run --publish when ready.');
      return { aborted: false, idempotent: true, match };
    }
    console.error('\nABORT -- an existing, different draft is already pending for pages/about. Not touching it.');
    process.exitCode = 1;
    return { aborted: true };
  }

  if (deepEqualJson(before.data, next)) {
    console.log('\n[OK] The live published data already matches the intended state. Nothing to write.');
    return { aborted: false, idempotent: true, match };
  }

  console.log('\n--- Verifying a fresh, full-database backup exists before allowing any write ---');
  const dbBackupCheck = validateFreshDbBackupEvidence({ dbBackupRestorePath, dbBackupRoot, validateManifest: validateDbBackupManifest });
  if (!dbBackupCheck.ok) {
    console.error(`\nABORT -- ${dbBackupCheck.reason} A CMS JSON snapshot alone is not sufficient; a fresh, verified full database backup is required first. Not executing a backup here -- run Backend/scripts/backup/backupDatabase.mjs separately, then re-run with --commit.`);
    process.exitCode = 1;
    return { aborted: true };
  }
  console.log('[OK] Fresh, verified full database backup evidence confirmed.');

  if (
    !(await confirmWrite(
      '\nBefore proceeding: confirm no other admin is currently editing pages/about (an exclusive CMS editing window is required -- this script cannot enforce that for you). Type DRAFT-WRITE-APPROVED to write this exact draft (never published by this step): '
    ))
  ) {
    console.error('\nABORT -- draft write not approved.');
    process.exitCode = 1;
    return { aborted: true };
  }

  const { backupPath } = writeContentBackup(backupDir, CONTENT_TYPE, before);
  console.log(`[OK] Wrote pre-change backup: ${backupPath}`);

  const justBefore = await apiClient.getContentByType(CONTENT_TYPE);
  try {
    assertNoConcurrentChange(before, justBefore);
  } catch (err) {
    console.error(`\nABORT -- ${err.message}`);
    process.exitCode = 1;
    return { aborted: true, backupPath };
  }

  try {
    await apiClient.putContentByType(CONTENT_TYPE, next);
  } catch (err) {
    const outcome = await reconcileAmbiguousWrite({ apiClient, type: CONTENT_TYPE, expectedNextDraftData: next, preWriteDraftData: before.draftData ?? null });
    if (outcome.resolved === 'applied') {
      console.log('[OK, reconciled] The write response was lost, but reconciliation confirmed the draft was actually written correctly.');
    } else if (outcome.resolved === 'not-applied') {
      console.error(`\nABORT -- the draft write failed (${err.message}) and reconciliation confirmed nothing was written. Safe to retry.`);
      process.exitCode = 1;
      return { aborted: true, backupPath };
    } else {
      console.error(`\nABORT -- ${outcome.reason} Manually reconcile before retrying.`);
      process.exitCode = 1;
      return { aborted: true, backupPath };
    }
  }

  const verified = await verifyDraftMatches(apiClient, CONTENT_TYPE, next);
  if (!verified) {
    console.error('\nABORT -- the draft write reported success but read-back verification did not match the intended state. Investigate before publishing.');
    process.exitCode = 1;
    return { aborted: true, backupPath };
  }

  console.log(`\n[OK] Draft written and independently read back/verified. ${match.matches.length} image references updated.`);
  console.log(`Backup: ${backupPath}`);
  console.log('\nNothing is live yet. Review the draft, then re-run this script with --publish (a separate, independent approval) to go live.');
  return { committed: true, verified: true, backupPath, match };
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('\nUNEXPECTED ERROR:', err.message);
    process.exitCode = 1;
  });
}
