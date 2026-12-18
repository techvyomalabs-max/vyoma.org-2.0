// Role definition and insert-only provisioning coverage.
//
// Runs against a throwaway MongoMemoryServer owned by this file only -- never
// a persistent or remote database. The per-test reset below refuses to run
// unless the active connection is that in-memory instance.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { RoleModel } from './role.model.js';
import { UserModel } from './user.model.js';
import {
  CORE_ROLE_DEFINITIONS,
  DEPARTMENT_ROLE_DEFINITIONS,
  DEPARTMENT_ROLE_KEYS,
  ROLE_DEFINITIONS,
} from './roleDefinitions.js';
import { provisionRoles, detectRoleDrift } from './roleProvisioning.js';
import { seedRoles } from '../../../scripts/bootstrapAuth.js';

// The two launch roles exactly as originally defined in
// scripts/bootstrapAuth.js at baseline 6073e7b. Kept as an independent
// literal (not imported) so any change to the shared definitions is caught.
const BASELINE_CORE_ROLES = [
  { key: 'super_admin', name: 'Super Admin', permissions: ['*'], mfaRequired: true },
  {
    key: 'admin',
    name: 'Admin',
    permissions: [
      'content:read', 'content:write',
      'forms:read', 'forms:write',
      'donations:read', 'donations:write',
      'media:read', 'media:write',
      'redirects:read', 'redirects:write',
      'settings:read', 'settings:write',
      'blog:read', 'blog:write',
    ],
    mfaRequired: false,
  },
];

const EXPECTED_DEPARTMENT_ROLES = [
  { key: 'finance_admin', name: 'Finance Team Admin', permissions: ['finance:dashboard'], mfaRequired: false },
  { key: 'marketing_admin', name: 'Marketing Team Admin', permissions: ['marketing:dashboard'], mfaRequired: false },
  { key: 'hr_admin', name: 'HR & Administration', permissions: ['hr:dashboard'], mfaRequired: false },
  { key: 'blog_editor', name: 'Blog Editor', permissions: ['blog:dashboard'], mfaRequired: false },
];

// Permissions that every existing admin route checks. A department role
// holding any of these (or '*') would reach existing data before
// department-level restrictions exist.
const EXISTING_ROUTE_PERMISSIONS = [
  '*',
  'content:read', 'content:write',
  'forms:read', 'forms:write',
  'donations:read', 'donations:write',
  'media:read', 'media:write', 'media:upload',
  'redirects:read', 'redirects:write',
  'settings:read', 'settings:write',
  'blog:read', 'blog:write',
];

let mem;

function silentLogger() {
  const entries = { warn: [], error: [], log: [] };
  return {
    entries,
    warn: (message) => entries.warn.push(message),
    error: (message) => entries.error.push(message),
    log: (message) => entries.log.push(message),
  };
}

function plainDefinition(role) {
  return { key: role.key, name: role.name, permissions: [...role.permissions], mfaRequired: role.mfaRequired };
}

async function rawRoles() {
  return mongoose.connection.collection('roles').find({}).sort({ key: 1 }).toArray();
}

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
});

after(async () => {
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  // Hard guard: only ever reset the disposable in-memory instance.
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  assert.equal(String(mongoose.connection.port), new URL(mem.getUri()).port);
  await mongoose.connection.dropDatabase();
  await RoleModel.createIndexes();
  await UserModel.createIndexes();
});

// --- Definitions ---------------------------------------------------------

test('core role definitions are identical to the baseline super_admin and admin definitions', () => {
  assert.deepEqual(CORE_ROLE_DEFINITIONS.map(plainDefinition), BASELINE_CORE_ROLES);
});

test('super_admin still requires MFA and still holds the wildcard permission', () => {
  const superAdmin = ROLE_DEFINITIONS.find((role) => role.key === 'super_admin');
  assert.equal(superAdmin.mfaRequired, true);
  assert.deepEqual([...superAdmin.permissions], ['*']);
});

