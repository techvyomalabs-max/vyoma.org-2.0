// Department administrator security hardening: permission cap across every
// token issuance path, stale/previously issued tokens, role changes, and
// the department MFA restriction -- plus evidence that Super Admin and
// Admin (Sub Admin) behaviour is unchanged.
//
// Runs the real app against a throwaway in-memory MongoDB (authTestHelpers).
// Role records modified here to simulate unexpected database edits are
// restored in `finally` blocks; no persistent database is ever touched.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { authenticator } from 'otplib';
import { RoleModel } from './role.model.js';
import { UserModel } from './user.model.js';
import { signAccessToken, signMfaEnrollmentToken } from './auth.service.js';
import { reportDepartmentMfaState } from './departmentAccess.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { env as appEnv } from '../../config/env.js';
import { seedRoles } from '../../../scripts/bootstrapAuth.js';
import { setupTestEnv, teardownTestEnv, createTestUser, extractCookie, TEST_PASSWORD } from './authTestHelpers.js';

// These tests exercise department sessions with department access ENABLED
// (SEC-001). The disabled default is covered by departmentRollout.test.js.
process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

const BASELINE_ADMIN_PERMISSIONS = [
  'content:read', 'content:write',
  'forms:read', 'forms:write',
  'donations:read', 'donations:write',
  'media:read', 'media:write',
  'redirects:read', 'redirects:write',
  'settings:read', 'settings:write',
  'blog:read', 'blog:write',
];

const FAKE_ID = '000000000000000000000000';
// User management, audit, donation, settings and media endpoints.
const SENSITIVE_ENDPOINTS = [
  ['GET', '/api/v1/admin/users'],
  ['POST', '/api/v1/admin/users'],
  ['PATCH', `/api/v1/admin/users/${FAKE_ID}/disable`],
  ['GET', '/api/v1/admin/audit-logs'],
  ['GET', '/api/v1/admin/donations'],
  ['GET', `/api/v1/admin/donations/${FAKE_ID}`],
  ['POST', `/api/v1/admin/donations/${FAKE_ID}/resend-receipt`],
  ['GET', '/api/v1/admin/donations/schemes'],
  ['GET', '/api/v1/admin/settings'],
  ['PUT', '/api/v1/admin/settings'],
  ['GET', '/api/v1/admin/media'],
  ['POST', '/api/v1/admin/media'],
  ['DELETE', `/api/v1/admin/media/${FAKE_ID}`],
];

let env;

before(async () => {
  env = await setupTestEnv();
});

after(async () => {
  await teardownTestEnv(env);
});

