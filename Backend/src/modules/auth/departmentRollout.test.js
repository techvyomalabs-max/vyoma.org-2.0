// SEC-001 production rollout control and the effective-permissions field of
// GET /auth/me. The real app against a throwaway in-memory MongoDB; the
// rollout state is switched per test through the process environment of
// this test file only.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { RoleModel } from './role.model.js';
import { UserModel } from './user.model.js';
import { signAccessToken } from './auth.service.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import {
  DEPARTMENT_ROLLOUT_ENV,
  departmentRolloutState,
  describeDepartmentRollout,
  sessionPermissions,
} from './departmentRollout.js';
import { setupTestEnv, teardownTestEnv, createTestUser, extractCookie, TEST_PASSWORD } from './authTestHelpers.js';

const DEPARTMENT_ROLES = { finance_admin: 'finance', marketing_admin: 'marketing', hr_admin: 'hr', blog_editor: 'blog' };
let env;

before(async () => {
  env = await setupTestEnv();
});
after(async () => {
  await teardownTestEnv(env);
});
afterEach(() => {
  delete process.env[DEPARTMENT_ROLLOUT_ENV];
});

const enable = () => { process.env[DEPARTMENT_ROLLOUT_ENV] = 'enabled'; };
const disable = () => { delete process.env[DEPARTMENT_ROLLOUT_ENV]; };

function request(method, path, { token, body, cookie } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${env.baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const login = (email, password = TEST_PASSWORD) => request('POST', '/api/v1/auth/login', { body: { email, password } });
async function sessionToken(user) {
  return signAccessToken(user, await RoleModel.findOne({ key: user.roleKey }));
}
const me = async (token) => {
  const res = await request('GET', '/api/v1/auth/me', { token });
  return { status: res.status, body: await res.json() };
};

// --- Configuration -----------------------------------------------------------------------------------

test('department access is inactive by default and for every value except "enabled"', () => {
  assert.equal(departmentRolloutState({}), 'disabled');
  for (const value of ['', 'true', 'ENABLED', 'yes', '1', 'disabled', ' enabled']) {
    assert.equal(departmentRolloutState({ [DEPARTMENT_ROLLOUT_ENV]: value }), 'disabled', JSON.stringify(value));
  }
  assert.equal(departmentRolloutState({ [DEPARTMENT_ROLLOUT_ENV]: 'enabled' }), 'enabled');
  assert.deepEqual(describeDepartmentRollout({ [DEPARTMENT_ROLLOUT_ENV]: 'yes' }), { state: 'disabled', configured: true, unrecognised: true });
  assert.deepEqual(describeDepartmentRollout({}), { state: 'disabled', configured: false, unrecognised: false });
});

test('session permissions: none for department roles while inactive; capped when enabled; core roles unchanged in both states', () => {
  const off = {};
  const on = { [DEPARTMENT_ROLLOUT_ENV]: 'enabled' };
  assert.deepEqual(sessionPermissions('finance_admin', ['finance:dashboard', '*'], off), []);
  assert.deepEqual(sessionPermissions('finance_admin', ['finance:dashboard', '*', 'donations:read'], on), ['finance:dashboard'], 'cap still applies; no v2/v3 grant');
  assert.deepEqual(sessionPermissions('admin', ['content:read', 'forms:read'], off), ['content:read', 'forms:read']);
  assert.deepEqual(sessionPermissions('super_admin', ['*'], off), ['*']);
});

// --- Disabled (default) ------------------------------------------------------------------------------

test('disabled: department accounts cannot sign in (after the password check), and wrong passwords look the same as for anyone else', async () => {
  disable();
  for (const roleKey of Object.keys(DEPARTMENT_ROLES)) {
    // eslint-disable-next-line no-await-in-loop
    const user = await createTestUser({ roleKey });
    // eslint-disable-next-line no-await-in-loop
    const res = await login(user.email);
    assert.equal(res.status, 403, roleKey);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await res.json()).code, 'DEPARTMENT_ACCESS_INACTIVE');
    assert.equal(extractCookie(res, 'vyoma_refresh'), null, 'no refresh cookie issued');
    // eslint-disable-next-line no-await-in-loop
    const wrong = await login(user.email, 'not-the-password');
    assert.equal(wrong.status, 401, 'a wrong password never reveals the account type');
  }
  assert.ok(await AuditLogModel.exists({ action: 'auth.department_access_inactive', 'details.stage': 'login' }));
});

