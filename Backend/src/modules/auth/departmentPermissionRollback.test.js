// Department permission activation and rollback through the real app:
// environment isolation (local approvals never widen a non-local or
// unverified server), escalation attempts, rollback of stored permissions,
// rollback by reverting the approval, existing sessions after rollback, and
// Super Admin / Sub Admin regression. A throwaway, named in-memory MongoDB
// owned by this file; the grant-set table with Finance, Marketing and HR v2
// approved for "local" exists only in this test.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../../app.js';
import { seedRoles } from '../../../scripts/bootstrapAuth.js';
import { RoleModel } from './role.model.js';
import { UserModel } from './user.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { hashPassword, signAccessToken } from './auth.service.js';
import { DEPARTMENT_GRANT_SETS, findGrantSet, overrideGrantSetsForTests, validateGrantSets } from './departmentPermissionGrants.js';
import { verifyPermissionEnvironment, resetPermissionEnvironmentForTests } from './departmentPermissionEnvironment.js';
import { activateGrantSet } from '../../../scripts/activateDepartmentPermissions.js';
import { deactivateGrantSet, DeactivationRefusedError } from '../../../scripts/deactivateDepartmentPermissions.js';

const PASSWORD = 'RollbackTestPassw0rd!';
const DB_NAME = 'vyoma_permission_rollback_test';
const VARS = ['MONGODB_URI', 'DEPARTMENT_PERMISSION_ENVIRONMENT', 'DEPARTMENT_ADMIN_ROLLOUT', 'NODE_ENV', 'ANALYTICS_LIVE', 'ANALYTICS_SCHEDULED_REPORTS'];
const saved = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));

// The change a later local approval would make: Finance, Marketing and HR v2
// approved for "local" only. Everything else (v3, Marketing v4 analytics,
// Blog v2) stays proposed.
const LOCAL_V2 = Object.fromEntries(Object.entries(DEPARTMENT_GRANT_SETS).map(([roleKey, sets]) => [
  roleKey,
  sets.map((s) => (['finance_admin', 'marketing_admin', 'hr_admin'].includes(roleKey) && s.version === 2 ? { ...s, status: 'approved', approvedEnvironments: ['local'] } : s)),
]));
const V1 = (roleKey) => findGrantSet(roleKey, 1).permissions;
const V2 = (roleKey) => findGrantSet(roleKey, 2).permissions;
const sorted = (a) => [...a].sort();

let mem;
let server;
let baseUrl;
let uri;
const users = {};

function configureLocal() {
  process.env.MONGODB_URI = uri;
  process.env.DEPARTMENT_PERMISSION_ENVIRONMENT = 'local';
  process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';
  delete process.env.NODE_ENV;
  delete process.env.ANALYTICS_LIVE;
  delete process.env.ANALYTICS_SCHEDULED_REPORTS;
  assert.equal(verifyPermissionEnvironment({ connection: mongoose.connection }).environment, 'local');
}

before(async () => {
  mem = await MongoMemoryServer.create();
  uri = mem.getUri(DB_NAME);
  await mongoose.connect(uri);
  assert.equal(mongoose.connection.name, DB_NAME, 'isolated test database only');
  const app = createApp();
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

// Cleanup must always run, even after a failed assertion left a test's
// environment changed (for example NODE_ENV=production): restore the
// environment first, then release the server and database.
after(async () => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    overrideGrantSetsForTests(null);
  } finally {
    resetPermissionEnvironmentForTests();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mem.stop();
  }
});

beforeEach(async () => {
  delete process.env.NODE_ENV; // never start a test from a previous test's production setting
  await mongoose.connection.dropDatabase();
  await RoleModel.createIndexes();
  await seedRoles({ logger: { log() {}, warn() {}, error() {} } });
  for (const roleKey of ['super_admin', 'admin', 'finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']) {
    // eslint-disable-next-line no-await-in-loop
    users[roleKey] = await UserModel.create({ name: roleKey, email: `${roleKey}@rollback.example.test`, passwordHash: await hashPassword(PASSWORD), roleKey, status: 'active' });
  }
  overrideGrantSetsForTests(LOCAL_V2);
  configureLocal();
});

