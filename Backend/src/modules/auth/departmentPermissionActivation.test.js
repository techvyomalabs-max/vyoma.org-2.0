// Controlled permission activation (scripts/activateDepartmentPermissions.js).
// Database cases run against a throwaway in-memory MongoDB owned by this
// file. Because no real grant set beyond v1 is approved, activation writes
// are exercised with a synthetic, structurally valid grant-set table; the
// real table is used to prove that nothing can be activated today.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { RoleModel } from './role.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { seedRoles } from '../../../scripts/bootstrapAuth.js';
import {
  ActivationRefusedError,
  activateGrantSet,
  assertLocalActivationTarget,
  planActivation,
} from '../../../scripts/activateDepartmentPermissions.js';
import { DEPARTMENT_GRANT_SETS, validateGrantSets } from './departmentPermissionGrants.js';
import { effectivePermissions } from './departmentAccess.js';
import { verifyPermissionEnvironment, resetPermissionEnvironmentForTests } from './departmentPermissionEnvironment.js';

const grantSet = (version, status, permissions, approvedEnvironments = []) => ({
  version,
  status,
  permissions,
  prerequisites: version > 1 ? ['verified in test'] : [],
  approvedEnvironments,
});
const HR_V2 = ['hr:dashboard', 'cms:hr:edit', 'forms:hr:read'];
const SYNTHETIC = {
  hr_admin: [
    grantSet(1, 'approved', ['hr:dashboard']),
    grantSet(2, 'approved', HR_V2, ['local']),
    grantSet(3, 'proposed', [...HR_V2, 'forms:hr:export']),
  ],
  finance_admin: [
    grantSet(1, 'approved', ['finance:dashboard']),
    grantSet(2, 'proposed', ['finance:dashboard', 'donations:read']),
  ],
  marketing_admin: [
    grantSet(1, 'approved', ['marketing:dashboard']),
    grantSet(2, 'approved', ['marketing:dashboard', 'cms:marketing:edit'], ['local']),
    grantSet(3, 'approved', ['marketing:dashboard', 'cms:marketing:edit', 'forms:marketing:read'], ['local']),
  ],
};
const silentLogger = { warn() {}, error() {}, log() {} };

let mem;

const savedEnv = { MONGODB_URI: process.env.MONGODB_URI, DEPARTMENT_PERMISSION_ENVIRONMENT: process.env.DEPARTMENT_PERMISSION_ENVIRONMENT };

// Activation requires a verified local permission environment: a named,
// local, non-protected database that the live connection matches exactly.
before(async () => {
  mem = await MongoMemoryServer.create();
  const uri = mem.getUri('vyoma_permission_activation_test');
  process.env.MONGODB_URI = uri;
  process.env.DEPARTMENT_PERMISSION_ENVIRONMENT = 'local';
  await mongoose.connect(uri);
  assert.equal(verifyPermissionEnvironment({ connection: mongoose.connection }).environment, 'local');
});

after(async () => {
  resetPermissionEnvironmentForTests();
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  assert.equal(String(mongoose.connection.port), new URL(mem.getUri()).port);
  await mongoose.connection.dropDatabase();
  await RoleModel.createIndexes();
  await seedRoles({ logger: silentLogger });
});

const rawRoles = () => mongoose.connection.collection('roles').find({}).sort({ key: 1 }).toArray();
const refused = (pattern) => (err) => err instanceof ActivationRefusedError && pattern.test(err.message);

test('the synthetic table used here is itself a valid grant-set table', () => {
  assert.deepEqual(validateGrantSets(SYNTHETIC), []);
});

// --- Target checks ---------------------------------------------------------------

test('only a local, named, non-protected mongodb:// target is accepted', () => {
  assert.deepEqual(assertLocalActivationTarget('mongodb://127.0.0.1:27017/vyoma_admin_analytics_dev'), {
    host: '127.0.0.1', port: 27017, dbName: 'vyoma_admin_analytics_dev',
  });
  assert.equal(assertLocalActivationTarget('mongodb://localhost/vyoma_local').host, 'localhost');
  assert.equal(assertLocalActivationTarget('mongodb://[::1]:27017/vyoma_local').dbName, 'vyoma_local');
  const rejected = [
    ['mongodb+srv://vyoma-test-cluster.ctnt2ww.mongodb.net/vyoma_2_0_test', /local mongodb:\/\/ target/],
    ['mongodb://db.example.com:27017/vyoma_2_0_test', /limited to a local database/],
    ['mongodb://10.0.0.5:27017/vyoma', /limited to a local database/],
    // Node's URL parser rejects multi-host strings outright; either refusal
    // (unparsable or the explicit multi-host check) is acceptable.
    ['mongodb://127.0.0.1:27017,10.0.0.5:27017/vyoma', /cannot be parsed|Multi-host/],
    ['mongodb://127.0.0.1:27017,localhost:27018/vyoma', /cannot be parsed|Multi-host/],
    ['mongodb://127.0.0.1:27017/', /does not specify a database name/],
    ['mongodb://127.0.0.1:27017/vyoma_migration_dryrun', /protected list/],
    ['not a uri', /cannot be parsed/],
    [undefined, /cannot be parsed/],
  ];
  for (const [uri, pattern] of rejected) assert.throws(() => assertLocalActivationTarget(uri), (err) => pattern.test(err.message), String(uri));
});

