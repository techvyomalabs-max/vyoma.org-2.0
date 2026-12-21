// Role provisioning drift report and the verified permission environment.
//
// A stored department role whose permissions EXACTLY equal one of its own
// grant sets approved for the verified environment is accepted; everything
// else is still reported. The grant-set table is substituted with a
// controlled one so these tests do not depend on which versions happen to be
// approved in departmentPermissionGrants.js. Database tests run against a
// throwaway MongoMemoryServer owned by this file only.
import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { RoleModel } from './role.model.js';
import { ROLE_DEFINITIONS, CORE_ROLE_DEFINITIONS } from './roleDefinitions.js';
import { DEPARTMENT_GRANT_SETS, overrideGrantSetsForTests } from './departmentPermissionGrants.js';
import { approvedGrantSetMatch, detectRoleDrift, provisionRoles } from './roleProvisioning.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const FINANCE_V2 = [...DEPARTMENT_GRANT_SETS.finance_admin[1].permissions];
const MARKETING_V2 = [...DEPARTMENT_GRANT_SETS.marketing_admin[1].permissions];
const HR_V2 = [...DEPARTMENT_GRANT_SETS.hr_admin[1].permissions];
const BLOG_V2 = [...DEPARTMENT_GRANT_SETS.blog_editor[1].permissions];

// Controlled table: v2 approved for 'local' for every department role, and
// marketing v3 approved only for a different environment.
function table({ v2Environments = ['local'], marketingV3Environments = ['staging'] } = {}) {
  return Object.fromEntries(
    Object.entries(DEPARTMENT_GRANT_SETS).map(([roleKey, sets]) => [
      roleKey,
      sets.map((s) => {
        if (s.version === 2) return { ...s, status: 'approved', approvedEnvironments: v2Environments };
        if (roleKey === 'marketing_admin' && s.version === 3) return { ...s, status: 'approved', approvedEnvironments: marketingV3Environments };
        return s;
      }),
    ])
  );
}

function definitionFor(key) {
  return ROLE_DEFINITIONS.find((role) => role.key === key);
}
function storedRole(key, permissions, over = {}) {
  const d = definitionFor(key);
  return { key, name: d.name, permissions, mfaRequired: d.mfaRequired, ...over };
}
function silentLogger() {
  const entries = { warn: [], error: [], log: [] };
  return {
    entries,
    warn: (m) => entries.warn.push(m),
    error: (m) => entries.error.push(m),
    log: (m) => entries.log.push(m),
  };
}

afterEach(() => overrideGrantSetsForTests(null));

// --- Pure: detectRoleDrift / approvedGrantSetMatch --------------------------

test('stored department roles exactly equal to v2 approved for the verified environment are not drift', () => {
  overrideGrantSetsForTests(table());
  const stored = [
    storedRole('finance_admin', FINANCE_V2),
    storedRole('marketing_admin', [...MARKETING_V2].reverse()), // order is irrelevant
    storedRole('hr_admin', HR_V2),
    storedRole('blog_editor', BLOG_V2),
  ];
  assert.deepEqual(detectRoleDrift(ROLE_DEFINITIONS, stored, { environment: 'local' }), []);
  assert.equal(approvedGrantSetMatch('finance_admin', FINANCE_V2, 'local').version, 2);
});

test('no verified environment fails closed: v2 permissions are still privilege-expanding drift', () => {
  overrideGrantSetsForTests(table());
  const drift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('finance_admin', FINANCE_V2)]);
  assert.equal(drift.length, 1);
  assert.equal(drift[0].privilegeExpanding, true);
  assert.equal(approvedGrantSetMatch('finance_admin', FINANCE_V2, null), null);
  // Explicit null behaves the same as the default.
  assert.equal(detectRoleDrift(ROLE_DEFINITIONS, [storedRole('finance_admin', FINANCE_V2)], { environment: null })[0].privilegeExpanding, true);
});

test('a grant set approved only for another environment is still flagged', () => {
  overrideGrantSetsForTests(table({ v2Environments: ['staging'] }));
  const drift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('hr_admin', HR_V2)], { environment: 'local' });
  assert.equal(drift.length, 1);
  assert.equal(drift[0].privilegeExpanding, true);

  overrideGrantSetsForTests(table());
  const marketingV3 = [...DEPARTMENT_GRANT_SETS.marketing_admin[2].permissions];
  const v3Drift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('marketing_admin', marketingV3)], { environment: 'local' });
  assert.equal(v3Drift[0].privilegeExpanding, true, 'marketing v3 is approved for staging only');
});

test('a proposed (unapproved) grant set is flagged even with a verified environment', () => {
  overrideGrantSetsForTests(table());
  const financeV3 = [...DEPARTMENT_GRANT_SETS.finance_admin[2].permissions];
  const drift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('finance_admin', financeV3)], { environment: 'local' });
  assert.equal(drift[0].privilegeExpanding, true);
});

test('an approved set plus one unknown or excessive permission is flagged', () => {
  overrideGrantSetsForTests(table());
  for (const extra of ['unknown:permission', 'donations:write', 'settings:write']) {
    const drift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('finance_admin', [...FINANCE_V2, extra])], { environment: 'local' });
    assert.equal(drift.length, 1, extra);
    assert.equal(drift[0].privilegeExpanding, true, extra);
    assert.ok(drift[0].extraPermissions.includes(extra), extra);
  }
});