async function call(method, path, { token, cookie, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null), res };
}
const tokenFor = async (roleKey) => signAccessToken(users[roleKey], await RoleModel.findOne({ key: roleKey }).lean());
const tokenPermissions = (token) => jwt.decode(token).permissions;
const mePermissions = async (token) => (await call('GET', '/api/v1/auth/me', { token })).body?.data?.permissions;
const activate = (roleKey, version = 2, extra = {}) => activateGrantSet({ roleKey, version, confirm: true, grantSets: LOCAL_V2, ...extra });
const deactivate = (roleKey, toVersion = 1, extra = {}) => deactivateGrantSet({ roleKey, toVersion, confirm: true, grantSets: LOCAL_V2, ...extra });
const rawRole = (key) => mongoose.connection.collection('roles').findOne({ key });
const refusedWith = (pattern) => (err) => err instanceof DeactivationRefusedError && pattern.test(err.message);

async function login(roleKey) {
  const res = await call('POST', '/api/v1/auth/login', { body: { email: users[roleKey].email, password: PASSWORD } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const setCookie = res.res.headers.getSetCookie().find((c) => c.startsWith('vyoma_refresh='));
  return { token: res.body.data.accessToken, cookie: setCookie.split(';')[0] };
}

test('verified local: an activated, locally approved v2 applies to login, token refresh and every authenticated request', async () => {
  assert.equal((await activate('finance_admin')).written, true);
  const { token, cookie } = await login('finance_admin');
  assert.deepEqual(sorted(tokenPermissions(token)), sorted(V2('finance_admin')), 'login');
  assert.deepEqual(sorted(await mePermissions(token)), sorted(V2('finance_admin')), 'request');
  assert.equal((await call('GET', '/api/v1/admin/donations', { token })).status, 200);
  const refreshed = await call('POST', '/api/v1/auth/refresh', { cookie });
  assert.equal(refreshed.status, 200);
  assert.deepEqual(sorted(tokenPermissions(refreshed.body.data.accessToken)), sorted(V2('finance_admin')), 'refresh');
});

test('local approvals never expand permissions on a server that is not a verified local environment', async () => {
  await activate('finance_admin');
  const localToken = await tokenFor('finance_admin');
  assert.equal((await call('GET', '/api/v1/admin/donations', { token: localToken })).status, 200);
  const variants = [
    ['environment variable missing', () => delete process.env.DEPARTMENT_PERMISSION_ENVIRONMENT],
    ['invalid value', () => { process.env.DEPARTMENT_PERMISSION_ENVIRONMENT = 'LOCAL'; }],
    ['production value', () => { process.env.DEPARTMENT_PERMISSION_ENVIRONMENT = 'production'; }],
    ['production runtime', () => { process.env.NODE_ENV = 'production'; }],
    ['remote database configured', () => { process.env.MONGODB_URI = 'mongodb+srv://vyoma-test-cluster.ctnt2ww.mongodb.net/vyoma_2_0_test'; }],
    ['a different local database configured', () => { process.env.MONGODB_URI = uri.replace(DB_NAME, 'another_local_db'); }],
    ['never verified', () => resetPermissionEnvironmentForTests()],
    ['live connection does not match', () => verifyPermissionEnvironment({ connection: { host: '127.0.0.1', port: 1, name: DB_NAME } })],
  ];
  for (const [label, apply] of variants) {
    configureLocal();
    apply();
    try {
      // eslint-disable-next-line no-await-in-loop
      const fresh = await tokenFor('finance_admin');
      assert.deepEqual(tokenPermissions(fresh), V1('finance_admin'), `${label}: new session`);
      // eslint-disable-next-line no-await-in-loop
      assert.deepEqual(await mePermissions(localToken), V1('finance_admin'), `${label}: existing session`);
      // eslint-disable-next-line no-await-in-loop
      assert.equal((await call('GET', '/api/v1/admin/donations', { token: localToken })).status, 403, `${label}: request`);
    } finally {
      configureLocal();
    }
  }
  configureLocal();
  assert.equal((await call('GET', '/api/v1/admin/donations', { token: localToken })).status, 200, 'restored once the local environment is verified again');
});

test('escalation: stored permissions outside the approved set are never granted, whatever is written to the role record', async () => {
  await mongoose.connection.collection('roles').updateOne({ key: 'finance_admin' }, {
    $set: { permissions: [...V2('finance_admin'), 'donations:export', 'receipts:download', 'users:write', '*', 'analytics:read', 'forms:hr:read', 'settings:write'] },
  });
  const token = await tokenFor('finance_admin');
  assert.deepEqual(sorted(await mePermissions(token)), sorted(V2('finance_admin')));
  assert.equal((await call('GET', '/api/v1/admin/exports/donations?from=2026-01-01&to=2026-01-31', { token })).status, 403);
  assert.equal((await call('GET', '/api/v1/admin/users', { token })).status, 403);
  assert.equal((await call('GET', '/api/v1/admin/analytics/status', { token })).status, 403);
});

test('Google Analytics stays inactive: never in any cap, and approving it invalidates the table so every department falls back to its dashboard', async () => {
  await mongoose.connection.collection('roles').updateOne({ key: 'marketing_admin' }, {
    $set: { permissions: [...findGrantSet('marketing_admin', 4).permissions] },
  });
  const token = await tokenFor('marketing_admin');
  const perms = await mePermissions(token);
  assert.deepEqual(sorted(perms), sorted(V2('marketing_admin')));
  assert.ok(!perms.some((p) => p.startsWith('analytics:')));
  assert.equal((await call('GET', '/api/v1/admin/analytics/status', { token })).status, 403);
  assert.equal(process.env.ANALYTICS_LIVE, undefined);

  const approvingAnalytics = Object.fromEntries(Object.entries(LOCAL_V2).map(([k, sets]) => [k, sets.map((s) => (k === 'marketing_admin' && s.version > 2 ? { ...s, status: 'approved', approvedEnvironments: ['local'] } : s))]));
  assert.match(validateGrantSets(approvingAnalytics).join('\n'), /analytics:read" cannot be approved yet/);
  const errors = [];
  const original = console.error;
  console.error = (m) => errors.push(String(m));
  try {
    overrideGrantSetsForTests(approvingAnalytics);
    assert.deepEqual(await mePermissions(token), V1('marketing_admin'), 'an invalid table fails closed');
    await activate('finance_admin').catch(() => {});
    assert.deepEqual(tokenPermissions(await tokenFor('finance_admin')), V1('finance_admin'), 'for every department');
  } finally {
    console.error = original;
    overrideGrantSetsForTests(LOCAL_V2);
  }
  assert.ok(errors.some((m) => /grant-set table is invalid/.test(m)));
  await assert.rejects(() => activateGrantSet({ roleKey: 'marketing_admin', version: 4, confirm: true, grantSets: approvingAnalytics }), /Grant-set table is invalid/);
});

test('rollback of stored permissions: dry run first, then an exact, audited, idempotent change; existing sessions lose access on their next request', async () => {
  await activate('finance_admin');
  const { token, cookie } = await login('finance_admin');
  assert.equal((await call('GET', '/api/v1/admin/donations', { token })).status, 200);

  const before = await rawRole('finance_admin');
  const dry = await deactivateGrantSet({ roleKey: 'finance_admin', toVersion: 1, grantSets: LOCAL_V2 });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.written, false);
  assert.deepEqual(dry.toRemove, sorted(V2('finance_admin').filter((p) => p !== 'finance:dashboard')));
  assert.deepEqual(await rawRole('finance_admin'), before, 'the dry run writes nothing');

  const done = await deactivate('finance_admin');
  assert.equal(done.written, true);
  assert.equal(done.fromVersion, 2);
  assert.deepEqual((await rawRole('finance_admin')).permissions, V1('finance_admin'));
  const audit = await AuditLogModel.findOne({ action: 'roles.permissions_deactivated' }).lean();
  assert.deepEqual(audit.details, { roleKey: 'finance_admin', fromVersion: 2, toVersion: 1, removed: dry.toRemove, environment: 'local' });

  assert.equal((await call('GET', '/api/v1/admin/donations', { token })).status, 403, 'the existing session loses access on its next request');
  assert.deepEqual(await mePermissions(token), V1('finance_admin'));
  const refreshed = await call('POST', '/api/v1/auth/refresh', { cookie });
  assert.deepEqual(tokenPermissions(refreshed.body.data.accessToken), V1('finance_admin'), 'refresh issues the reduced set');

  const again = await deactivate('finance_admin');
  assert.equal(again.action, 'noop');
  assert.equal(await AuditLogModel.countDocuments({ action: 'roles.permissions_deactivated' }), 1, 'a no-op is not audited as a change');
  assert.equal((await activate('finance_admin')).written, true, 'activation works again after a rollback');
});

test('rollback by reverting the approval or switching the rollout off takes effect on the next request without touching the database', async () => {
  await activate('finance_admin');
  const token = await tokenFor('finance_admin');
  assert.equal((await call('GET', '/api/v1/admin/donations', { token })).status, 200);
  overrideGrantSetsForTests(DEPARTMENT_GRANT_SETS); // the approval reverted in code
  assert.equal((await call('GET', '/api/v1/admin/donations', { token })).status, 403);
  assert.deepEqual(await mePermissions(token), V1('finance_admin'));
  assert.deepEqual(sorted((await rawRole('finance_admin')).permissions), sorted(V2('finance_admin')), 'stored record unchanged');
  overrideGrantSetsForTests(LOCAL_V2);
  delete process.env.DEPARTMENT_ADMIN_ROLLOUT;
  const res = await call('GET', '/api/v1/admin/donations', { token });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'DEPARTMENT_ACCESS_INACTIVE');
});

test('Finance, Marketing and HR v2 each open their own department endpoints locally and lose them after rollback', async () => {
  const checks = { finance_admin: '/api/v1/admin/donations', marketing_admin: '/api/v1/admin/settings', hr_admin: '/api/v1/admin/forms' };
  for (const [roleKey, path] of Object.entries(checks)) {
    // eslint-disable-next-line no-await-in-loop
    const token = await tokenFor(roleKey);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call('GET', path, { token })).status, 403, `${roleKey} before activation`);
    // eslint-disable-next-line no-await-in-loop
    await activate(roleKey);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call('GET', path, { token })).status, 200, `${roleKey} after activation`);
    // eslint-disable-next-line no-await-in-loop
    await deactivate(roleKey);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call('GET', path, { token })).status, 403, `${roleKey} after rollback`);
  }
  const blogToken = await tokenFor('blog_editor');
  await assert.rejects(() => activate('blog_editor'), /not approved/, 'Blog v2 is not approved');
  assert.deepEqual(await mePermissions(blogToken), V1('blog_editor'));
});