// --- Planning (pure) ---------------------------------------------------------------

test('with the real grant-set table nothing beyond v1 can be activated for any department role', () => {
  for (const [roleKey, sets] of Object.entries(DEPARTMENT_GRANT_SETS)) {
    const storedRole = { key: roleKey, name: undefined, permissions: [...sets[0].permissions], mfaRequired: false };
    for (const grant of sets.filter((s) => s.version > 1)) {
      assert.throws(
        () => planActivation({ roleKey, version: grant.version, storedRole: { ...storedRole, name: storedRoleName(roleKey) } }),
        refused(/not approved; it cannot be activated/),
        `${roleKey} v${grant.version}`
      );
    }
  }
});

function storedRoleName(roleKey) {
  return { finance_admin: 'Finance Team Admin', marketing_admin: 'Marketing Team Admin', hr_admin: 'HR & Administration', blog_editor: 'Blog Editor' }[roleKey];
}

test('core roles and unknown roles are never changed by the activation tool', () => {
  for (const roleKey of ['super_admin', 'admin', 'no_such_role', '__proto__', 'constructor']) {
    assert.throws(() => planActivation({ roleKey, version: 2, storedRole: {}, grantSets: SYNTHETIC }), refused(/not a department role/), roleKey);
  }
});

test('planning refuses missing roles, proposed sets, unapproved environments, drift, skipped versions and wildcards', () => {
  const hr = (permissions, extra = {}) => ({ key: 'hr_admin', name: 'HR & Administration', permissions, mfaRequired: false, ...extra });
  const plan = (args) => () => planActivation({ grantSets: SYNTHETIC, ...args });
  assert.throws(plan({ roleKey: 'hr_admin', version: 2, storedRole: null }), refused(/does not exist/));
  assert.throws(plan({ roleKey: 'hr_admin', version: 3, storedRole: hr(HR_V2) }), refused(/"proposed", not approved/));
  assert.throws(plan({ roleKey: 'hr_admin', version: 9, storedRole: hr(['hr:dashboard']) }), refused(/no grant set v9/));
  assert.throws(plan({ roleKey: 'finance_admin', version: 2, storedRole: { key: 'finance_admin', name: 'Finance Team Admin', permissions: ['finance:dashboard'], mfaRequired: false } }), refused(/"proposed", not approved/));
  assert.throws(plan({ roleKey: 'hr_admin', version: 2, environment: 'production', storedRole: hr(['hr:dashboard']) }), refused(/not approved for the "production" environment/));
  assert.throws(plan({ roleKey: 'hr_admin', version: 2, storedRole: hr(['hr:dashboard', 'donations:read']) }), refused(/not exactly v1/));
  assert.throws(plan({ roleKey: 'hr_admin', version: 2, storedRole: hr([]) }), refused(/not exactly v1/));
  assert.throws(plan({ roleKey: 'marketing_admin', version: 3, storedRole: { key: 'marketing_admin', name: 'Marketing Team Admin', permissions: ['marketing:dashboard'], mfaRequired: false } }), refused(/not exactly v2/));
  assert.throws(plan({ roleKey: 'hr_admin', version: 2, storedRole: hr(['hr:dashboard', '*']) }), refused(/wildcard/));
  assert.throws(plan({ roleKey: 'hr_admin', version: 2, storedRole: hr(['hr:dashboard'], { mfaRequired: true }) }), refused(/name or mfaRequired/));
  assert.throws(plan({ roleKey: 'hr_admin', version: 2, storedRole: hr(['hr:dashboard'], { name: 'HR' }) }), refused(/name or mfaRequired/));
});

test('planning reports exactly the permissions to add, and a no-op when already at the target', () => {
  const hr = (permissions) => ({ key: 'hr_admin', name: 'HR & Administration', permissions, mfaRequired: false });
  const add = planActivation({ roleKey: 'hr_admin', version: 2, storedRole: hr(['hr:dashboard']), grantSets: SYNTHETIC });
  assert.equal(add.action, 'add');
  assert.deepEqual(add.toAdd, ['cms:hr:edit', 'forms:hr:read']);
  const noop = planActivation({ roleKey: 'hr_admin', version: 2, storedRole: hr([...HR_V2].reverse()), grantSets: SYNTHETIC });
  assert.equal(noop.action, 'noop');
});

test('an invalid grant-set table (e.g. containing a wildcard) is refused before anything else', () => {
  const invalid = { hr_admin: [grantSet(1, 'approved', ['hr:dashboard']), grantSet(2, 'approved', ['hr:dashboard', '*'], ['local'])] };
  assert.throws(() => planActivation({ roleKey: 'hr_admin', version: 2, storedRole: {}, grantSets: invalid }), refused(/Grant-set table is invalid/));
});

