// MANDATORY PROJECT SAFETY REQUIREMENT -- Phase 2, strengthened per
// explicit operator correction: "Collection counts and index names alone
// are insufficient." This is the DB-level companion to
// dataIntegrityBaseline.mjs (which captures everything observable through
// the live PUBLIC API). This script fills the gap a public API cannot see
// at all: collections with no public route (users, roles, auditlogs,
// formsubmissions, photoprocessingjobs, bloginlineimages, paymentevents,
// contentrevisions/blogpostrevisions, redirects, sitesettings), and
// collection-level metadata (complete index definitions, collection
// options) for every collection.
//
// Per the operator's explicit instruction, this now captures/derives, per
// collection:
//   - exact document identities and collection membership (canonical,
//     type-tagged _id keys -- reusing canonicalIdKey() unchanged from
//     liveRestoreCheckComparison.mjs, never reimplemented);
//   - a deterministic, BSON-aware, key-order-independent content hash per
//     document (contentSha256) -- computed over the FULL raw document,
//     including any field this script's own report redacts, because a
//     one-way SHA256 cannot be reversed back into the original value, so
//     hashing the full document is safe and is what lets this tool detect
//     a same-count password/secret rotation or PII edit that a redacted
//     view alone could never reveal;
//   - binary field hashes (binaryFields[].sha256) for any BSON Binary
//     value found anywhere in a document (in particular
//     bloginlineimages.data -- the actual migrated blog inline image
//     bytes);
//   - collection options and COMPLETE index definitions (not just name +
//     key) -- lifted directly from mongodump's own <collection>.metadata.json
//     (parsed via parseBackupMetadata(), reused unchanged), which already
//     natively contains the server's full index/options definitions, no
//     live query required;
//   - exact record counts (the real number of documents actually parsed
//     out of the .bson file, not estimatedDocumentCount()'s potentially
//     approximate figure);
//   - best-effort stable business-key labels (slug/name/title/formKey/
//     eventId/...) for human readability, and a lightweight,
//     field-name-heuristic "references" list for ObjectId-shaped fields
//     (documented limitation: this is NOT a full referential-integrity
//     graph, only a best-effort surface of likely foreign-key fields);
//   - a redacted, human-readable view of each document, built from an
//     explicit per-collection allow/deny field policy -- raw passwords,
//     password/MFA/reset-token hashes, donor PII, payment-gateway
//     transaction IDs, raw form submission values, and raw image binary
//     bytes are NEVER written into the human-readable report, regardless
//     of mode.
//
// Per the operator's explicit preference ("prefer deriving the
// comprehensive baseline from the fresh verified backup wherever
// practical, to avoid unnecessary additional live database connections"),
// the PRIMARY and default mode parses a backup directory's own
// <collection>.bson / <collection>.metadata.json files -- the exact same
// mongodump output backupDatabase.mjs already produces and fail-closed-
// verifies -- with ZERO live database connection. A secondary --live mode
// (requiring MONGODB_URI, same exact-target guard as before) remains for
// the rare case no backup exists yet to derive from.
//
// This script never writes, updates, deletes, drops, or creates anything
// in any database, and never prints a connection string, username, or
// password.
//
// Usage:
//   From a verified backup (preferred, no live connection):
//     node scripts/verify/dataIntegrityBaselineDbLevel.mjs --from-backup <restorePath> [--out-dir <dir>] [--approved-changes <file>]
//   Live fallback (only when no backup exists yet):
//     $env:MONGODB_URI = "<real read-only connection string, targeting vyoma_2_0_test>"
//     node scripts/verify/dataIntegrityBaselineDbLevel.mjs --live [--out-dir <dir>]
//     Remove-Item Env:\MONGODB_URI
//   Compare two previously captured baselines:
//     node scripts/verify/dataIntegrityBaselineDbLevel.mjs --compare <before.json> <after.json> [--approved-changes <file>]
//
// `restorePath` is the INNER mongodump directory (the one containing the
// *.bson files directly), exactly what backupDatabase.mjs's own
// --commit run prints as "restorePath" and what restoreDatabase.mjs's
// --from already expects -- the same convention, not a new one.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { EJSON } from 'bson';
import {
  parseBsonFileDocuments,
  parseBackupMetadata,
  canonicalIdKey,
  compareCollectionOptions,
  compareIndexDefinitions,
  BSON_PRESERVING_OPTIONS,
} from './liveRestoreCheckComparison.mjs';
import { validateTestBackupManifestForRestore } from '../backup/backupDatabase.mjs';