test('activation refuses any environment that is not verified as local, before reading or writing anything', async () => {
  const before = await rawRole('finance_admin');
  const attempts = [
    ['never verified', () => resetPermissionEnvironmentForTests()],
    ['environment variable missing', () => delete process.env.DEPARTMENT_PERMISSION_ENVIRONMENT],
    ['production runtime', () => { process.env.NODE_ENV = 'production'; }],
    ['remote database configured', () => { process.env.MONGODB_URI = 'mongodb+srv://vyoma-test-cluster.ctnt2ww.mongodb.net/vyoma_2_0_test'; }],
  ];
  for (const [label, apply] of attempts) {
    configureLocal();
    apply();
    try {
      // eslint-disable-next-line no-await-in-loop
      await assert.rejects(() => activate('finance_admin'), /not verified as "local"/, label);
    } finally {
      configureLocal();
    }
  }
  assert.deepEqual(await rawRole('finance_admin'), before, 'nothing was written');
  assert.equal(await AuditLogModel.countDocuments({ action: 'roles.permissions_activated' }), 0);
});

test('deactivation refuses unverified environments, core roles, unknown targets and any stored state that is not exactly a known grant set', async () => {
  await activate('finance_admin');
  const setFinance = (permissions) => mongoose.connection.collection('roles').updateOne({ key: 'finance_admin' }, { $set: { permissions } });
  const v2 = V2('finance_admin');

  resetPermissionEnvironmentForTests();
  await assert.rejects(() => deactivate('finance_admin'), refusedWith(/not verified as "local"/));
  configureLocal();

  for (const roleKey of ['super_admin', 'admin', 'no_such_role', '__proto__']) {
    // eslint-disable-next-line no-await-in-loop
    await assert.rejects(() => deactivate(roleKey), refusedWith(/not a department role/), roleKey);
  }
  await assert.rejects(() => deactivate('finance_admin', 9), refusedWith(/no grant set v9/));
  await assert.rejects(() => deactivate('finance_admin', 3), refusedWith(/not the baseline or approved/), 'a proposed target');

  const cases = [
    ['an extra permission', [...v2, 'donations:export']],
    ['a missing permission', v2.slice(0, -1)],
    ['a duplicate in place of a permission', [...v2.slice(0, -1), v2[0]]],
    ['same size, different member (the old partial check accepted this)', ['finance:dashboard', 'donations:read', ...v2.slice(2, -1), 'forms:hr:read']],
  ];
  for (const [label, permissions] of cases) {
    // eslint-disable-next-line no-await-in-loop
    await setFinance(permissions);
    // eslint-disable-next-line no-await-in-loop
    await assert.rejects(() => deactivate('finance_admin'), refusedWith(/not exactly any grant set above v1/), label);
    // eslint-disable-next-line no-await-in-loop
    assert.deepEqual((await rawRole('finance_admin')).permissions, permissions, `${label}: unchanged`);
  }
  await setFinance([...v2, '*']);
  await assert.rejects(() => deactivate('finance_admin'), refusedWith(/wildcard or malformed/));
  await setFinance([...v2.slice(0, -1), 7]);
  await assert.rejects(() => deactivate('finance_admin'), refusedWith(/wildcard or malformed/));
  await setFinance(v2);
  await mongoose.connection.collection('roles').updateOne({ key: 'finance_admin' }, { $set: { mfaRequired: true } });
  await assert.rejects(() => deactivate('finance_admin'), refusedWith(/name or mfaRequired/));
});

