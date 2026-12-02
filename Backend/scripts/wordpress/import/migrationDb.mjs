// Task 7H.2 — shared database-safety helper for WordPress migration import
// scripts (write-capable: BlogPost/Content/Redirect/etc. creators under
// --commit) and the deploy-time redirect-manifest generator.
//
// These scripts are fundamentally different from the read-only inventory
// scripts under scripts/wordpress/inventory/ (see ./disposableDbTarget.mjs):
// a real migration importer must legitimately be able to target a real,
// ambiently-configured database (via the shared connectDb()/env.mongodbUri
// path the real server also uses) once an operator explicitly authorizes it
// with --commit. Requiring a dedicated disposable-only env var, or rejecting
// non-loopback hosts, would break that legitimate use -- per this task's own
// "keep legitimate production application database connections unaffected"
// requirement. What these scripts need instead is a guaranteed check against
// the one standing-rules-protected database name, applied consistently,
// from a single source of truth, before any query or write.
//
// Originally, this check (assertSafeDatabaseTarget, added in Task 7C) lived
// only inside batch1-import.mjs and was duplicated a second time inside
// panchatantra-redirect-migration.mjs. batch2-import.mjs (Task 7H.1) then
// imported it from batch1-import.mjs directly, which worked but made one
// arbitrarily-chosen importer script the de facto owner of a function 28
// other scripts depend on. Moving it here gives every migration script a
// single, shared, independently-owned source of truth.
//
// Never inspects or logs anything beyond the database name, consistent with
// connectDb()'s own never-log-the-connection-string convention.
import mongoose from 'mongoose';
import { connectDb } from '../../../src/config/db.js';
import { env } from '../../../src/config/env.js';
// Task 7D.3: PROTECTED_DB_NAMES re-exported from the shared, central guard
// (src/config/protectedDbGuard.js) instead of this file independently
// declaring its own copy of the same literal Set -- a third, previously
// undiscovered duplicate of the exact same list already existed here
// (alongside scripts/backup/protectedDbGuard.mjs and
// scripts/wordpress/inventory/disposableDbTarget.mjs before Task 7D.3 fixed
// it too). Existing callers/tests that import PROTECTED_DB_NAMES from this
// module are unaffected -- it is still exported from here, just no longer
// an independent literal.
import { assertSafeMongoConnectionUri, PROTECTED_DB_NAMES } from '../../../src/config/protectedDbGuard.js';
// Media Migration Stage 3: a SEPARATE, stricter exact-target allowlist for
// the two scripts (batch1-import.mjs, gallery-migration.mjs) that must now
// target ONLY the one approved Atlas TEST database/cluster -- reusing
// (never duplicating or modifying) Bug 19's already-reviewed
// scripts/backup/protectedDbGuard.mjs constants/functions. See
// connectToMigrationDbWithExactTarget() below for the full rationale.
import { BACKUP_SOURCE_DB_NAME, APPROVED_RESTORE_CLUSTER_HOST, assertExpectedRestoreClusterHost } from '../../backup/protectedDbGuard.mjs';

export { PROTECTED_DB_NAMES };

// Aborts (throws) if the active mongoose connection's database name is on
// the protected list. Takes a mongoose connection object (not a URI string)
// so nothing resembling a credential is ever inspected, logged, or printed
// -- only the database name.
export function assertSafeDatabaseTarget(connection) {
  const dbName = connection?.name || connection?.db?.databaseName || null;
  if (dbName && PROTECTED_DB_NAMES.has(dbName)) {
    throw new Error(
      `Refusing to proceed: the active database ("${dbName}") is on this script's protected list and must never be read, written, reset, or reseeded by this importer.`
    );
  }
  return dbName;
}