const EXPECTED_DB_NAME = 'vyoma_2_0_test';
const PROTECTED_DB_NAME = 'vyoma_migration_dryrun';
const DEFAULT_OUT_DIR = 'E:\\vyoma-migration-backups';

// ============================================================================
// 1. Per-collection field redaction policy. Every collection not listed
//    here defaults to FULL (its complete document is shown in the
//    human-readable redactedView) -- deliberately a denylist-by-exception
//    design, not an allowlist-everything-by-default one, so a genuinely
//    sensitive collection added to this project in the future is only
//    safe once someone deliberately adds it below; until then this script
//    still never crashes or silently omits that collection, it simply
//    shows it in full, which is the same behavior the previous version of
//    this script had for every collection.
// ============================================================================
export const COLLECTION_FIELD_POLICY = {
  // Full user documents contain passwordHash, mfaSecret, mfaPendingSecret,
  // mfaRecoveryCodesHashed, and passwordResetTokenHash -- see
  // src/modules/auth/user.model.js. Allowlist mode: only operationally
  // useful, non-secret fields are ever shown.
  users: {
    mode: 'allowlist',
    fields: ['_id', 'roleKey', 'status', 'mfaEnabled', 'failedLoginAttempts', 'lockedUntil', 'lastLoginAt', 'refreshTokenVersion', 'createdAt', 'updatedAt'],
  },
  // `values` is arbitrary end-user-submitted form content (Mixed) and may
  // contain names, emails, phone numbers, or free text -- see
  // src/modules/forms/*.model.js. `consent`/`sourceUrl`/`notes` can also
  // embed submitter-identifying detail, so all three are withheld too.
  formsubmissions: {
    mode: 'allowlist',
    fields: ['_id', 'formKey', 'status', 'submittedAt', 'handledBy', 'notificationSent', 'createdAt', 'updatedAt'],
  },
  // `donor` (name + email) is PII; the two Razorpay IDs are live
  // third-party payment-gateway transaction identifiers; receipt
  // failureReason can embed gateway-returned detail. Everything else
  // (scheme reference, amount, currency, status, receipt status/receiptNo/
  // timestamps) is operational, non-sensitive content -- see
  // src/modules/donations/donation.model.js.
  donations: { mode: 'denylist', fields: ['donor', 'razorpayOrderId', 'razorpayPaymentId', 'receipt.failureReason'] },
  // IP address and user-agent are the only mildly PII-adjacent fields a
  // generic audit-log entry is expected to carry; the action/entity/actor
  // reference itself is exactly the kind of content this baseline needs
  // to show to be useful for change review.
  auditlogs: { mode: 'denylist', fields: ['ip', 'ipAddress', 'userAgent'] },
  // The raw migrated image bytes themselves -- useless (and large) in a
  // human-readable JSON report; binaryFields[].sha256 already provides
  // integrity coverage for this exact field.
  bloginlineimages: { mode: 'denylist', fields: ['data'] },
};
const DEFAULT_POLICY = { mode: 'full' };

function getDotPath(obj, dotPath) {
  return dotPath.split('.').reduce((acc, k) => (acc && typeof acc === 'object' ? acc[k] : undefined), obj);
}
function deleteDotPath(obj, dotPath) {
  const parts = dotPath.split('.');
  let acc = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!acc || typeof acc !== 'object') return;
    acc = acc[parts[i]];
  }
  if (acc && typeof acc === 'object') delete acc[parts[parts.length - 1]];
}

// Applies a collection's field policy to a PLAIN, JSON-safe (EJSON-relaxed)
// clone of a document -- never mutates the original BSON-typed document,
// since that same original is what contentSha256/binaryFields are
// computed from, unredacted, immediately after this call.
export function applyFieldPolicy(plainDoc, collectionName) {
  const policy = COLLECTION_FIELD_POLICY[collectionName] || DEFAULT_POLICY;
  if (policy.mode === 'full') return plainDoc;
  if (policy.mode === 'allowlist') {
    const out = {};
    for (const f of policy.fields) {
      if (f in plainDoc) out[f] = plainDoc[f];
    }
    return out;
  }
  if (policy.mode === 'denylist') {
    const out = JSON.parse(JSON.stringify(plainDoc));
    for (const f of policy.fields) {
      if (getDotPath(out, f) !== undefined) deleteDotPath(out, f);
    }
    return out;
  }
  throw new Error(`Unknown field policy mode "${policy.mode}" for collection "${collectionName}".`);
}