test('concurrent rollbacks write exactly once and leave exactly the dashboard baseline', async () => {
  await activate('hr_admin');
  const outcomes = await Promise.allSettled(Array.from({ length: 5 }, () => deactivate('hr_admin')));
  const written = outcomes.filter((o) => o.status === 'fulfilled' && o.value.written).length;
  assert.equal(written, 1);
  for (const o of outcomes) if (o.status === 'rejected') assert.ok(o.reason instanceof DeactivationRefusedError);
  assert.deepEqual((await rawRole('hr_admin')).permissions, V1('hr_admin'));
  assert.equal(await AuditLogModel.countDocuments({ action: 'roles.permissions_deactivated' }), 1);
});

test('Super Admin and Sub Admin are unaffected: same records, same sessions and the same access throughout activation and rollback', async () => {
  const core = async () => Promise.all(['super_admin', 'admin'].map(rawRole));
  const before = await core();
  const superToken = await tokenFor('super_admin');
  const adminToken = await tokenFor('admin');
  const check = async (label) => {
    assert.deepEqual(await mePermissions(superToken), ['*'], label);
    assert.deepEqual(sorted(await mePermissions(adminToken)), sorted(before[1].permissions), label);
    assert.equal((await call('GET', '/api/v1/admin/users', { token: superToken })).status, 200, label);
    assert.equal((await call('GET', '/api/v1/admin/users', { token: adminToken })).status, 403, label);
    assert.equal((await call('GET', '/api/v1/admin/donations', { token: adminToken })).status, 200, label);
  };
  await check('baseline');
  for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin']) {
    // eslint-disable-next-line no-await-in-loop
    await activate(roleKey);
  }
  await check('after activation');
  for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin']) {
    // eslint-disable-next-line no-await-in-loop
    await deactivate(roleKey);
  }
  delete process.env.DEPARTMENT_PERMISSION_ENVIRONMENT;
  await check('after rollback and with no permission environment');
  assert.deepEqual(await core(), before, 'core role records are byte-identical');
  await assert.rejects(() => activateGrantSet({ roleKey: 'admin', version: 2, confirm: true, grantSets: LOCAL_V2, verifiedEnvironment: 'local' }), /not a department role/);
});
