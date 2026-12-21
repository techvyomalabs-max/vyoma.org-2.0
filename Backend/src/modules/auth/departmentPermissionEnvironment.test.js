// Environment-aware department permission cap: configuration rules,
// verification against the live connection, fail-closed behaviour, exact
// permission-set comparison and grant-set validation. Pure (no database).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  declaredPermissionEnvironment, verifyPermissionEnvironment, currentPermissionEnvironment, describePermissionEnvironment,
  resetPermissionEnvironmentForTests, assertLocalDatabaseTarget, PERMISSION_ENVIRONMENT_VARIABLE,
} from './departmentPermissionEnvironment.js';
import {
  DEPARTMENT_GRANT_SETS, DEPARTMENT_PERMISSION_CATALOGUE, approvedPermissionsFor, highestApprovedGrantSet, isExactPermissionSet,
  isGrantSetApprovedFor, validateGrantSets, findGrantSet,
} from './departmentPermissionGrants.js';

const LOCAL_URI = 'mongodb://127.0.0.1:27017/vyoma_admin_analytics_dev';
const local = (over = {}) => ({ [PERMISSION_ENVIRONMENT_VARIABLE]: 'local', MONGODB_URI: LOCAL_URI, NODE_ENV: 'development', ...over });
const conn = (over = {}) => ({ host: '127.0.0.1', port: 27017, name: 'vyoma_admin_analytics_dev', ...over });

afterEach(() => resetPermissionEnvironmentForTests());

// The real table with Finance, Marketing and HR v2 approved for local only:
// the exact change a later local approval would make.
export function withLocalV2Approved(table = DEPARTMENT_GRANT_SETS, roles = ['finance_admin', 'marketing_admin', 'hr_admin']) {
  return Object.fromEntries(Object.entries(table).map(([roleKey, sets]) => [
    roleKey,
    sets.map((s) => (roles.includes(roleKey) && s.version === 2 ? { ...s, status: 'approved', approvedEnvironments: ['local'] } : s)),
  ]));
}

test('missing, empty, unknown or production configuration declares no environment', () => {
  assert.equal(declaredPermissionEnvironment({}).problem, 'not-set');
  assert.equal(declaredPermissionEnvironment(local({ [PERMISSION_ENVIRONMENT_VARIABLE]: '' })).problem, 'not-set');
  for (const value of ['LOCAL', ' local', 'local ', 'production', 'staging', 'development', 'true', '*']) {
    assert.equal(declaredPermissionEnvironment(local({ [PERMISSION_ENVIRONMENT_VARIABLE]: value })).problem, 'invalid-value', JSON.stringify(value));
  }
  assert.equal(declaredPermissionEnvironment(local({ NODE_ENV: 'production' })).problem, 'production-runtime');
});

test('local requires a single local mongodb:// host with a named, non-protected database', () => {
  assert.deepEqual(declaredPermissionEnvironment(local()), { environment: 'local', target: { host: '127.0.0.1', port: 27017, dbName: 'vyoma_admin_analytics_dev' }, problem: null });
  for (const uri of [
    undefined, '', 'not a uri',
    'mongodb+srv://vyoma-test-cluster.ctnt2ww.mongodb.net/vyoma_2_0_test',
    'mongodb://vyoma-test-cluster.ctnt2ww.mongodb.net:27017/vyoma_2_0_test',
    'mongodb://10.0.0.5:27017/vyoma',
    'mongodb://127.0.0.1:27017,10.0.0.5:27017/vyoma',
    'mongodb://127.0.0.1:27017/',
    'mongodb://127.0.0.1:27017/vyoma_migration_dryrun',
    'mongodb://127.0.0.1:27017/Vyoma_Migration_Dryrun',
  ]) {
    assert.equal(declaredPermissionEnvironment(local({ MONGODB_URI: uri })).problem, 'not-a-local-database', String(uri));
  }
  assert.equal(assertLocalDatabaseTarget('mongodb://[::1]:27018/vyoma_local').host, '::1');
});