// ============================================================================
// 2. Deterministic, key-order-independent canonical stringification, built
//    on top of EJSON's own canonical (relaxed:false) type-tagging so an
//    ObjectId/Date/Binary/Int32/etc. is distinguished from a same-looking
//    plain value -- the SAME canonical representation
//    liveRestoreCheckComparison.mjs's own parseBackupMetadata() already
//    relies on, just applied to documents instead of metadata here. Object
//    keys are sorted (field *insertion order* is not a meaningful part of a
//    document's identity across independent reads/runs); array ELEMENT
//    order is preserved, since that usually is meaningful.
// ============================================================================
export function stableStringify(value) {
  if (value === null || typeof value === 'undefined') return 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function contentSha256Of(doc) {
  const canonical = EJSON.serialize(doc, { relaxed: false });
  return crypto.createHash('sha256').update(stableStringify(canonical)).digest('hex');
}

// ============================================================================
// 3. Binary field discovery -- recursively walks the RAW (BSON-typed,
//    unredacted) document for any BSON Binary value, at any depth/array
//    position, and hashes its buffer directly. This is how
//    bloginlineimages.data's actual image bytes get integrity-covered even
//    though the redacted human view never shows them.
// ============================================================================
export function collectBinaryFields(value, pathPrefix, out) {
  if (value === null || typeof value !== 'object') return;
  if (value._bsontype === 'Binary') {
    out.push({ path: pathPrefix, sha256: crypto.createHash('sha256').update(value.buffer).digest('hex'), byteLength: value.buffer.length });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => collectBinaryFields(v, `${pathPrefix}[${i}]`, out));
    return;
  }
  for (const [k, v] of Object.entries(value)) collectBinaryFields(v, pathPrefix ? `${pathPrefix}.${k}` : k, out);
}

// ============================================================================
// 4. Best-effort, field-name-heuristic reference/business-key surfacing.
//    Documented limitation (see file header): this is NOT a full
//    referential-integrity graph -- it only surfaces top-level fields whose
//    name looks like a foreign key and whose value is actually an
//    ObjectId, and a short list of common human-readable identifier field
//    names. Both are informational only; identityKey (canonicalIdKey of
//    _id) remains the only field this script treats as authoritative for
//    comparison.
// ============================================================================
const BUSINESS_KEY_FIELDS = ['slug', 'schemeSlug', 'formKey', 'name', 'title', 'eventId', 'provider'];
const REFERENCE_FIELD_PATTERN = /(Id|Ids)$/;

// Deliberately reads from the ALREADY-REDACTED view, never the raw
// document -- a field policy that withholds "name" (e.g. users) must be
// respected here too, or a human-readable PII value (a real person's
// name) would leak into the report through this label even though
// redactedView itself correctly hid it. Found and fixed during this
// script's own offline rehearsal against a real backup: the first version
// read the raw document directly and surfaced a real admin's name as the
// users collection's businessKey.
export function extractBusinessKey(redactedView) {
  for (const f of BUSINESS_KEY_FIELDS) {
    if (typeof redactedView[f] === 'string' && redactedView[f]) return `${f}:${redactedView[f]}`;
  }
  return null;
}

export function extractReferences(doc) {
  const refs = [];
  for (const [k, v] of Object.entries(doc)) {
    if (k === '_id' || !REFERENCE_FIELD_PATTERN.test(k)) continue;
    if (v && typeof v === 'object' && v._bsontype === 'ObjectId') {
      refs.push({ field: k, refObjectIdHex: v.toHexString() });
    }
  }
  return refs;
}

