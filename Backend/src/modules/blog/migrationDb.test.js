// Task 7H.2 — regression coverage for
// scripts/wordpress/import/migrationDb.mjs, the shared database-safety
// helper now used by every write-capable WordPress migration script
// (batch1-import.mjs, batch2-import.mjs, panchatantra-redirect-migration.mjs,
// and the 28 scripts fixed in this task -- see
// wordpressMigrationScriptsDbSafety.test.js for per-script wiring checks).
//
// This module wraps the app's own connectDb() (never modifies it) and adds
// exactly one check: the resulting connection's database name must not be
// on the protected list. It deliberately does NOT require a disposable-only
// target or reject non-loopback hosts -- unlike the read-only inventory
// scripts' guard (disposableDbTarget.mjs), a real migration importer must
// legitimately be able to target a real, ambiently-configured database
// under explicit operator action.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from '../../../src/config/env.js';
import { disconnectDb } from '../../../src/config/db.js';
import {
  PROTECTED_DB_NAMES,
  assertSafeDatabaseTarget,
  extractConfiguredDatabaseName,
  connectToMigrationDb,
  EXACT_TARGET_CONFIRM_ENV_VAR,
  assertExactMigrationTargetUri,
  assertExactMigrationTargetConnection,
  connectToMigrationDbWithExactTarget,
} from '../../../scripts/wordpress/import/migrationDb.mjs';
import { BACKUP_SOURCE_DB_NAME, APPROVED_RESTORE_CLUSTER_HOST } from '../../../scripts/backup/protectedDbGuard.mjs';

const MIGRATION_DB_SOURCE = fs.readFileSync(
  new URL('../../../scripts/wordpress/import/migrationDb.mjs', import.meta.url),
  'utf8'
);

// Task 7H.2 Phase 1: the same env-override convention already established in
// src/config/db.test.js / db.connectionOptions.test.js / db.eventLogging.test.js
// -- `env` is a live, mutable object whose fields env.js computes once from
// process.env at import time, so setting process.env.MONGODB_URI from inside
// a test has no effect (env.js has already been imported). Overriding the
// object's own fields directly, and restoring them in `finally`, is this
// codebase's existing, already-reviewed way to force a specific, explicit
// target deterministically -- with zero dependency on, and zero risk of
// falling back to, this process's real ambient MONGODB_URI.
async function withEnv(overrides, fn) {
  const nodeEnvBackup = env.nodeEnv;
  const mongodbUriBackup = env.mongodbUri;
  env.nodeEnv = overrides.nodeEnv;
  env.mongodbUri = overrides.mongodbUri;
  try {
    await fn();
  } finally {
    env.nodeEnv = nodeEnvBackup;
    env.mongodbUri = mongodbUriBackup;
  }
}

let mem;

before(async () => {
  mem = await MongoMemoryServer.create();
});

after(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  await mem.stop();
});

test('PROTECTED_DB_NAMES contains exactly the one standing-rules-protected name', () => {
  assert.deepEqual([...PROTECTED_DB_NAMES], ['vyoma_migration_dryrun']);
});

test('assertSafeDatabaseTarget rejects a connection to the protected database name', async () => {
  await mongoose.connect(mem.getUri('vyoma_migration_dryrun'));
  try {
    assert.throws(() => assertSafeDatabaseTarget(mongoose.connection), /vyoma_migration_dryrun/);
  } finally {
    await mongoose.disconnect();
  }
});

test('assertSafeDatabaseTarget allows a connection to a non-protected database name', async () => {
  await mongoose.connect(mem.getUri('migration_db_helper_test'));
  try {
    assert.equal(assertSafeDatabaseTarget(mongoose.connection), 'migration_db_helper_test');
  } finally {
    await mongoose.disconnect();
  }
});

test('assertSafeDatabaseTarget does not itself open or close any connection', () => {
  // Passing a plain object (no real mongoose connection) proves this
  // function only ever inspects whatever connection it's handed -- it never
  // reaches for mongoose's global connection or opens one of its own.
  assert.doesNotThrow(() => assertSafeDatabaseTarget({ name: 'some_other_db' }));
  assert.throws(() => assertSafeDatabaseTarget({ name: 'vyoma_migration_dryrun' }), /protected list/);
});