test('the environment is verified only when the live connection matches the declared target exactly', () => {
  assert.deepEqual(verifyPermissionEnvironment({ connection: conn(), source: local() }), { environment: 'local', problem: null });
  assert.equal(currentPermissionEnvironment(local()), 'local');
  for (const mismatch of [conn({ host: 'cluster0.example.net' }), conn({ name: 'vyoma_2_0_test' }), conn({ port: 27018 }), null]) {
    assert.equal(verifyPermissionEnvironment({ connection: mismatch, source: local() }).problem, 'connection-mismatch');
    assert.equal(currentPermissionEnvironment(local()), null, 'a failed verification clears the previous one');
  }
  assert.equal(verifyPermissionEnvironment({ connection: conn(), source: {} }).environment, null);
});

test('after verification, any change of configuration fails closed immediately', () => {
  verifyPermissionEnvironment({ connection: conn(), source: local() });
  assert.equal(currentPermissionEnvironment(local()), 'local');
  assert.equal(currentPermissionEnvironment({}), null, 'variable removed');
  assert.equal(currentPermissionEnvironment(local({ [PERMISSION_ENVIRONMENT_VARIABLE]: 'production' })), null);
  assert.equal(currentPermissionEnvironment(local({ NODE_ENV: 'production' })), null);
  assert.equal(currentPermissionEnvironment(local({ MONGODB_URI: 'mongodb://127.0.0.1:27017/another_local_db' })), null, 'a different database than the one verified');
  assert.equal(currentPermissionEnvironment(local({ MONGODB_URI: 'mongodb+srv://vyoma-test-cluster.ctnt2ww.mongodb.net/vyoma_2_0_test' })), null);
  assert.match(describePermissionEnvironment(local()), /local \(verified 127\.0\.0\.1:27017\/vyoma_admin_analytics_dev\)/);
  assert.match(describePermissionEnvironment({}), /none \(not-set\); dashboard-only permission cap/);
  resetPermissionEnvironmentForTests();
  assert.equal(currentPermissionEnvironment(local()), null, 'declared but never verified');
  assert.match(describePermissionEnvironment(local()), /none \(not verified\)/);
});

test('local approvals never widen the cap without a verified local environment', () => {
  const table = withLocalV2Approved();
  assert.deepEqual(validateGrantSets(table), [], 'Finance, Marketing and HR v2 can be approved for local as they stand');
  for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin']) {
    const v1 = findGrantSet(roleKey, 1, table).permissions;
    const v2 = findGrantSet(roleKey, 2, table).permissions;
    assert.deepEqual(approvedPermissionsFor(roleKey, null, table), v1, `${roleKey}: no environment`);
    assert.deepEqual(approvedPermissionsFor(roleKey, 'production', table), v1, `${roleKey}: production`);
    assert.deepEqual(approvedPermissionsFor(roleKey, 'staging', table), v1, `${roleKey}: unknown environment`);
    assert.deepEqual(approvedPermissionsFor(roleKey, 'local', table), v2, `${roleKey}: verified local`);
  }
  assert.deepEqual(approvedPermissionsFor('blog_editor', 'local', table), ['blog:dashboard'], 'Blog v2 is not approved');
  assert.equal(highestApprovedGrantSet('admin', 'local', table), null, 'core roles have no grant sets');
  assert.equal(isGrantSetApprovedFor({ version: 2, status: 'approved', approvedEnvironments: ['local'] }, null), false);
  assert.equal(isGrantSetApprovedFor({ version: 1, status: 'approved', approvedEnvironments: [] }, null), true, 'the baseline applies everywhere');
});

test('the real table approves nothing beyond the dashboard baseline in any environment', () => {
  assert.deepEqual(validateGrantSets(), []);
  for (const roleKey of Object.keys(DEPARTMENT_GRANT_SETS)) {
    for (const environment of [null, 'local', 'production']) {
      assert.equal(approvedPermissionsFor(roleKey, environment).length, 1, `${roleKey} ${environment}`);
    }
  }
});

