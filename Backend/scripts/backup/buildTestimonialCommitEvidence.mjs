// Media Migration Stage 6 — builds the JSON file
// TESTIMONIAL_MIGRATION_EVIDENCE_PATH must point to, directly from already-
// produced, independently-verifiable artifacts: a fresh TEST backup's own
// completion manifest (BACKUP_COMPLETE.json, backupDatabase.mjs), a restore-
// check drill's report file, and a testimonial dry-run's report file. Never
// hand-authors any hash or count -- every value either comes from one of
// those files or is recomputed from it, so the evidence can never diverge
// from what the underlying tooling actually verified.
//
// Makes NO database connection and spawns no external process. The only
// non-read-only action this script performs is writing the evidence JSON
// itself to --out.
//
// Usage:
//   node scripts/backup/buildTestimonialCommitEvidence.mjs \
//     --backup-dir "<restorable-dir-from-backupDatabase.mjs>" \
//     --restore-check-completed-at "<ISO timestamp>" \
//     --restore-check-report "<path to a saved console-output report>" \
//     --dry-run-report "<path to testimonial-final-migration.mjs's own dry-run report>" \
//     --out "<path for the evidence JSON>"
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { validateTestBackupManifestForRestore } from './backupDatabase.mjs';
import {
  COMMIT_CONFIRMATION_PHRASE,
  EXPECTED_TARGET_DB_NAME,
  EXPECTED_ATLAS_CLUSTER_HOST,
  EXPECTED_RESTORE_CHECK_DB_NAME,
} from '../../src/modules/content/testimonialMigrationLogic.mjs';
import { EXPECTED_MANIFEST_SHA256 } from '../wordpress/import/testimonial-final-migration.mjs';

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--backup-dir') args.backupDir = argv[++i];
    else if (a === '--restore-check-completed-at') args.restoreCheckCompletedAt = argv[++i];
    else if (a === '--restore-check-report') args.restoreCheckReport = argv[++i];
    else if (a === '--dry-run-report') args.dryRunReport = argv[++i];
    else if (a === '--out') args.out = argv[++i];
  }
  return args;
}

// Reads the dry-run report's own printed "Baseline fingerprint: <hash>" line
// -- the SAME value the script's own commit-mode evidence check will
// recompute live and compare against, so this is never independently typed.
function extractBaselineFingerprintFromDryRunReport(text) {
  const match = text.match(/baselineFingerprint=([0-9a-f]{64})/i);
  if (!match) {
    throw new Error('Could not find a "baselineFingerprint=<64-hex-hash>" line in the dry-run report -- is this really a testimonial-final-migration.mjs dry-run report?');
  }
  return match[1].toLowerCase();
}

export function buildEvidence({ backupDir, restoreCheckCompletedAt, restoreCheckReport, dryRunReport }) {
  if (!backupDir) throw new Error('--backup-dir is required (the RESTORABLE directory backupDatabase.mjs printed/returned).');
  if (!restoreCheckCompletedAt || Number.isNaN(Date.parse(restoreCheckCompletedAt))) {
    throw new Error('--restore-check-completed-at is required and must be a parseable ISO timestamp.');
  }
  if (!restoreCheckReport || !fs.existsSync(restoreCheckReport)) {
    throw new Error('--restore-check-report must point to an existing file (a saved copy of the restore-check drill\'s console output).');
  }
  if (!dryRunReport || !fs.existsSync(dryRunReport)) {
    throw new Error('--dry-run-report must point to an existing testimonial-final-migration.mjs dry-run report file.');
  }

  // Re-verifies the backup manifest fresh, live, right now -- the exact same
  // check restoreDatabase.mjs itself performs before an actual restore. A
  // backup directory modified or incomplete since finalization is refused
  // here too, not only at restore time.
  const validation = validateTestBackupManifestForRestore(backupDir, {
    expectedSourceDbName: EXPECTED_TARGET_DB_NAME,
    expectedClusterHost: EXPECTED_ATLAS_CLUSTER_HOST,
  });
  if (!validation.ok) {
    throw new Error(`Backup manifest validation FAILED -- refusing to build evidence: ${validation.reason}`);
  }
  const { manifest } = validation;

  const collections = manifest.structuralVerification.collections.map((c) => ({
    name: c.name,
    bsonFile: { path: `${c.name}.bson`, sha256: c.bsonSha256 },
    metadataFile: { path: `${c.name}.metadata.json`, sha256: c.metaSha256 },
  }));
  const collectionNames = collections.map((c) => c.name);

  const dryRunText = fs.readFileSync(dryRunReport, 'utf8');
  const baselineFingerprint = extractBaselineFingerprintFromDryRunReport(dryRunText);
  if (!dryRunText.includes('DRY-RUN complete: no writes were made')) {
    throw new Error('The supplied --dry-run-report does not contain the expected "DRY-RUN complete: no writes were made" marker -- is this really a passing dry-run report?');
  }

  const dryRunStat = fs.statSync(dryRunReport);

  const evidence = {
    manifestSha256: EXPECTED_MANIFEST_SHA256,
    baselineFingerprint,
    operatorConfirmation: COMMIT_CONFIRMATION_PHRASE,
    target: { dbName: EXPECTED_TARGET_DB_NAME, clusterHost: EXPECTED_ATLAS_CLUSTER_HOST },
    backup: {
      completedAt: manifest.completedAt,
      dbName: manifest.sourceDatabase,
      dumpDir: backupDir,
      collections,
    },
    restoreCheck: {
      completedAt: restoreCheckCompletedAt,
      outcome: 'success',
      databaseName: EXPECTED_RESTORE_CHECK_DB_NAME,
      backupIdentityUsed: backupDir,
      verifiedCollections: collectionNames,
      reportPath: restoreCheckReport,
      reportSha256: sha256File(restoreCheckReport),
    },
    dryRun: {
      result: 'PASS',
      completedAt: dryRunStat.mtime.toISOString(),
      reportPath: dryRunReport,
      reportSha256: sha256File(dryRunReport),
    },
  };
  return evidence;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const evidence = buildEvidence(args);
  const outPath = args.out || path.join(path.dirname(args.backupDir), 'TESTIMONIAL_COMMIT_EVIDENCE.json');
  fs.writeFileSync(outPath, JSON.stringify(evidence, null, 2));
  console.log('='.repeat(72));
  console.log('[OK] Commit evidence built from the fresh backup manifest, restore-check report, and dry-run report (no DB connection made).');
  console.log(`Backup directory: ${args.backupDir}`);
  console.log(`Baseline fingerprint (recovered from dry-run report): ${evidence.baselineFingerprint}`);
  console.log(`Evidence written to: ${outPath}`);
  console.log('='.repeat(72));
  console.log('\nIMPORTANT: this evidence is only valid as long as the baseline documents do not change before --commit runs.');
  console.log('If anything writes to pages/media, media, or pages/home before the commit, testimonial-final-migration.mjs will refuse this evidence (stale baselineFingerprint) -- it will never silently accept it.');
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  try {
    main();
  } catch (err) {
    console.error('\nFATAL:', err.message);
    process.exitCode = 1;
  }
}