// ============================================================================
// 5. Per-collection baseline builder -- shared by both the --from-backup
//    path (docs parsed from .bson) and the --live path (docs fetched via
//    cursor), so the two modes can never silently diverge in what they
//    capture.
// ============================================================================
export function buildCollectionBaseline(name, docs, meta) {
  const documents = [];
  const seenIdentity = new Map();
  const duplicateIdentities = [];
  const unsupportedIdentities = [];

  for (const doc of docs) {
    const { key: identityKey, supported } = canonicalIdKey(doc && doc._id);
    if (!supported) {
      unsupportedIdentities.push(String(doc && doc._id));
    } else if (seenIdentity.has(identityKey)) {
      duplicateIdentities.push(identityKey);
    } else {
      seenIdentity.set(identityKey, true);
    }

    const binaryFields = [];
    collectBinaryFields(doc, '', binaryFields);

    const plain = EJSON.serialize(doc, { relaxed: true });
    const redactedView = applyFieldPolicy(plain, name);

    documents.push({
      identityKey: supported ? identityKey : null,
      businessKey: extractBusinessKey(redactedView),
      contentSha256: contentSha256Of(doc),
      binaryFields,
      references: extractReferences(doc),
      redactedView,
    });
  }

  return {
    name,
    documentCount: docs.length,
    options: meta.options || {},
    indexes: meta.indexes || [],
    fieldPolicy: COLLECTION_FIELD_POLICY[name] ? COLLECTION_FIELD_POLICY[name].mode : 'full',
    duplicateIdentities,
    unsupportedIdentities,
    documents,
  };
}

// ============================================================================
// 6. --from-backup mode: zero live connections. Reuses
//    validateTestBackupManifestForRestore() unchanged to confirm the
//    directory really is a completed-and-integrity-verified TEST backup of
//    vyoma_2_0_test (never a preservation backup of the restore-check
//    database, never an incomplete/failed run) before trusting anything in
//    it.
// ============================================================================
export function listRestorableCollectionNames(restorePath) {
  return fs
    .readdirSync(restorePath)
    .filter((f) => f.endsWith('.bson'))
    .map((f) => f.replace(/\.bson$/, ''));
}

export function captureFromBackup(restorePath) {
  const manifestCheck = validateTestBackupManifestForRestore(restorePath);
  if (!manifestCheck.ok) {
    throw new Error(`Refusing to derive a baseline from this backup -- manifest validation failed: ${manifestCheck.reason}`);
  }
  const names = listRestorableCollectionNames(restorePath).sort((a, b) => a.localeCompare(b));
  const collections = {};
  for (const name of names) {
    const docs = parseBsonFileDocuments(path.join(restorePath, `${name}.bson`));
    const meta = parseBackupMetadata(path.join(restorePath, `${name}.metadata.json`));
    collections[name] = buildCollectionBaseline(name, docs, meta);
    console.log(`  ${name.padEnd(28)} documents: ${String(docs.length).padEnd(8)} indexes: ${(meta.indexes || []).length}`);
  }
  return { sourceMode: 'from-backup', sourcePath: restorePath, collections };
}

// ============================================================================
// 7. --live mode (secondary / fallback only) -- same exact-target guard as
//    the original version of this script. Reuses BSON_PRESERVING_OPTIONS
//    so live-fetched documents are directly comparable (same wrapper
//    types) with a --from-backup capture of the same data.
// ============================================================================
export async function captureLive(uri) {
  const { MongoClient } = await import('mongodb');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db(EXPECTED_DB_NAME);
    if (db.databaseName === PROTECTED_DB_NAME) {
      throw new Error('Refusing to proceed: resolved to the protected database name.');
    }
    if (db.databaseName !== EXPECTED_DB_NAME) {
      throw new Error(`Refusing to proceed: expected database "${EXPECTED_DB_NAME}", got "${db.databaseName}".`);
    }
    console.log(`Connected. Database name (confirmed): ${db.databaseName}`);

    const collectionInfos = await db.listCollections({}, { nameOnly: false }).toArray();
    const collections = {};
    for (const { name, options } of collectionInfos.sort((a, b) => a.name.localeCompare(b.name))) {
      const coll = db.collection(name, BSON_PRESERVING_OPTIONS);
      const [docs, indexes] = await Promise.all([coll.find({}, BSON_PRESERVING_OPTIONS).toArray(), coll.listIndexes().toArray()]);
      collections[name] = buildCollectionBaseline(name, docs, { options, indexes });
      console.log(`  ${name.padEnd(28)} documents: ${String(docs.length).padEnd(8)} indexes: ${indexes.length}`);
    }
    return { sourceMode: 'live', sourceDatabase: db.databaseName, collections };
  } finally {
    await client.close();
  }
}

// ============================================================================
// 8. Comparison mode -- distinguishes approved from unapproved changes.
//    Nothing is auto-accepted as legitimate: every addition, removal, and
//    content modification is reported as "unapproved" UNLESS its canonical
//    identityKey appears in the matching list of an explicitly supplied
//    --approved-changes allowlist file.
// ============================================================================
const EMPTY_APPROVALS = { approvedAdditions: new Set(), approvedModifications: new Set(), approvedRemovals: new Set() };