test('incomplete and analytics permissions cannot be approved; Finance, Marketing and HR v2 are ready for local approval', () => {
  const blocked = Object.entries(DEPARTMENT_PERMISSION_CATALOGUE).filter(([, e]) => e.blockedReason).map(([p]) => p).sort();
  assert.deepEqual(blocked, [
    'analytics:export', 'analytics:read', 'analytics:schedules:manage', 'donation-schemes:manage',
    'hr-records:documents:read', 'hr-records:documents:upload', 'hr-records:read', 'hr-records:write',
  ]);
  for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin']) {
    assert.ok(!findGrantSet(roleKey, 2).permissions.some((p) => blocked.includes(p)), `${roleKey} v2 holds no blocked permission`);
  }
  const approve = (roleKey, version) => withLocalV2Approved(
    Object.fromEntries(Object.entries(DEPARTMENT_GRANT_SETS).map(([k, sets]) => [k, sets.map((s) => (k === roleKey && s.version <= version && s.version > 1 ? { ...s, status: 'approved', approvedEnvironments: ['local'] } : s))])),
    []
  );
  assert.equal(validateGrantSets(approve('blog_editor', 2)).length, 0, 'Blog v2 is ready for a later local approval now that shared-image access is enforced');
  const financeV3 = validateGrantSets(approve('finance_admin', 3)).join('\n');
  assert.match(financeV3, /finance_admin v3: "donation-schemes:manage" cannot be approved yet/, 'Finance v3 stays blocked until scheme management exists');
  assert.doesNotMatch(financeV3, /receipts:resend/, 'receipt resend is enforced now');
  assert.match(validateGrantSets(approve('marketing_admin', 4)).join('\n'), /marketing_admin v4: "analytics:read" cannot be approved yet/);
  assert.equal(validateGrantSets(approve('marketing_admin', 3)).length, 0, 'Marketing v3 (no analytics) could be approved separately later');
  assert.equal(validateGrantSets(approve('hr_admin', 3)).length, 0, 'HR v3 (no employee records) could be approved separately later');
  assert.match(validateGrantSets(approve('hr_admin', 4)).join('\n'), /hr_admin v4: "hr-records:read" cannot be approved yet/, 'employee records stay blocked');
});

test('validation refuses approvals without environments, unknown environments and an unapproved baseline', () => {
  const g = (version, status, permissions, approvedEnvironments = []) => ({ version, status, permissions, prerequisites: [], approvedEnvironments });
  const problems = (sets) => validateGrantSets({ hr_admin: sets }).join('\n');
  assert.match(problems([g(1, 'approved', ['hr:dashboard']), g(2, 'approved', ['hr:dashboard', 'cms:hr:edit'])]), /must name the environments/);
  assert.match(problems([g(1, 'approved', ['hr:dashboard']), g(2, 'approved', ['hr:dashboard', 'cms:hr:edit'], ['production'])]), /unknown environment "production"/);
  assert.match(problems([g(1, 'proposed', ['hr:dashboard'])]), /the baseline must be approved/);
  assert.match(problems([g(1, 'approved', ['hr:dashboard']), { ...g(2, 'approved', ['hr:dashboard'], ['local']), approvedEnvironments: 'local' }]), /must be a list/);
});

test('exact permission-set comparison: same members, no duplicates, nothing malformed', () => {
  const v2 = findGrantSet('finance_admin', 2).permissions;
  assert.equal(isExactPermissionSet([...v2].reverse(), v2), true);
  assert.equal(isExactPermissionSet([...v2, 'donations:export'], v2), false, 'extra');
  assert.equal(isExactPermissionSet(v2.slice(1), v2), false, 'missing');
  assert.equal(isExactPermissionSet([...v2.slice(1), v2[1]], v2), false, 'duplicate in place of a missing permission');
  assert.equal(isExactPermissionSet(v2, [...v2.slice(1), v2[1]]), false, 'duplicates on the expected side');
  assert.equal(isExactPermissionSet([...v2.slice(0, 8), 'x:y'], v2), false, 'same size, different member');
  assert.equal(isExactPermissionSet(['finance:dashboard', 'donations:read', 'a', 'b', 'c', 'd', 'e', 'f', 'g'], v2), false, 'the old partial check would have accepted this');
  assert.equal(isExactPermissionSet([...v2.slice(0, 8), 7], v2), false, 'non-string');
  assert.equal(isExactPermissionSet(null, v2), false);
  assert.equal(isExactPermissionSet([], []), true);
});
