// The activation and rollback commands must not write anything during a dry
// run: no documents, and also no implicit collection or index creation when
// Mongoose connects (autoCreate / autoIndex). This drives the same code path
// as the command line (withVerifiedLocalDatabase -> connectDb -> the plan)
// against a throwaway in-memory database owned by this file, and compares a
// raw snapshot of every collection, index and document before and after.
// The database is seeded and inspected with the plain driver, never through
// Mongoose models, so the snapshot itself creates nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';

const DB_NAME = 'vyoma_permission_scripts_dryrun_test';

let mem;
let client;
let db;
let scripts;
let grants;

const sorted = (list) => [...list].sort();

function approvedTable(DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS) {
  // A synthetic table in which Finance v2 is approved for the local
  // environment, so the plan reaches the point where it would write.
  const finance = DEPARTMENT_GRANT_SETS.finance_admin.slice(0, 2).map((grantSet) =>
    grantSet.version === 2 ? { ...grantSet, status: GRANT_SET_STATUS.APPROVED, approvedEnvironments: ['local'] } : grantSet
  );
  return { finance_admin: finance };
}

async function snapshot() {
  const collections = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).sort();
  const out = { collections, indexes: {}, documents: {} };
  for (const name of collections) {
    out.indexes[name] = (await db.collection(name).indexes()).map((i) => i.name).sort();
    out.documents[name] = await db.collection(name).find({}).sort({ _id: 1 }).toArray();
  }
  return out;
}

async function seedRole(permissions) {
  await db.dropDatabase();
  // Only the roles collection exists, with nothing but its default _id index.
  await db.collection('roles').insertOne({
    key: 'finance_admin',
    name: grants.DEPARTMENT_ROLE_DEFINITIONS.find((role) => role.key === 'finance_admin').name,
    permissions,
    mfaRequired: false,
  });
}

before(async () => {
  mem = await MongoMemoryServer.create();
  const uri = mem.getUri(DB_NAME);
  // The commands read their target from the configuration at load time.
  process.env.MONGODB_URI = uri;
  process.env.DEPARTMENT_PERMISSION_ENVIRONMENT = 'local';
  client = await MongoClient.connect(uri);
  db = client.db(DB_NAME);
  scripts = {
    activate: await import('../../../scripts/activateDepartmentPermissions.js'),
    deactivate: await import('../../../scripts/deactivateDepartmentPermissions.js'),
  };
  grants = {
    ...(await import('./departmentPermissionGrants.js')),
    ...(await import('./roleDefinitions.js')),
  };
  // Every model these commands load must be registered, as in the real CLI
  // process, so automatic index and collection creation would have
  // something to create.
  await import('../audit/auditLog.model.js');
  assert.ok(mongoose.modelNames().includes('Role'));
});

after(async () => {
  await client?.close();
  await mongoose.disconnect();
  await mem?.stop();
});

test('an activation dry run creates no collection, index or document', async () => {
  const { DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS } = grants;
  await seedRole([...DEPARTMENT_GRANT_SETS.finance_admin[0].permissions]);
  const before = await snapshot();

  const outcome = await scripts.activate.withVerifiedLocalDatabase(() =>
    scripts.activate.activateGrantSet({ roleKey: 'finance_admin', version: 2, grantSets: approvedTable(DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS) })
  );
  assert.equal(outcome.action, 'add');
  assert.equal(outcome.dryRun, true);
  assert.equal(outcome.written, false);
  assert.ok(outcome.toAdd.length > 0, 'the plan reached the point where a confirmed run would write');

  assert.deepEqual(await snapshot(), before);
});

test('a rollback dry run creates no collection, index or document', async () => {
  const { DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS } = grants;
  const table = approvedTable(DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS);
  await seedRole([...table.finance_admin[1].permissions]);
  const before = await snapshot();

  const outcome = await scripts.activate.withVerifiedLocalDatabase(() =>
    scripts.deactivate.deactivateGrantSet({ roleKey: 'finance_admin', toVersion: 1, grantSets: table })
  );
  assert.equal(outcome.action, 'remove');
  assert.equal(outcome.dryRun, true);
  assert.equal(outcome.written, false);

  assert.deepEqual(await snapshot(), before);
});

test('a refused run (target already at the requested set, or not verifiable) also writes nothing', async () => {
  const { DEPARTMENT_GRANT_SETS } = grants;
  await seedRole([...DEPARTMENT_GRANT_SETS.finance_admin[0].permissions]);
  const before = await snapshot();
  // The real table: Finance v2 is proposed, so activation is refused.
  await assert.rejects(
    scripts.activate.withVerifiedLocalDatabase(() => scripts.activate.activateGrantSet({ roleKey: 'finance_admin', version: 2 })),
    /not approved/
  );
  assert.deepEqual(await snapshot(), before);
});

test('a confirmed run still writes exactly the approved change and its audit entry, and nothing else', async () => {
  const { DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS } = grants;
  const table = approvedTable(DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS);
  await seedRole([...DEPARTMENT_GRANT_SETS.finance_admin[0].permissions]);

  const outcome = await scripts.activate.withVerifiedLocalDatabase(() =>
    scripts.activate.activateGrantSet({ roleKey: 'finance_admin', version: 2, confirm: true, grantSets: table })
  );
  assert.equal(outcome.written, true);

  const after = await snapshot();
  assert.deepEqual(after.collections, ['auditlogs', 'roles']);
  assert.deepEqual(after.indexes.roles, ['_id_'], 'no index was built on the role collection');
  assert.deepEqual(sorted(after.documents.roles[0].permissions), sorted(table.finance_admin[1].permissions));
  assert.equal(after.documents.auditlogs.length, 1);
  assert.equal(after.documents.auditlogs[0].action, 'roles.permissions_activated');
});

test('the commands restore the process-wide Mongoose settings afterwards', async () => {
  assert.equal(mongoose.get('autoIndex'), true);
  assert.equal(mongoose.get('autoCreate'), true);
  assert.equal(mongoose.connection.readyState, 0, 'disconnected after the run');
});