test('disabled: a token issued while enabled, carrying permissions, is refused on every request; refresh is refused; the account is not modified', async () => {
  enable();
  const user = await createTestUser({ roleKey: 'finance_admin' });
  const res = await login(user.email);
  assert.equal(res.status, 200);
  const { accessToken } = (await res.json()).data;
  const cookie = extractCookie(res, 'vyoma_refresh');
  assert.equal((await me(accessToken)).status, 200);
  const before = await UserModel.findById(user._id).lean();

  disable();
  const forged = jwt.sign({ ...jwt.decode(accessToken), permissions: ['*'] }, (await import('../../config/env.js')).env.auth.accessTokenSecret);
  for (const token of [accessToken, forged]) {
    // eslint-disable-next-line no-await-in-loop
    const meRes = await me(token);
    assert.equal(meRes.status, 403);
    assert.equal(meRes.body.code, 'DEPARTMENT_ACCESS_INACTIVE');
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await request('GET', '/api/v1/admin/department-dashboards/finance', { token })).status, 403);
  }
  const refreshed = await request('POST', '/api/v1/auth/refresh', { cookie });
  assert.equal(refreshed.status, 403);
  const after = await UserModel.findById(user._id).lean();
  assert.equal(after.status, before.status);
  assert.equal(after.refreshTokenVersion, before.refreshTokenVersion, 'no account record change');
  assert.deepEqual(jwt.decode(await sessionToken(user)).permissions, [], 'tokens issued while inactive carry no permissions');
});

test('disabled: Super Admin and Admin sign-in, sessions, refresh and authorisation are unaffected', async () => {
  disable();
  const admin = await createTestUser({ roleKey: 'admin' });
  const res = await login(admin.email);
  assert.equal(res.status, 200);
  const { accessToken } = (await res.json()).data;
  const cookie = extractCookie(res, 'vyoma_refresh');
  assert.equal((await request('GET', '/api/v1/admin/forms', { token: accessToken })).status, 200);
  assert.equal((await request('POST', '/api/v1/auth/refresh', { cookie })).status, 200);
  const superAdmin = await createTestUser({ roleKey: 'super_admin' });
  const superToken = await sessionToken(superAdmin);
  assert.equal((await request('GET', '/api/v1/admin/users', { token: superToken })).status, 200);
  assert.equal((await me(superToken)).status, 200);
  // Super Admin MFA requirement unchanged: password login still requires enrolment.
  const superLogin = await (await login(superAdmin.email)).json();
  assert.equal(superLogin.data.mfaEnrollmentRequired, true);
});

// --- Enabled (isolated test configuration) ------------------------------------------------------------

test('enabled: department accounts sign in with dashboard-only permissions and can open only their own dashboard', async () => {
  enable();
  for (const [roleKey, department] of Object.entries(DEPARTMENT_ROLES)) {
    // eslint-disable-next-line no-await-in-loop
    const user = await createTestUser({ roleKey });
    // eslint-disable-next-line no-await-in-loop
    const res = await login(user.email);
    assert.equal(res.status, 200, roleKey);
    // eslint-disable-next-line no-await-in-loop
    const { accessToken } = (await res.json()).data;
    assert.deepEqual(jwt.decode(accessToken).permissions, [`${department}:dashboard`]);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await request('GET', `/api/v1/admin/department-dashboards/${department}`, { token: accessToken })).status, 200);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await request('GET', '/api/v1/admin/donations', { token: accessToken })).status, 403);
  }
});

// --- GET /auth/me effective permissions --------------------------------------------------------------

test('/auth/me returns the existing fields plus effective permissions -- capped, never the raw stored role', async () => {
  enable();
  const user = await createTestUser({ roleKey: 'hr_admin' });
  const original = await RoleModel.findOne({ key: 'hr_admin' }).lean();
  try {
    await RoleModel.updateOne({ key: 'hr_admin' }, { $set: { permissions: ['hr:dashboard', '*', 'forms:read', 'users:write'] } });
    const res = await me(await sessionToken(user));
    assert.equal(res.status, 200);
    const data = res.body.data;
    for (const field of ['id', 'name', 'email', 'roleKey', 'mfaEnabled']) assert.ok(field in data, `existing field ${field} preserved`);
    assert.equal(data.department, 'hr');
    assert.deepEqual(data.permissions, ['hr:dashboard'], 'stored escalation never exposed or honoured');
  } finally {
    await RoleModel.updateOne({ key: 'hr_admin' }, { $set: { permissions: original.permissions } });
  }
  const admin = await createTestUser({ roleKey: 'admin' });
  const adminMe = await me(await sessionToken(admin));
  const adminRole = await RoleModel.findOne({ key: 'admin' }).lean();
  assert.deepEqual(adminMe.body.data.permissions, [...adminRole.permissions].sort(), 'Admin permissions unchanged');
  assert.equal(adminMe.body.data.department, null);
  const superAdmin = await createTestUser({ roleKey: 'super_admin' });
  assert.deepEqual((await me(await sessionToken(superAdmin))).body.data.permissions, ['*']);
});

test('/auth/me refuses disabled accounts', async () => {
  const admin = await createTestUser({ roleKey: 'admin' });
  const token = await sessionToken(admin);
  await UserModel.updateOne({ _id: admin._id }, { $set: { status: 'disabled' } });
  assert.equal((await me(token)).status, 401);
});