export function loadApprovedChanges(filePath) {
  if (!filePath) return EMPTY_APPROVALS;
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return {
    approvedAdditions: new Set(parsed.approvedAdditions || []),
    approvedModifications: new Set(parsed.approvedModifications || []),
    approvedRemovals: new Set(parsed.approvedRemovals || []),
  };
}

export function compareCollectionDocuments(beforeDocs, afterDocs, approvals) {
  const beforeMap = new Map(beforeDocs.filter((d) => d.identityKey).map((d) => [d.identityKey, d]));
  const afterMap = new Map(afterDocs.filter((d) => d.identityKey).map((d) => [d.identityKey, d]));
  const findings = [];

  for (const [key, beforeDoc] of beforeMap) {
    if (!afterMap.has(key)) {
      findings.push({
        type: 'MISSING_DOCUMENT',
        identityKey: key,
        businessKey: beforeDoc.businessKey,
        status: approvals.approvedRemovals.has(key) ? 'approved' : 'unapproved - requires review',
      });
      continue;
    }
    const afterDoc = afterMap.get(key);
    if (afterDoc.contentSha256 !== beforeDoc.contentSha256) {
      findings.push({
        type: 'CONTENT_HASH_CHANGED',
        identityKey: key,
        businessKey: afterDoc.businessKey || beforeDoc.businessKey,
        status: approvals.approvedModifications.has(key) ? 'approved' : 'unapproved - requires review',
      });
    }
  }
  for (const [key, afterDoc] of afterMap) {
    if (!beforeMap.has(key)) {
      findings.push({
        type: 'NEW_DOCUMENT',
        identityKey: key,
        businessKey: afterDoc.businessKey,
        status: approvals.approvedAdditions.has(key) ? 'approved' : 'unapproved - requires review',
      });
    }
  }
  return findings;
}

export function compareBaselines(before, after, approvals = EMPTY_APPROVALS) {
  const beforeNames = Object.keys(before.collections);
  const afterNames = Object.keys(after.collections);
  const allNames = [...new Set([...beforeNames, ...afterNames])].sort((a, b) => a.localeCompare(b));

  const perCollection = {};
  for (const name of allNames) {
    const beforeColl = before.collections[name];
    const afterColl = after.collections[name];
    if (!beforeColl || !afterColl) {
      perCollection[name] = { collectionPresence: !beforeColl ? 'NEW_COLLECTION' : 'REMOVED_COLLECTION', findings: [] };
      continue;
    }

    const optionsResult = compareCollectionOptions(beforeColl.options, afterColl.options);
    const indexDiff = compareIndexDefinitions(beforeColl.indexes, afterColl.indexes);
    const documentFindings = compareCollectionDocuments(beforeColl.documents, afterColl.documents, approvals);

    const duplicateFindings = [];
    if (beforeColl.duplicateIdentities.length) duplicateFindings.push(`before: ${beforeColl.duplicateIdentities.length} duplicate identity key(s)`);
    if (afterColl.duplicateIdentities.length) duplicateFindings.push(`after: ${afterColl.duplicateIdentities.length} duplicate identity key(s)`);
    if (beforeColl.unsupportedIdentities.length) duplicateFindings.push(`before: ${beforeColl.unsupportedIdentities.length} unsupported _id type(s)`);
    if (afterColl.unsupportedIdentities.length) duplicateFindings.push(`after: ${afterColl.unsupportedIdentities.length} unsupported _id type(s)`);

    perCollection[name] = {
      documentCountBefore: beforeColl.documentCount,
      documentCountAfter: afterColl.documentCount,
      optionsMatch: optionsResult.unsupported ? 'UNSUPPORTED' : optionsResult.equal,
      indexesMatch: indexDiff.matches,
      indexDiscrepancies: indexDiff.matches
        ? []
        : { missing: indexDiff.missing, additional: indexDiff.additional, modified: indexDiff.modified, versionDifferences: indexDiff.versionDifferences },
      integrityWarnings: duplicateFindings,
      findings: documentFindings,
    };
  }

  const allFindings = Object.values(perCollection).flatMap((c) => c.findings || []);
  const unapprovedCount = allFindings.filter((f) => f.status === 'unapproved - requires review').length;

  return {
    comparedAt: new Date().toISOString(),
    beforeSource: before.sourceMode === 'from-backup' ? before.sourcePath : before.sourceDatabase,
    afterSource: after.sourceMode === 'from-backup' ? after.sourcePath : after.sourceDatabase,
    collections: perCollection,
    summary: {
      totalFindings: allFindings.length,
      unapprovedFindings: unapprovedCount,
      verdict: unapprovedCount > 0 ? 'UNAPPROVED CHANGES DETECTED -- REQUIRES HUMAN REVIEW' : 'ALL CHANGES ACCOUNTED FOR (or none found)',
    },
  };
}