// Task 7H.2A: extractConfiguredDatabaseName() is pure string parsing -- no
// network activity, no real or disposable database of any kind, and no
// dependency on this process's own ambient MONGODB_URI. These synthetic
// URIs are fabricated strings for this test only; none of them is this
// environment's real configured value, so nothing here can expose it.
test('extractConfiguredDatabaseName parses a MongoDB URI string without connecting to anything', () => {
  assert.equal(extractConfiguredDatabaseName('mongodb://127.0.0.1:27017/vyoma_migration_dryrun'), 'vyoma_migration_dryrun');
  assert.equal(extractConfiguredDatabaseName('mongodb://127.0.0.1:27017/some_other_db'), 'some_other_db');
  assert.equal(extractConfiguredDatabaseName('mongodb+srv://cluster.example.net/some_other_db?retryWrites=true'), 'some_other_db');
  assert.equal(extractConfiguredDatabaseName(null), null);
  assert.equal(extractConfiguredDatabaseName(undefined), null);
  assert.equal(extractConfiguredDatabaseName(''), null);
  assert.equal(extractConfiguredDatabaseName('not a uri'), null);
});

// Task 7H.2A: static source-order check proving connectToMigrationDb()
// validates the configured target BEFORE calling connectDb() -- the actual
// correction this task asked for (previously the check ran only after
// connectDb() had already opened a real connection). A static check is used
// here, rather than a dynamic one, because env.mongodbUri is captured by
// env.js exactly once at first import (see the comment on the end-to-end
// test below) -- there is no way for this test file to make the live
// process's configured value be the protected name, on demand, without
// either mutating this process's real environment or modifying connectDb()
// itself, both out of scope for this task.
//
// Task 7D.3: updated to look for assertSafeMongoConnectionUri(...) instead
// of the file's old, independent extractConfiguredDatabaseName(env.mongodbUri)
// + PROTECTED_DB_NAMES.has() pair -- the pre-check now delegates to the
// shared, central guard (src/config/protectedDbGuard.js) instead of
// re-implementing its own, independently-maintained copy of the same check.
test('connectToMigrationDb() checks the configured target for the protected name BEFORE calling connectDb()', () => {
  const precheckIdx = MIGRATION_DB_SOURCE.indexOf('assertSafeMongoConnectionUri(configuredUri');
  const connectIdx = MIGRATION_DB_SOURCE.indexOf('await connectDb();', precheckIdx);
  assert.ok(precheckIdx !== -1, 'expected the pre-check to call assertSafeMongoConnectionUri(configuredUri, ...)');
  assert.ok(connectIdx !== -1, 'expected a connectDb() call after the pre-check');
  assert.ok(precheckIdx < connectIdx, 'the configured-target check must run before connectDb() is ever called');
});

// Task 7H.2 Phase 1: these two tests replace a prior version that called
// connectToMigrationDb() against whatever this process's real, ambient
// MONGODB_URI happened to be -- which meant this test's own behavior (and,
// transiently, whether a real connection to the protected database was
// briefly opened before the Task 7H.2A pre-check rejected it) depended on
// the host machine's .env. Using withEnv() to set env.mongodbUri explicitly,
// for the duration of each test only, makes both the protected-rejection
// path and the successful-connection path fully deterministic and provable
// with zero dependency on, or risk from, ambient configuration.
test('connectToMigrationDb() rejects an explicitly-configured protected target before connecting, and opens no connection at all', async () => {
  await withEnv(
    { nodeEnv: 'development', mongodbUri: 'mongodb://127.0.0.1:27017/vyoma_migration_dryrun' },
    async () => {
      await assert.rejects(() => connectToMigrationDb(), /protected list/);
      assert.equal(
        mongoose.connection.readyState,
        0,
        'the pre-check must reject before connectDb() is ever called -- no connection of any kind should exist'
      );
    }
  );
});