test('wildcards are flagged, alone or added to an approved set', () => {
  overrideGrantSetsForTests(table());
  for (const permissions of [['*'], [...BLOG_V2, '*']]) {
    const drift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('blog_editor', permissions)], { environment: 'local' });
    assert.equal(drift[0].privilegeExpanding, true);
    assert.ok(drift[0].extraPermissions.includes('*'));
  }
});

test('duplicates or another role\'s approved set are not an exact match', () => {
  overrideGrantSetsForTests(table());
  const duplicated = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('hr_admin', [...HR_V2, HR_V2[1]])], { environment: 'local' });
  assert.equal(duplicated.length, 1, 'a duplicated entry is not the exact approved set');
  const crossRole = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('hr_admin', FINANCE_V2)], { environment: 'local' });
  assert.equal(crossRole[0].privilegeExpanding, true, 'finance v2 is not an approved set for hr_admin');
});

test('core roles are compared with their definitions only, whatever the environment', () => {
  overrideGrantSetsForTests(table());
  const [superAdmin, admin] = CORE_ROLE_DEFINITIONS;
  const adminDrift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('admin', [...admin.permissions, 'finance:dashboard'])], { environment: 'local' });
  assert.equal(adminDrift[0].privilegeExpanding, true);
  const adminWithFinanceV2 = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('admin', FINANCE_V2)], { environment: 'local' });
  assert.equal(adminWithFinanceV2.length, 1, 'a core role holding a department grant set is still a mismatch');
  assert.equal(approvedGrantSetMatch('admin', FINANCE_V2, 'local'), null);
  const superDrift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('super_admin', [...superAdmin.permissions], { mfaRequired: false })], { environment: 'local' });
  assert.equal(superDrift[0].privilegeExpanding, true, 'super_admin with MFA off is still flagged');
});

test('an approved permission set with MFA or name drift is still reported', () => {
  overrideGrantSetsForTests(table());
  const drift = detectRoleDrift(ROLE_DEFINITIONS, [storedRole('marketing_admin', MARKETING_V2, { name: 'Renamed' })], { environment: 'local' });
  assert.equal(drift.length, 1);
  assert.deepEqual(drift[0].extraPermissions, []);
  assert.deepEqual(drift[0].missingPermissions, []);
  assert.equal(drift[0].privilegeExpanding, false);
});

// --- provisionRoles against a disposable in-memory database ----------------

let mem;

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
});

async function insertDepartmentV2Roles() {
  await mongoose.connection.collection('roles').insertMany([
    storedRole('finance_admin', FINANCE_V2),
    storedRole('marketing_admin', MARKETING_V2),
    storedRole('hr_admin', HR_V2),
    storedRole('blog_editor', BLOG_V2),
  ]);
}

test('provisionRoles accepts approved v2 roles for the verified environment without modifying them', async () => {
  overrideGrantSetsForTests(table());
  await insertDepartmentV2Roles();
  const roles = mongoose.connection.collection('roles');
  const before = await roles.find({ key: { $in: ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor'] } }).sort({ key: 1 }).toArray();

  const logger = silentLogger();
  const report = await provisionRoles({ logger, environment: 'local' });

  assert.deepEqual(logger.entries.error, [], 'no SECURITY REVIEW REQUIRED for exactly approved sets');
  assert.deepEqual(report.drift, []);
  assert.deepEqual(report.approvedGrantSets.map((e) => `${e.key}:v${e.version}`), ['blog_editor:v2', 'finance_admin:v2', 'hr_admin:v2', 'marketing_admin:v2']);
  assert.equal(logger.entries.log.length, 4);
  const after = await roles.find({ key: { $in: ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor'] } }).sort({ key: 1 }).toArray();
  assert.deepEqual(after, before, 'stored roles are never mutated');
});

test('provisionRoles without a verified environment still reports SECURITY REVIEW REQUIRED and changes nothing', async () => {
  overrideGrantSetsForTests(table());
  await insertDepartmentV2Roles();
  const roles = mongoose.connection.collection('roles');
  const before = await roles.find({}).sort({ key: 1 }).toArray();

  const logger = silentLogger();
  const report = await provisionRoles({ logger });

  assert.equal(logger.entries.error.length, 4);
  for (const message of logger.entries.error) assert.match(message, /SECURITY REVIEW REQUIRED/);
  assert.deepEqual(report.approvedGrantSets, []);
  const after = await roles.find({ key: { $in: before.map((r) => r.key) } }).sort({ key: 1 }).toArray();
  assert.deepEqual(after, before);
});

// --- Startup ordering ------------------------------------------------------

test('server.js verifies the permission environment after connecting and passes it to role provisioning', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
  const connect = source.indexOf('await connectDb()');
  const verify = source.indexOf('verifyPermissionEnvironment({ connection: RoleModel.db })');
  const seed = source.indexOf('await seedRoles(');
  assert.ok(connect >= 0 && verify >= 0 && seed >= 0);
  assert.ok(connect < verify && verify < seed, 'expected order: connectDb -> verifyPermissionEnvironment -> seedRoles');
  assert.match(source, /seedRoles\(\{ environment: currentPermissionEnvironment\(\) \}\)/);
});