// ============================================================================
// 9. Manifest write with durable read-back verification (same pattern this
//    file's previous version already used).
// ============================================================================
function writeManifest(outDir, filenamePrefix, manifest) {
  fs.mkdirSync(outDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(outDir, `${filenamePrefix}-${timestamp}.json`);
  const text = JSON.stringify(manifest, null, 2);
  fs.writeFileSync(outPath, text);
  const writtenText = fs.readFileSync(outPath, 'utf8');
  if (writtenText !== text) throw new Error('FATAL: manifest read-back did not match what was written.');
  const independentSha = crypto.createHash('sha256').update(fs.readFileSync(outPath)).digest('hex');
  return { outPath, independentSha };
}

// ============================================================================
// 10. CLI
// ============================================================================
function parseArgs(argv) {
  const args = { live: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--from-backup') args.fromBackup = argv[++i];
    else if (a === '--live') args.live = true;
    else if (a === '--out-dir') args.outDir = argv[++i];
    else if (a === '--approved-changes') args.approvedChanges = argv[++i];
    else if (a === '--compare') {
      args.compareBefore = argv[++i];
      args.compareAfter = argv[++i];
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outDir = args.outDir || DEFAULT_OUT_DIR;

  if (args.compareBefore) {
    const before = JSON.parse(fs.readFileSync(args.compareBefore, 'utf8'));
    const after = JSON.parse(fs.readFileSync(args.compareAfter, 'utf8'));
    const approvals = loadApprovedChanges(args.approvedChanges);
    const result = compareBaselines(before, after, approvals);
    const { outPath, independentSha } = writeManifest(outDir, 'data-integrity-baseline-db-level-compare', result);
    console.log(`\n[OK] Wrote comparison report: ${outPath}`);
    console.log(`[OK] Report SHA256: ${independentSha}`);
    console.log(`\n${result.summary.verdict}`);
    console.log(`Total findings: ${result.summary.totalFindings}, unapproved: ${result.summary.unapprovedFindings}`);
    console.log('\n--- DB-LEVEL BASELINE COMPARISON COMPLETE ---');
    process.exitCode = result.summary.unapprovedFindings > 0 ? 2 : 0;
    return;
  }

  if (!args.fromBackup && !args.live) {
    throw new Error('Specify exactly one of --from-backup <restorePath> (preferred) or --live, or --compare <before.json> <after.json>.');
  }

  console.log('='.repeat(72));
  console.log(`DB-level data integrity baseline capture -- mode: ${args.fromBackup ? '--from-backup (no live connection)' : '--live'}`);
  console.log('='.repeat(72));

  let result;
  if (args.fromBackup) {
    result = captureFromBackup(args.fromBackup);
  } else {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('Set MONGODB_URI in this terminal session first (never pasted into code or committed anywhere).');
    result = await captureLive(uri);
  }

  const manifest = { capturedAt: new Date().toISOString(), ...result };
  const { outPath, independentSha } = writeManifest(outDir, 'data-integrity-baseline-db-level', manifest);
  const collectionCount = Object.keys(result.collections).length;
  const totalDocuments = Object.values(result.collections).reduce((sum, c) => sum + c.documentCount, 0);

  console.log(`\n[OK] Wrote DB-level baseline: ${outPath}`);
  console.log(`[OK] Collections captured: ${collectionCount}`);
  console.log(`[OK] Total documents captured: ${totalDocuments}`);
  console.log('[OK] Read-back verified byte-identical: YES');
  console.log(`[OK] Manifest SHA256 (independently recomputed from disk): ${independentSha}`);
  console.log('\n--- DB-LEVEL BASELINE CAPTURE COMPLETE ---');
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('FAILED:', err.message);
    process.exitCode = 1;
  });
}