// Task 7D.3 — the exact bug found and fixed by reusing the central guard:
// this file's own previous, independent extractConfiguredDatabaseName()
// never stripped a trailing slash, so this exact variant would have
// silently passed the pre-check through to connectDb() as "not the
// protected name". Confirmed directly (by calling the unfixed function)
// before this fix was applied.
test('connectToMigrationDb() rejects a trailing-slash variant of the protected database name (the exact bypass this task found and fixed), and opens no connection at all', async () => {
  await withEnv(
    { nodeEnv: 'development', mongodbUri: 'mongodb://127.0.0.1:27017/vyoma_migration_dryrun/' },
    async () => {
      await assert.rejects(() => connectToMigrationDb(), /vyoma_migration_dryrun.*protected list/s);
      assert.equal(
        mongoose.connection.readyState,
        0,
        'the pre-check must reject before connectDb() is ever called -- no connection of any kind should exist'
      );
    }
  );
});

// Task 7D.5 — the central guard now decodes percent-encoding before this
// check runs; re-verified at this call site too, since connectToMigrationDb()
// delegates entirely to it.
test('connectToMigrationDb() rejects a percent-encoded variant of the protected database (the exact bypass Task 7D.5 found and fixed)', async () => {
  await withEnv(
    { nodeEnv: 'development', mongodbUri: 'mongodb://127.0.0.1:27017/%76yoma_migration_dryrun' },
    async () => {
      await assert.rejects(() => connectToMigrationDb(), /vyoma_migration_dryrun.*protected list/s);
      assert.equal(mongoose.connection.readyState, 0, 'the pre-check must reject before connectDb() is ever called');
    }
  );
});

test('connectToMigrationDb() succeeds against an explicit, disposable mongodb-memory-server target', async () => {
  await withEnv({ nodeEnv: 'development', mongodbUri: mem.getUri('migration_db_helper_integration_test') }, async () => {
    try {
      const dbName = await connectToMigrationDb();
      assert.equal(dbName, 'migration_db_helper_integration_test');
      assert.ok(!PROTECTED_DB_NAMES.has(dbName));
      assert.equal(mongoose.connection.readyState, 1, 'expected a live connection to the explicit disposable target');
    } finally {
      // disconnectDb() (not a raw mongoose.disconnect()) -- also safe here,
      // since connectDb() took the configured-URI path, not its own
      // internal in-memory-server path; disconnectDb() handles both.
      await disconnectDb();
    }
  });
});

// ---------------------------------------------------------------------------
// Media Migration Stage 3 — strict exact-target guard
// (assertExactMigrationTargetUri / assertExactMigrationTargetConnection /
// connectToMigrationDbWithExactTarget), required by batch1-import.mjs and
// gallery-migration.mjs now that they are commit-capable against the one
// approved Atlas TEST database. All of these checks are pure string
// parsing or local-connection-name checks -- no network activity against
// the real Atlas cluster is ever made or needed to exercise them; a test
// that actually SUCCEEDED in connecting would require reaching the real
// "vyoma-test-cluster.ctnt2ww.mongodb.net" host, which is exactly what
// "no live database connections" (this project's own standing rule for
// offline test suites) forbids -- so only the rejection paths and the pure
// pre-connection accept path are exercised here.
// ---------------------------------------------------------------------------

const REAL_HOST = APPROVED_RESTORE_CLUSTER_HOST; // 'vyoma-test-cluster.ctnt2ww.mongodb.net'
const REAL_DB = BACKUP_SOURCE_DB_NAME; // 'vyoma_2_0_test'

test('EXACT_TARGET_CONFIRM_ENV_VAR is the expected, documented env var name', () => {
  assert.equal(EXACT_TARGET_CONFIRM_ENV_VAR, 'MIGRATION_EXACT_TARGET_CONFIRM');
});

test('assertExactMigrationTargetUri accepts the exact approved host+database, with no network connection', () => {
  const dbName = assertExactMigrationTargetUri(`mongodb+srv://${REAL_HOST}/${REAL_DB}?retryWrites=true`);
  assert.equal(dbName, REAL_DB);
});