function request(method, path, { token, body, cookie } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${env.baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

function login(email, password = TEST_PASSWORD) {
  return request('POST', '/api/v1/auth/login', { body: { email, password } });
}

function tokenPermissions(accessToken) {
  return jwt.decode(accessToken).permissions;
}

async function sessionToken(user) {
  const role = await RoleModel.findOne({ key: user.roleKey });
  return signAccessToken(user, role);
}

// Runs the real requireAuth middleware directly to observe the effective
// req.user it builds (or the error it raises) for a given token.
function runRequireAuth(token) {
  const req = { get: (name) => (name.toLowerCase() === 'authorization' ? `Bearer ${token}` : undefined) };
  return new Promise((resolve) => {
    requireAuth(req, {}, (err) => resolve({ err, user: req.user }));
  });
}

async function assertAllForbidden(token, label) {
  for (const [method, path] of SENSITIVE_ENDPOINTS) {
    // eslint-disable-next-line no-await-in-loop
    const res = await request(method, path, { token, body: method === 'GET' || method === 'DELETE' ? undefined : {} });
    assert.equal(res.status, 403, `${label}: ${method} ${path} must be forbidden, got ${res.status}`);
  }
}

// Temporarily edits a stored role (simulating an unexpected database
// change) and always restores the original fields afterwards.
async function withStoredRole(key, changes, fn) {
  const original = await RoleModel.findOne({ key }).lean();
  try {
    await RoleModel.updateOne({ key }, { $set: changes });
    return await fn();
  } finally {
    await RoleModel.updateOne(
      { key },
      { $set: { permissions: original.permissions, mfaRequired: original.mfaRequired, name: original.name } }
    );
  }
}

async function rawUser(id) {
  return mongoose.connection.collection('users').findOne({ _id: id });
}

// --- Permission cap: issuance paths ----------------------------------------

test('login: extra permissions added to a department role in the database are never granted', async () => {
  await withStoredRole('blog_editor', { permissions: ['blog:dashboard', 'donations:read', 'users:write', 'media:write', 'settings:read', 'blog:write'] }, async () => {
    await createTestUser({ roleKey: 'blog_editor', email: 'sec-extra-blog@example.test' });
    const res = await login('sec-extra-blog@example.test');
    assert.equal(res.status, 200);
    const { accessToken } = (await res.json()).data;
    assert.deepEqual(tokenPermissions(accessToken), ['blog:dashboard']);
    await assertAllForbidden(accessToken, 'blog_editor with extra stored permissions');
    assert.equal((await request('GET', '/api/v1/admin/blog', { token: accessToken })).status, 403, 'blog:read is still withheld');
  });
});

test('login: a wildcard added to a department role in the database is never granted', async () => {
  await withStoredRole('finance_admin', { permissions: ['*'] }, async () => {
    await createTestUser({ roleKey: 'finance_admin', email: 'sec-wildcard-finance@example.test' });
    const res = await login('sec-wildcard-finance@example.test');
    assert.equal(res.status, 200);
    const { accessToken } = (await res.json()).data;
    assert.deepEqual(tokenPermissions(accessToken), [], 'the wildcard is removed and finance:dashboard was not stored, so nothing remains');
    await assertAllForbidden(accessToken, 'finance_admin with stored wildcard');
  });
});

test('refresh: an escalation made after login is not granted on refresh', async () => {
  await createTestUser({ roleKey: 'marketing_admin', email: 'sec-refresh-marketing@example.test' });
  const loginRes = await login('sec-refresh-marketing@example.test');
  const refreshCookie = extractCookie(loginRes, 'vyoma_refresh');

  await withStoredRole('marketing_admin', { permissions: ['*', 'marketing:dashboard', 'donations:read'] }, async () => {
    const refreshRes = await request('POST', '/api/v1/auth/refresh', { cookie: refreshCookie });
    assert.equal(refreshRes.status, 200);
    const { accessToken } = (await refreshRes.json()).data;
    assert.deepEqual(tokenPermissions(accessToken), ['marketing:dashboard']);
    await assertAllForbidden(accessToken, 'marketing_admin after refresh with escalated stored role');
  });
});

test('MFA login path: a department account with pre-existing MFA still receives only capped permissions', async () => {
  const secret = authenticator.generateSecret();
  await createTestUser({ roleKey: 'hr_admin', email: 'sec-mfa-login-hr@example.test', mfaEnabled: true, mfaSecret: secret });

  await withStoredRole('hr_admin', { permissions: ['hr:dashboard', '*'] }, async () => {
    const loginRes = await login('sec-mfa-login-hr@example.test');
    assert.equal(loginRes.status, 200);
    const { mfaRequired, mfaToken } = (await loginRes.json()).data;
    assert.equal(mfaRequired, true, 'existing MFA login flow is preserved, not removed');

    const mfaRes = await request('POST', '/api/v1/auth/login/mfa', { body: { mfaToken, code: authenticator.generate(secret) } });
    assert.equal(mfaRes.status, 200);
    const { accessToken } = (await mfaRes.json()).data;
    assert.deepEqual(tokenPermissions(accessToken), ['hr:dashboard']);
    await assertAllForbidden(accessToken, 'hr_admin via MFA login');
  });
});

// --- Stale and previously issued tokens -------------------------------------

test('a previously issued department token carrying unauthorised permissions is not honoured', async () => {
  const user = await createTestUser({ roleKey: 'hr_admin', email: 'sec-stale-hr@example.test' });
  // Simulates a token minted before the cap existed (signed with the
  // application's own test secret, exactly as the old code would have).
  const staleToken = jwt.sign(
    { sub: String(user._id), email: user.email, roleKey: 'hr_admin', permissions: ['*', 'users:write', 'donations:read'] },
    appEnv.auth.accessTokenSecret,
    { expiresIn: '15m' }
  );

  const { err, user: effective } = await runRequireAuth(staleToken);
  assert.equal(err, undefined);
  assert.deepEqual(effective.permissions, ['hr:dashboard'], 'permissions come from the stored role, capped -- not from the token');
  await assertAllForbidden(staleToken, 'stale hr_admin token');
});

test('a permission removed from a department role stays removed: provisioning does not restore it, and existing tokens lose it immediately', async () => {
  const user = await createTestUser({ roleKey: 'hr_admin', email: 'sec-removed-hr@example.test' });
  const tokenBeforeRemoval = await sessionToken(user);
  assert.deepEqual(tokenPermissions(tokenBeforeRemoval), ['hr:dashboard']);

  await withStoredRole('hr_admin', { permissions: [] }, async () => {
    const report = await seedRoles({ logger: { warn() {}, error() {}, log() {} } });
    assert.ok(report.existing.includes('hr_admin'));
    assert.deepEqual((await RoleModel.findOne({ key: 'hr_admin' }).lean()).permissions, [], 'provisioning must not restore it');

    const { err, user: effective } = await runRequireAuth(tokenBeforeRemoval);
    assert.equal(err, undefined);
    assert.deepEqual(effective.permissions, [], 'the earlier token no longer carries the removed permission');

    const loginRes = await login('sec-removed-hr@example.test');
    assert.deepEqual(tokenPermissions((await loginRes.json()).data.accessToken), [], 'a new login does not restore it either');
  });
});

test('a department token is rejected after the account is moved to a different role', async () => {
  const user = await createTestUser({ roleKey: 'blog_editor', email: 'sec-rolechange-blog@example.test' });
  const token = await sessionToken(user);
  assert.equal((await request('GET', '/api/v1/auth/me', { token })).status, 200);

  await UserModel.updateOne({ _id: user._id }, { $set: { roleKey: 'marketing_admin' } });
  const res = await request('GET', '/api/v1/auth/me', { token });
  assert.equal(res.status, 401);
  assert.match((await res.json()).message, /role has changed/);
});

test('an Admin token is rejected once the account has been moved to a department role (no retained admin access)', async () => {
  const user = await createTestUser({ roleKey: 'admin', email: 'sec-demoted-admin@example.test' });
  const adminToken = await sessionToken(user);
  assert.equal((await request('GET', '/api/v1/admin/donations', { token: adminToken })).status, 200);

  await UserModel.updateOne({ _id: user._id }, { $set: { roleKey: 'finance_admin' } });
  assert.equal((await request('GET', '/api/v1/admin/donations', { token: adminToken })).status, 401);
  assert.equal((await request('GET', '/api/v1/admin/settings', { token: adminToken })).status, 401);
});

// --- Super Admin and Admin unchanged ------------------------------------------

test('Admin (Sub Admin) sessions carry exactly the stored permissions, including customisations, and keep working', async () => {
  await createTestUser({ roleKey: 'admin', email: 'sec-admin-unchanged@example.test' });
  const res = await login('sec-admin-unchanged@example.test');
  const { accessToken } = (await res.json()).data;
  assert.deepEqual(tokenPermissions(accessToken), BASELINE_ADMIN_PERMISSIONS);
  assert.equal((await request('GET', '/api/v1/admin/donations', { token: accessToken })).status, 200);
  assert.equal((await request('GET', '/api/v1/admin/settings', { token: accessToken })).status, 200);
  assert.equal((await request('GET', '/api/v1/admin/users', { token: accessToken })).status, 403, 'still no user management');

  // The cap is not applied to core roles: a customised stored admin role is
  // passed through exactly as before.
  await withStoredRole('admin', { permissions: [...BASELINE_ADMIN_PERMISSIONS, 'custom:permission'] }, async () => {
    const again = await login('sec-admin-unchanged@example.test');
    assert.deepEqual(tokenPermissions((await again.json()).data.accessToken), [...BASELINE_ADMIN_PERMISSIONS, 'custom:permission']);
  });
});

test('Super Admin sessions still carry the wildcard and reach every admin area', async () => {
  const user = await createTestUser({ roleKey: 'super_admin', email: 'sec-super-unchanged@example.test' });
  const token = await sessionToken(user);
  assert.deepEqual(tokenPermissions(token), ['*']);
  const { user: effective } = await runRequireAuth(token);
  assert.deepEqual(effective.permissions, ['*']);
  for (const path of ['/api/v1/admin/users', '/api/v1/admin/audit-logs', '/api/v1/admin/donations', '/api/v1/admin/settings', '/api/v1/admin/media']) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await request('GET', path, { token })).status, 200, path);
  }
});