// --- Database behaviour -------------------------------------------------------------

test('the dry run (default) writes nothing', async () => {
  const before = await rawRoles();
  const outcome = await activateGrantSet({ roleKey: 'hr_admin', version: 2, grantSets: SYNTHETIC });
  assert.equal(outcome.dryRun, true);
  assert.equal(outcome.written, false);
  assert.deepEqual(outcome.toAdd, ['cms:hr:edit', 'forms:hr:read']);
  assert.deepEqual(await rawRoles(), before);
  assert.equal(await AuditLogModel.countDocuments({ action: 'roles.permissions_activated' }), 0);
});

test('a confirmed run adds only the approved permissions to that role, preserves everything else and is audited', async () => {
  const before = await rawRoles();
  const outcome = await activateGrantSet({ roleKey: 'hr_admin', version: 2, confirm: true, grantSets: SYNTHETIC });
  assert.equal(outcome.written, true);
  const after = await rawRoles();
  for (const doc of before.filter((d) => d.key !== 'hr_admin')) {
    assert.deepEqual(after.find((d) => d.key === doc.key), doc, `${doc.key} must be untouched`);
  }
  const hr = after.find((d) => d.key === 'hr_admin');
  assert.deepEqual([...hr.permissions].sort(), [...HR_V2].sort());
  assert.equal(hr.mfaRequired, false);
  assert.equal(hr.name, 'HR & Administration');
  const audit = await AuditLogModel.findOne({ action: 'roles.permissions_activated' }).lean();
  assert.deepEqual(audit.details, { roleKey: 'hr_admin', version: 2, added: ['cms:hr:edit', 'forms:hr:read'], environment: 'local' });
});

test('activation is idempotent: a second confirmed run is a no-op and changes nothing', async () => {
  await activateGrantSet({ roleKey: 'hr_admin', version: 2, confirm: true, grantSets: SYNTHETIC });
  const before = await rawRoles();
  const outcome = await activateGrantSet({ roleKey: 'hr_admin', version: 2, confirm: true, grantSets: SYNTHETIC });
  assert.equal(outcome.action, 'noop');
  assert.equal(outcome.written, false);
  assert.deepEqual(await rawRoles(), before);
});

test('concurrent confirmed runs write exactly once and never corrupt the role', async () => {
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () => activateGrantSet({ roleKey: 'hr_admin', version: 2, confirm: true, grantSets: SYNTHETIC }))
  );
  const written = results.filter((r) => r.status === 'fulfilled' && r.value.written).length;
  assert.equal(written, 1);
  for (const r of results.filter((x) => x.status === 'rejected')) assert.match(r.reason.message, /changed while activating/);
  const hr = await RoleModel.findOne({ key: 'hr_admin' }).lean();
  assert.deepEqual([...hr.permissions].sort(), [...HR_V2].sort());
});

test('unexpected stored differences are refused and nothing is written', async () => {
  await mongoose.connection.collection('roles').updateOne({ key: 'hr_admin' }, { $set: { permissions: ['hr:dashboard', 'donations:read'] } });
  const before = await rawRoles();
  await assert.rejects(() => activateGrantSet({ roleKey: 'hr_admin', version: 2, confirm: true, grantSets: SYNTHETIC }), refused(/not exactly v1/));
  assert.deepEqual(await rawRoles(), before);
});

test('super_admin and admin are byte-identical after activation attempts on every department role', async () => {
  const core = async () => (await rawRoles()).filter((d) => ['super_admin', 'admin'].includes(d.key));
  const before = await core();
  await activateGrantSet({ roleKey: 'hr_admin', version: 2, confirm: true, grantSets: SYNTHETIC });
  await activateGrantSet({ roleKey: 'marketing_admin', version: 2, confirm: true, grantSets: SYNTHETIC });
  await assert.rejects(() => activateGrantSet({ roleKey: 'admin', version: 2, confirm: true, grantSets: SYNTHETIC }));
  assert.deepEqual(await core(), before);
});

test('two-key control: permissions activated in the database stay capped until the grant set is approved in code', async () => {
  await activateGrantSet({ roleKey: 'hr_admin', version: 2, confirm: true, grantSets: SYNTHETIC });
  const stored = (await RoleModel.findOne({ key: 'hr_admin' }).lean()).permissions;
  assert.ok(stored.includes('cms:hr:edit'));
  // The real code table approves only v1, so sessions still receive only the dashboard permission.
  assert.deepEqual(effectivePermissions('hr_admin', stored), ['hr:dashboard']);
});

test('the real grant-set table refuses to activate anything in the database', async () => {
  const before = await rawRoles();
  for (const [roleKey, sets] of Object.entries(DEPARTMENT_GRANT_SETS)) {
    for (const grant of sets.filter((s) => s.version > 1)) {
      await assert.rejects(() => activateGrantSet({ roleKey, version: grant.version, confirm: true }), refused(/not approved/), `${roleKey} v${grant.version}`);
    }
  }
  assert.deepEqual(await rawRoles(), before);
});