// Task 7H.2A: parses a MongoDB connection string's database name using the
// standard URL parser, the same technique scripts/wordpress/inventory/
// disposableDbTarget.mjs already uses -- pure string parsing, no network
// activity of any kind. Returns null (never throws) for a blank/missing
// value or one that isn't a parseable URL with a database path segment --
// that is connectDb()'s/the driver's own error to raise, not this
// function's. Exported so it can be unit-tested directly against synthetic
// URIs, with no dependency on this process's own ambient MONGODB_URI.
//
// Task 7D.3: kept exactly as-is (still exported, still pinned by its own
// tests) for backward compatibility, but connectToMigrationDb() below no
// longer uses it for its own safety check -- see that function's comment.
export function extractConfiguredDatabaseName(uri) {
  if (typeof uri !== 'string' || !uri.trim()) return null;
  try {
    const parsed = new URL(uri);
    return parsed.pathname.replace(/^\//, '').split('?')[0] || null;
  } catch {
    return null;
  }
}

// Connects via the app's own connectDb() (unmodified -- this never changes
// connectDb() itself, only wraps it) and checks the target database name
// against the protected list. Callers should invoke this from inside their
// own try/finally (as every fixed script here does) so that disconnectDb()
// still runs if the post-connection guard below ever throws.
//
// Task 7H.2A fix: this validates env.mongodbUri -- the exact string
// connectDb() is about to use -- BEFORE calling connectDb() at all, so a
// configured target that is already known to be the protected database is
// rejected without ever opening a connection to it. The post-connection
// assertSafeDatabaseTarget() call is kept as defense in depth (e.g. for a
// configured URI whose path-segment parsing differs from the driver's own
// database-name resolution, or a database selected via dbName option rather
// than the URI path).
//
// Task 7D.3: the pre-check now delegates to the shared, central
// assertSafeMongoConnectionUri() (src/config/protectedDbGuard.js) instead of
// this file's own independent extractConfiguredDatabaseName() +
// PROTECTED_DB_NAMES.has() check. That independent check (confirmed
// directly, by calling it) had the identical unstripped-trailing-slash gap
// already found and fixed in disposableDbTarget.mjs:
// "mongodb://host/vyoma_migration_dryrun/" was NOT recognized as the
// protected name and would have passed this pre-check through to
// connectDb() -- not end-to-end exploitable on its own, since connectDb()'s
// own central guard (Task 7T.1A) would still have refused that exact URI one
// line below, but a real gap in this file's own, independently-maintained
// copy. Reusing the one shared, authoritative guard instead closes that
// drift here too.
//
// A null/unset env.mongodbUri (the local-development in-memory-fallback
// path in connectDb()) is never a protected target by construction, so the
// pre-check simply does nothing in that case -- preserving the one
// legitimate difference between this script's design and
// disposableDbTarget.mjs's (which requires an explicit target and rejects a
// missing one outright).
//
// Returns the connected database's name (or null if unknown), exactly like
// assertSafeDatabaseTarget() -- never the URI, never credentials.
export async function connectToMigrationDb() {
  const configuredUri = env.mongodbUri;
  if (typeof configuredUri === 'string' && configuredUri.trim()) {
    assertSafeMongoConnectionUri(configuredUri, { label: 'configured' });
  }

  await connectDb();
  return assertSafeDatabaseTarget(mongoose.connection);
}

// ---------------------------------------------------------------------------
// Media Migration Stage 3 — strict, exact-target guard
//
// connectToMigrationDb() above is, by design, a BLOCKLIST: it accepts any
// ambiently-configured database except the one standing-rules-protected
// name, because several other scripts (batch2-import.mjs,
// panchatantra-redirect-migration.mjs, and others) legitimately need that
// general-purpose behavior. batch1-import.mjs and gallery-migration.mjs now
// need something stricter: an ALLOWLIST of exactly one database
// ("vyoma_2_0_test" on cluster "vyoma-test-cluster.ctnt2ww.mongodb.net"),
// rejecting every other target outright -- production, the protected
// dry-run database, vyoma_2_0_test_restore_check, or anything else -- not
// merely "isn't the one protected name". This reuses (never duplicates or
// modifies) scripts/backup/protectedDbGuard.mjs's already-reviewed
// BACKUP_SOURCE_DB_NAME / APPROVED_RESTORE_CLUSTER_HOST /exact-hostname
// comparison, which already define exactly this target for Bug 19's own
// backup tooling.
//
// Hostname is checked ONLY from the configured URI's own text, BEFORE any
// connection is attempted -- never from the post-connection
// mongoose.connection.host. For a real mongodb+srv:// Atlas deployment,
// connection.host resolves to one individual replica-set member's own
// hostname (e.g. "ac-xxxxx-shard-00-01.ctnt2ww.mongodb.net"), not the SRV
// seed hostname an operator actually configured -- comparing that against
// APPROVED_RESTORE_CLUSTER_HOST would virtually always (and incorrectly)
// fail. The configured URI's own hostname text, by contrast, is exactly
// what the operator set, and is the correct and sufficient place to verify
// cluster identity. Database NAME, unlike hostname, IS reliably reported
// post-connection (mongoose.connection.name resolves the real, selected
// database), so that is re-verified against the live connection as defense
// in depth, in case a URI's path segment ever disagreed with the driver's
// own resolution (e.g. a dbName connection option overriding the path).
export const EXACT_TARGET_CONFIRM_ENV_VAR = 'MIGRATION_EXACT_TARGET_CONFIRM';

// Step 1 (pre-connection, no network activity of any kind): validates the
// configured URI's text alone. Throws on: missing/blank, unparseable or
// wrong-hostname (via assertExpectedRestoreClusterHost, reused as-is), or a
// database name that is not exactly BACKUP_SOURCE_DB_NAME -- which rejects
// every other target (production, the protected dry-run database,
// vyoma_2_0_test_restore_check, a typo, anything) by construction, since
// none of those names equal "vyoma_2_0_test".
export function assertExactMigrationTargetUri(uri, { label = 'configured' } = {}) {
  if (typeof uri !== 'string' || !uri.trim()) {
    throw new Error(
      `Refusing to proceed: no ${label} MongoDB URI is set. This script may only target database ` +
        `"${BACKUP_SOURCE_DB_NAME}" on cluster "${APPROVED_RESTORE_CLUSTER_HOST}" -- that exact target must be ` +
        'explicitly configured before any connection is attempted.'
    );
  }
  const uriText = uri.trim();
  assertExpectedRestoreClusterHost(uriText, { label });
  const dbName = extractConfiguredDatabaseName(uriText);
  if (dbName !== BACKUP_SOURCE_DB_NAME) {
    throw new Error(
      `Refusing to proceed: the ${label} URI resolves to database "${dbName || '(none -- URI has no database-name segment)'}", ` +
        `not the one approved target "${BACKUP_SOURCE_DB_NAME}". Aborting before any connection.`
    );
  }
  return dbName;
}

// Step 2 (post-connection): re-verifies the database the MongoDB client
// actually resolved to (connection.name), never its host. Also re-runs the
// existing protected-name blocklist (assertSafeDatabaseTarget) first, as
// defense in depth -- redundant given the allowlist below, but keeps this
// function consistent with every other guard in this file.
export function assertExactMigrationTargetConnection(connection) {
  assertSafeDatabaseTarget(connection);
  const actualName = connection?.name || connection?.db?.databaseName || null;
  if (actualName !== BACKUP_SOURCE_DB_NAME) {
    throw new Error(
      `Refusing to proceed: the MongoDB client actually connected to database "${actualName}", not the expected ` +
        `"${BACKUP_SOURCE_DB_NAME}". Aborting before any read or write.`
    );
  }
  return actualName;
}

// commit=true additionally requires an explicit, independently-typed
// operator confirmation -- the same convention already established by
// scripts/wordpress/import/migrationTargetGuard.mjs's MIGRATION_TARGET_CONFIRM
// -- before any connection is attempted. A dry-run never writes, so it does
// not require this; --commit always means "about to write for real".
function assertExplicitCommitConfirmation(commit, envObject) {
  if (!commit) return;
  const confirm = envObject[EXACT_TARGET_CONFIRM_ENV_VAR];
  if (confirm !== BACKUP_SOURCE_DB_NAME) {
    throw new Error(
      `Refusing to --commit: set ${EXACT_TARGET_CONFIRM_ENV_VAR}="${BACKUP_SOURCE_DB_NAME}" to explicitly confirm you ` +
        `intend to write to exactly this database, before any connection is attempted. (Expected ` +
        `"${BACKUP_SOURCE_DB_NAME}", got ${confirm === undefined ? 'unset' : JSON.stringify(confirm)}.)`
    );
  }
}

// Connects via the app's own connectDb() (unmodified), after the strict
// pre-connection checks above, and re-verifies post-connection. `commit`
// must be passed explicitly by the caller (its own --commit flag) so a
// dry-run is never asked for the confirmation env var.
export async function connectToMigrationDbWithExactTarget({ commit = false, envObject = process.env } = {}) {
  const configuredUri = env.mongodbUri;
  assertExactMigrationTargetUri(configuredUri, { label: 'configured' });
  assertExplicitCommitConfirmation(commit, envObject);
  assertSafeMongoConnectionUri(configuredUri, { label: 'configured' }); // existing blocklist, defense in depth

  await connectDb();
  return assertExactMigrationTargetConnection(mongoose.connection);
}