test('the four department roles are defined exactly as approved', () => {
  assert.deepEqual(DEPARTMENT_ROLE_DEFINITIONS.map(plainDefinition), EXPECTED_DEPARTMENT_ROLES);
  assert.deepEqual([...DEPARTMENT_ROLE_KEYS], ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']);
});

test('no department role requires MFA', () => {
  for (const role of DEPARTMENT_ROLE_DEFINITIONS) assert.equal(role.mfaRequired, false, role.key);
});

test('no department role holds the wildcard or any permission checked by an existing admin route', () => {
  for (const role of DEPARTMENT_ROLE_DEFINITIONS) {
    for (const permission of role.permissions) {
      assert.ok(!EXISTING_ROUTE_PERMISSIONS.includes(permission), `${role.key} must not hold ${permission}`);
      assert.ok(!permission.startsWith('users:') && !permission.startsWith('audit'), `${role.key} must not hold ${permission}`);
    }
  }
});

test('role keys are unique, lowercase and the definitions cannot be mutated at runtime', () => {
  const keys = ROLE_DEFINITIONS.map((role) => role.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) assert.equal(key, key.toLowerCase());
  assert.ok(Object.isFrozen(ROLE_DEFINITIONS));
  for (const role of ROLE_DEFINITIONS) {
    assert.ok(Object.isFrozen(role), role.key);
    assert.ok(Object.isFrozen(role.permissions), role.key);
  }
  assert.throws(() => ROLE_DEFINITIONS[2].permissions.push('*'), TypeError);
});

// --- Provisioning: empty database ----------------------------------------

test('an empty database receives exactly the six defined roles', async () => {
  const logger = silentLogger();
  const report = await provisionRoles({ logger });

  assert.deepEqual(report.inserted, ROLE_DEFINITIONS.map((role) => role.key));
  assert.deepEqual(report.existing, []);
  assert.deepEqual(report.drift, []);
  assert.deepEqual(report.unrecognized, []);
  assert.deepEqual(logger.entries.error, []);

  const stored = await RoleModel.find({}).sort({ key: 1 }).lean();
  assert.equal(stored.length, 6);
  const expected = [...BASELINE_CORE_ROLES, ...EXPECTED_DEPARTMENT_ROLES].sort((a, b) => a.key.localeCompare(b.key));
  assert.deepEqual(stored.map(plainDefinition), expected);
  for (const role of stored) {
    assert.ok(role.createdAt instanceof Date && role.updatedAt instanceof Date, `${role.key} must carry timestamps`);
  }
});

test('provisioning is idempotent: a second run inserts nothing and leaves every stored document byte-identical', async () => {
  await provisionRoles({ logger: silentLogger() });
  const before = await rawRoles();

  const report = await provisionRoles({ logger: silentLogger() });
  assert.deepEqual(report.inserted, []);
  assert.deepEqual(report.existing, ROLE_DEFINITIONS.map((role) => role.key));
  assert.deepEqual(await rawRoles(), before);
});

test('seedRoles() (the existing entry point used by server start-up, bootstrap-auth and tests) is insert-only too', async () => {
  const first = await seedRoles({ logger: silentLogger() });
  assert.equal(first.inserted.length, 6);
  const before = await rawRoles();
  const second = await seedRoles({ logger: silentLogger() });
  assert.deepEqual(second.inserted, []);
  assert.deepEqual(await rawRoles(), before);
});

// --- Provisioning: existing database --------------------------------------

test('existing core role records are never modified, even when they differ from the definitions', async () => {
  const roles = mongoose.connection.collection('roles');
  const fixedDate = new Date('2025-01-01T00:00:00.000Z');
  // Simulates a live database whose roles were customised after launch.
  await roles.insertMany([
    { key: 'super_admin', name: 'Super Admin', permissions: ['*'], mfaRequired: true, createdAt: fixedDate, updatedAt: fixedDate, __v: 0 },
    {
      key: 'admin',
      name: 'Sub Admin',
      permissions: ['content:read', 'content:write', 'forms:read'],
      mfaRequired: false,
      createdAt: fixedDate,
      updatedAt: fixedDate,
      __v: 0,
    },
  ]);
  const before = await rawRoles();

  const logger = silentLogger();
  const report = await provisionRoles({ logger });

  assert.deepEqual(report.existing, ['super_admin', 'admin']);
  assert.deepEqual(report.inserted, [...DEPARTMENT_ROLE_KEYS]);

  const after = await rawRoles();
  for (const original of before) {
    assert.deepEqual(after.find((doc) => doc.key === original.key), original, `${original.key} must be untouched`);
  }

  const adminDrift = report.drift.find((entry) => entry.key === 'admin');
  assert.ok(adminDrift, 'the customised admin role must be reported');
  assert.equal(adminDrift.privilegeExpanding, false, 'fewer permissions than defined is not an expansion');
  assert.ok(adminDrift.missingPermissions.includes('donations:read'));
  assert.equal(logger.entries.warn.length, 1);
  assert.deepEqual(logger.entries.error, []);
});

test('a pre-existing department role with broader access is left unchanged but reported at error level', async () => {
  const roles = mongoose.connection.collection('roles');
  await roles.insertOne({ key: 'hr_admin', name: 'HR', permissions: ['*'], mfaRequired: false });
  const before = await roles.findOne({ key: 'hr_admin' });

  const logger = silentLogger();
  const report = await provisionRoles({ logger });

  assert.deepEqual(await roles.findOne({ key: 'hr_admin' }), before, 'hr_admin must not be modified');
  assert.ok(report.existing.includes('hr_admin'));
  const drift = report.drift.find((entry) => entry.key === 'hr_admin');
  assert.equal(drift.privilegeExpanding, true);
  assert.deepEqual(drift.extraPermissions, ['*']);
  assert.equal(logger.entries.error.length, 1);
  assert.match(logger.entries.error[0], /SECURITY REVIEW REQUIRED: stored role "hr_admin"/);
});

test('a stored super_admin with MFA switched off is reported as privilege-expanding drift and not modified', async () => {
  const roles = mongoose.connection.collection('roles');
  await roles.insertOne({ key: 'super_admin', name: 'Super Admin', permissions: ['*'], mfaRequired: false });

  const logger = silentLogger();
  const report = await provisionRoles({ logger });

  assert.equal((await roles.findOne({ key: 'super_admin' })).mfaRequired, false, 'must not be silently corrected');
  const drift = report.drift.find((entry) => entry.key === 'super_admin');
  assert.equal(drift.privilegeExpanding, true);
  assert.deepEqual(drift.mfaRequired, { expected: true, stored: false });
  assert.equal(logger.entries.error.length, 1);
});

test('roles with no definition are reported and left untouched', async () => {
  const roles = mongoose.connection.collection('roles');
  await roles.insertOne({ key: 'legacy_reviewer', name: 'Legacy Reviewer', permissions: ['content:read'], mfaRequired: false });
  const before = await roles.findOne({ key: 'legacy_reviewer' });

  const report = await provisionRoles({ logger: silentLogger() });
  assert.deepEqual(report.unrecognized, ['legacy_reviewer']);
  assert.deepEqual(await roles.findOne({ key: 'legacy_reviewer' }), before);
});

test('administrator accounts and password hashes are never read or written by provisioning', async () => {
  await UserModel.create([
    { name: 'Existing Super', email: 'existing-super@example.test', passwordHash: 'hash-super-unchanged', roleKey: 'super_admin', mfaEnabled: true },
    { name: 'Existing Admin', email: 'existing-admin@example.test', passwordHash: 'hash-admin-unchanged', roleKey: 'admin' },
  ]);
  const users = mongoose.connection.collection('users');
  const before = await users.find({}).sort({ email: 1 }).toArray();

  await provisionRoles({ logger: silentLogger() });
  await provisionRoles({ logger: silentLogger() });

  assert.deepEqual(await users.find({}).sort({ email: 1 }).toArray(), before);
});

test('concurrent initialisation creates each role exactly once and never fails', async () => {
  const reports = await Promise.all(Array.from({ length: 6 }, () => provisionRoles({ logger: silentLogger() })));

  const stored = await rawRoles();
  assert.equal(stored.length, 6);
  assert.equal(new Set(stored.map((doc) => doc.key)).size, 6);
  const totalInserted = reports.reduce((sum, report) => sum + report.inserted.length, 0);
  assert.equal(totalInserted, 6, 'each role is inserted by exactly one of the concurrent runs');
});

// --- Drift detection (pure) ------------------------------------------------

test('detectRoleDrift does not flag extra stored entries on a wildcard definition as an expansion', () => {
  const [superAdmin] = CORE_ROLE_DEFINITIONS;
  const drift = detectRoleDrift([superAdmin], [{ key: 'super_admin', name: 'Super Admin', permissions: ['*', 'content:read'], mfaRequired: true }]);
  assert.equal(drift.length, 1);
  assert.equal(drift[0].privilegeExpanding, false);
});

test('detectRoleDrift reports nothing for records that match their definitions', () => {
  const stored = ROLE_DEFINITIONS.map(plainDefinition);
  assert.deepEqual(detectRoleDrift(ROLE_DEFINITIONS, stored), []);
});