test('Super Admin mandatory MFA enrolment works end to end, unchanged', async () => {
  await createTestUser({ roleKey: 'super_admin', email: 'sec-super-mfa@example.test' });
  const loginRes = await login('sec-super-mfa@example.test');
  const loginBody = (await loginRes.json()).data;
  assert.equal(loginBody.mfaEnrollmentRequired, true);
  assert.equal(loginBody.accessToken, undefined);

  const setupRes = await request('POST', '/api/v1/auth/mfa/enroll/setup', { body: { enrollmentToken: loginBody.enrollmentToken } });
  assert.equal(setupRes.status, 200);
  const { secret } = (await setupRes.json()).data;

  const verifyRes = await request('POST', '/api/v1/auth/mfa/enroll/verify', {
    body: { enrollmentToken: loginBody.enrollmentToken, code: authenticator.generate(secret) },
  });
  assert.equal(verifyRes.status, 200);
  const verifyBody = (await verifyRes.json()).data;
  assert.ok(verifyBody.accessToken);
  assert.equal(verifyBody.recoveryCodes.length, 8);
  assert.deepEqual(tokenPermissions(verifyBody.accessToken), ['*']);
});

test('Admin (Sub Admin) optional MFA setup and activation still work, unchanged', async () => {
  const user = await createTestUser({ roleKey: 'admin', email: 'sec-admin-optional-mfa@example.test' });
  const token = await sessionToken(user);
  const setupRes = await request('POST', '/api/v1/auth/mfa/setup', { token, body: {} });
  assert.equal(setupRes.status, 200);
  const { secret } = (await setupRes.json()).data;
  const verifyRes = await request('POST', '/api/v1/auth/mfa/verify', { token, body: { code: authenticator.generate(secret) } });
  assert.equal(verifyRes.status, 200);
  assert.equal((await verifyRes.json()).data.mfaEnabled, true);
  assert.equal((await UserModel.findById(user._id)).mfaEnabled, true);
});