test('assertExactMigrationTargetUri rejects a missing/blank URI', () => {
  assert.throws(() => assertExactMigrationTargetUri(undefined), /no configured MongoDB URI is set/);
  assert.throws(() => assertExactMigrationTargetUri(''), /no configured MongoDB URI is set/);
  assert.throws(() => assertExactMigrationTargetUri('   '), /no configured MongoDB URI is set/);
});

test('assertExactMigrationTargetUri rejects a malformed/unparseable URI', () => {
  assert.throws(() => assertExactMigrationTargetUri('not a uri'), /could not be parsed as a valid URI/);
});

test('assertExactMigrationTargetUri rejects the wrong hostname, even with the correct database name', () => {
  assert.throws(
    () => assertExactMigrationTargetUri(`mongodb+srv://wrong-cluster.example.net/${REAL_DB}`),
    /not the expected "vyoma-test-cluster\.ctnt2ww\.mongodb\.net"/
  );
});

test('assertExactMigrationTargetUri rejects a deceptive hostname that merely contains the approved host as a substring', () => {
  assert.throws(() => assertExactMigrationTargetUri(`mongodb+srv://evil-${REAL_HOST}/${REAL_DB}`), /not the expected/);
  assert.throws(() => assertExactMigrationTargetUri(`mongodb+srv://${REAL_HOST}.attacker.example/${REAL_DB}`), /not the expected/);
});

test('assertExactMigrationTargetUri rejects the wrong database name on the correct host (production/other)', () => {
  assert.throws(
    () => assertExactMigrationTargetUri(`mongodb+srv://${REAL_HOST}/vyoma_2_0_production`),
    /not the one approved target "vyoma_2_0_test"/
  );
});

test('assertExactMigrationTargetUri rejects the protected dry-run database name on the correct host', () => {
  assert.throws(
    () => assertExactMigrationTargetUri(`mongodb+srv://${REAL_HOST}/vyoma_migration_dryrun`),
    /not the one approved target "vyoma_2_0_test"/
  );
});

test('assertExactMigrationTargetUri rejects the restore-check database name on the correct host', () => {
  assert.throws(
    () => assertExactMigrationTargetUri(`mongodb+srv://${REAL_HOST}/vyoma_2_0_test_restore_check`),
    /not the one approved target "vyoma_2_0_test"/
  );
});

test('assertExactMigrationTargetUri rejects a URI with no database-name segment at all (ambiguous target)', () => {
  assert.throws(() => assertExactMigrationTargetUri(`mongodb+srv://${REAL_HOST}/`), /not the one approved target/);
});

test('assertExactMigrationTargetConnection accepts a connection whose resolved name is exactly the approved database', async () => {
  await mongoose.connect(mem.getUri(REAL_DB));
  try {
    assert.equal(assertExactMigrationTargetConnection(mongoose.connection), REAL_DB);
  } finally {
    await mongoose.disconnect();
  }
});

test('assertExactMigrationTargetConnection rejects a connection whose resolved name differs from the approved database (post-connection mismatch)', async () => {
  await mongoose.connect(mem.getUri('some_other_live_database'));
  try {
    assert.throws(
      () => assertExactMigrationTargetConnection(mongoose.connection),
      /actually connected to database "some_other_live_database".*expected.*vyoma_2_0_test/s
    );
  } finally {
    await mongoose.disconnect();
  }
});

test('assertExactMigrationTargetConnection rejects the protected dry-run database even if somehow reached', async () => {
  await mongoose.connect(mem.getUri('vyoma_migration_dryrun'));
  try {
    assert.throws(() => assertExactMigrationTargetConnection(mongoose.connection), /protected list/);
  } finally {
    await mongoose.disconnect();
  }
});

test('connectToMigrationDbWithExactTarget() validates host+database from the configured URI BEFORE calling connectDb() (static source order)', () => {
  const precheckIdx = MIGRATION_DB_SOURCE.indexOf('assertExactMigrationTargetUri(configuredUri');
  const commitCheckIdx = MIGRATION_DB_SOURCE.indexOf('assertExplicitCommitConfirmation(commit', precheckIdx);
  const connectIdx = MIGRATION_DB_SOURCE.indexOf('await connectDb();', precheckIdx);
  assert.ok(precheckIdx !== -1, 'expected the pre-check to call assertExactMigrationTargetUri(configuredUri, ...)');
  assert.ok(commitCheckIdx !== -1 && commitCheckIdx > precheckIdx, 'expected the commit-confirmation check after the host/database pre-check');
  assert.ok(connectIdx !== -1 && connectIdx > commitCheckIdx, 'the configured-target and confirmation checks must both run before connectDb() is ever called');
});