// --- Department MFA restriction ---------------------------------------------

test('department login never requires MFA, even if the stored role has mfaRequired switched on', async () => {
  await withStoredRole('finance_admin', { mfaRequired: true }, async () => {
    await createTestUser({ roleKey: 'finance_admin', email: 'sec-mfa-drift-finance@example.test' });
    const res = await login('sec-mfa-drift-finance@example.test');
    assert.equal(res.status, 200);
    const body = (await res.json()).data;
    assert.ok(body.accessToken, 'a direct session is issued');
    assert.equal(body.mfaEnrollmentRequired, undefined);

    const refreshRes = await request('POST', '/api/v1/auth/refresh', { cookie: extractCookie(res, 'vyoma_refresh') });
    assert.equal(refreshRes.status, 200, 'refresh is not blocked by the stored mfaRequired flag');
  });
});

for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']) {
  test(`${roleKey}: optional MFA setup and activation are refused with 403, and the account record is not modified`, async () => {
    const user = await createTestUser({ roleKey, email: `sec-mfa-deny-${roleKey}@example.test` });
    const token = await sessionToken(user);
    const before = await rawUser(user._id);

    const setupRes = await request('POST', '/api/v1/auth/mfa/setup', { token, body: {} });
    assert.equal(setupRes.status, 403);
    assert.equal((await setupRes.json()).code, 'MFA_NOT_PERMITTED_FOR_ROLE');

    const verifyRes = await request('POST', '/api/v1/auth/mfa/verify', { token, body: { code: '123456' } });
    assert.equal(verifyRes.status, 403);
    assert.equal((await verifyRes.json()).code, 'MFA_NOT_PERMITTED_FOR_ROLE');

    assert.deepEqual(await rawUser(user._id), before, 'no MFA field (or anything else) was written');
    assert.ok(await AuditLogModel.exists({ actorId: user._id, action: 'auth.mfa_enrollment_denied' }), 'the denied attempt is audited');
  });
}

test('department activation is refused even with a pre-existing pending secret and a valid code; nothing is modified', async () => {
  const pendingSecret = authenticator.generateSecret();
  const user = await createTestUser({ roleKey: 'blog_editor', email: 'sec-mfa-pending-blog@example.test', mfaPendingSecret: pendingSecret });
  const token = await sessionToken(user);
  const before = await rawUser(user._id);

  const res = await request('POST', '/api/v1/auth/mfa/verify', { token, body: { code: authenticator.generate(pendingSecret) } });
  assert.equal(res.status, 403);
  assert.deepEqual(await rawUser(user._id), before);
});

test('department accounts are refused on both enrolment-token endpoints, and nothing is modified', async () => {
  const user = await createTestUser({ roleKey: 'marketing_admin', email: 'sec-enroll-deny-marketing@example.test' });
  // Simulates an enrolment token obtained by any means (login no longer
  // issues one to department roles).
  const enrollmentToken = signMfaEnrollmentToken(user);
  const before = await rawUser(user._id);

  const setupRes = await request('POST', '/api/v1/auth/mfa/enroll/setup', { body: { enrollmentToken } });
  assert.equal(setupRes.status, 403);
  assert.equal((await setupRes.json()).code, 'MFA_NOT_PERMITTED_FOR_ROLE');

  const verifyRes = await request('POST', '/api/v1/auth/mfa/enroll/verify', { body: { enrollmentToken, code: '123456' } });
  assert.equal(verifyRes.status, 403);
  assert.equal((await verifyRes.json()).code, 'MFA_NOT_PERMITTED_FOR_ROLE');
  assert.equal(extractCookie(verifyRes, 'vyoma_refresh'), null, 'no session is issued');

  assert.deepEqual(await rawUser(user._id), before);
});

test('pre-existing department MFA state is reported without exposing secrets and without modifying the account', async () => {
  const secret = authenticator.generateSecret();
  const user = await createTestUser({ roleKey: 'finance_admin', email: 'sec-mfa-report-finance@example.test', mfaEnabled: true, mfaSecret: secret });
  const unaffected = await createTestUser({ roleKey: 'admin', email: 'sec-mfa-report-admin@example.test', mfaEnabled: true, mfaSecret: secret });
  const before = await rawUser(user._id);

  const messages = [];
  const findings = await reportDepartmentMfaState({ logger: { warn: (m) => messages.push(m) } });

  const finding = findings.find((f) => f.id === String(user._id));
  assert.deepEqual(finding, { id: String(user._id), roleKey: 'finance_admin', mfaEnabled: true, hasActiveSecret: true, hasPendingSetup: false });
  assert.ok(!findings.some((f) => f.id === String(unaffected._id)), 'core-role accounts are not reported');
  assert.equal(messages.length, 1);
  assert.ok(!messages[0].includes(secret), 'the secret is never logged');
  assert.ok(!messages[0].includes(user.email), 'email addresses are not logged');
  assert.deepEqual(await rawUser(user._id), before);
});

// --- Existing disable / revocation behaviour --------------------------------

test('disabling a department administrator still revokes access and refresh tokens; logout still revokes the refresh token', async () => {
  const superUser = await createTestUser({ roleKey: 'super_admin', email: 'sec-revoke-super@example.test' });
  const superToken = await sessionToken(superUser);

  // Logout revocation.
  await createTestUser({ roleKey: 'blog_editor', email: 'sec-logout-blog@example.test' });
  const logoutLogin = await login('sec-logout-blog@example.test');
  const logoutCookie = extractCookie(logoutLogin, 'vyoma_refresh');
  assert.equal((await request('POST', '/api/v1/auth/logout', { cookie: logoutCookie })).status, 200);
  assert.equal((await request('POST', '/api/v1/auth/refresh', { cookie: logoutCookie })).status, 401);

  // Disable revocation.
  const target = await createTestUser({ roleKey: 'hr_admin', email: 'sec-disable-hr@example.test' });
  const targetLogin = await login('sec-disable-hr@example.test');
  const { accessToken } = (await targetLogin.json()).data;
  const refreshCookie = extractCookie(targetLogin, 'vyoma_refresh');
  assert.equal((await request('PATCH', `/api/v1/admin/users/${target._id}/disable`, { token: superToken })).status, 200);
  assert.equal((await request('GET', '/api/v1/auth/me', { token: accessToken })).status, 401);
  assert.equal((await request('POST', '/api/v1/auth/refresh', { cookie: refreshCookie })).status, 401);
});