test('connectToMigrationDbWithExactTarget() rejects an unconfigured target before connecting, opening no connection at all', async () => {
  await withEnv({ nodeEnv: 'development', mongodbUri: undefined }, async () => {
    await assert.rejects(() => connectToMigrationDbWithExactTarget({ commit: false }), /no configured MongoDB URI is set/);
    assert.equal(mongoose.connection.readyState, 0, 'no connection should exist after a pre-connection rejection');
  });
});

test('connectToMigrationDbWithExactTarget() rejects the wrong host before connecting, opening no connection at all', async () => {
  await withEnv({ nodeEnv: 'development', mongodbUri: `mongodb+srv://wrong-cluster.example.net/${REAL_DB}` }, async () => {
    await assert.rejects(() => connectToMigrationDbWithExactTarget({ commit: false }), /not the expected "vyoma-test-cluster\.ctnt2ww\.mongodb\.net"/);
    assert.equal(mongoose.connection.readyState, 0);
  });
});

test('connectToMigrationDbWithExactTarget() rejects the wrong database before connecting, opening no connection at all', async () => {
  await withEnv({ nodeEnv: 'development', mongodbUri: `mongodb+srv://${REAL_HOST}/some_other_db` }, async () => {
    await assert.rejects(() => connectToMigrationDbWithExactTarget({ commit: false }), /not the one approved target "vyoma_2_0_test"/);
    assert.equal(mongoose.connection.readyState, 0);
  });
});

test('connectToMigrationDbWithExactTarget({ commit: true }) requires MIGRATION_EXACT_TARGET_CONFIRM to exactly equal the resolved database name', async () => {
  await withEnv({ nodeEnv: 'development', mongodbUri: `mongodb+srv://${REAL_HOST}/${REAL_DB}` }, async () => {
    await assert.rejects(
      () => connectToMigrationDbWithExactTarget({ commit: true, envObject: {} }),
      /set MIGRATION_EXACT_TARGET_CONFIRM="vyoma_2_0_test" to explicitly confirm/
    );
    assert.equal(mongoose.connection.readyState, 0, 'must reject before connecting when the confirmation is missing');

    await assert.rejects(
      () => connectToMigrationDbWithExactTarget({ commit: true, envObject: { MIGRATION_EXACT_TARGET_CONFIRM: 'wrong_value' } }),
      /set MIGRATION_EXACT_TARGET_CONFIRM="vyoma_2_0_test" to explicitly confirm/
    );
    assert.equal(mongoose.connection.readyState, 0, 'must reject before connecting when the confirmation value is wrong');
  });
});

test('connectToMigrationDbWithExactTarget({ commit: false }) (dry-run) does not require MIGRATION_EXACT_TARGET_CONFIRM at all', () => {
  // Purely a pre-connection check of the confirmation gate itself: dry-run
  // never reaches connectDb() in this test either (mongodbUri is left as
  // whatever this process's real ambient value is, which this assertion
  // does not depend on) -- it only proves the function does not throw the
  // confirmation error for a dry-run, by checking the gate function takes
  // the early return path. Exercised indirectly via assertExactMigrationTargetUri
  // succeeding alone would still throw on commit's confirmation check if that
  // gate were wrongly unconditional -- this test pins that it is not.
  const commitIdx = MIGRATION_DB_SOURCE.indexOf('function assertExplicitCommitConfirmation(commit, envObject) {');
  const earlyReturnIdx = MIGRATION_DB_SOURCE.indexOf('if (!commit) return;', commitIdx);
  assert.ok(commitIdx !== -1 && earlyReturnIdx !== -1 && earlyReturnIdx > commitIdx, 'expected an early return for a non-commit (dry-run) call');
});
