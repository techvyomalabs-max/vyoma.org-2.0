// Department administrator roles: authentication, default-deny
// authorisation, role assignment and session behaviour.
//
// Drives the real app (real adminRouter, requireAuth and permission guards)
// against a throwaway in-memory MongoDB via authTestHelpers -- no real
// administrator account or persistent database is touched.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { RoleModel } from './role.model.js';
import { UserModel } from './user.model.js';
import { signAccessToken } from './auth.service.js';
import { DEPARTMENT_ROLE_KEYS } from './roleDefinitions.js';
import { setupTestEnv, teardownTestEnv, createTestUser, extractCookie, TEST_PASSWORD } from './authTestHelpers.js';

// These tests exercise department sessions with department access ENABLED
// (SEC-001). The disabled default is covered by departmentRollout.test.js.
process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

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

async function login(email, password = TEST_PASSWORD) {
  return request('POST', '/api/v1/auth/login', { body: { email, password } });
}

async function tokenFor(roleKey, email) {
  const user = await createTestUser({ roleKey, email });
  const role = await RoleModel.findOne({ key: roleKey });
  return { user, token: signAccessToken(user, role) };
}

// Every existing admin API surface, reads and writes. Department roles must
// be denied on all of them until department-level restrictions exist.
const FAKE_ID = '000000000000000000000000';
const EXISTING_ADMIN_ENDPOINTS = [
  ['GET', '/api/v1/admin/users'],
  ['POST', '/api/v1/admin/users'],
  ['PATCH', `/api/v1/admin/users/${FAKE_ID}/disable`],
  ['PATCH', `/api/v1/admin/users/${FAKE_ID}/enable`],
  ['GET', '/api/v1/admin/audit-logs'],
  ['GET', '/api/v1/admin/content/types'],
  ['GET', '/api/v1/admin/content'],
  ['PUT', '/api/v1/admin/content'],
  ['POST', '/api/v1/admin/content/publish'],
  ['GET', '/api/v1/admin/forms'],
  ['GET', `/api/v1/admin/forms/${FAKE_ID}`],
  ['PATCH', `/api/v1/admin/forms/${FAKE_ID}`],
  ['GET', '/api/v1/admin/settings'],
  ['PUT', '/api/v1/admin/settings'],
  ['GET', '/api/v1/admin/seo/status'],
  ['POST', '/api/v1/admin/seo/sync'],
  ['GET', '/api/v1/admin/redirects'],
  ['POST', '/api/v1/admin/redirects'],
  ['DELETE', `/api/v1/admin/redirects/${FAKE_ID}`],
  ['GET', '/api/v1/admin/donations'],
  ['GET', `/api/v1/admin/donations/${FAKE_ID}`],
  ['POST', `/api/v1/admin/donations/${FAKE_ID}/resend-receipt`],
  ['GET', '/api/v1/admin/donations/schemes'],
  ['POST', '/api/v1/admin/donations/schemes'],
  ['GET', '/api/v1/admin/media'],
  ['POST', '/api/v1/admin/media'],
  ['DELETE', `/api/v1/admin/media/${FAKE_ID}`],
  ['GET', '/api/v1/admin/blog'],
  ['POST', '/api/v1/admin/blog'],
  ['GET', '/api/v1/admin/blog/categories'],
  ['POST', `/api/v1/admin/blog/${FAKE_ID}/publish`],
  ['POST', '/api/v1/admin/photo-processing'],
  ['GET', '/api/v1/admin/cache/status'],
  ['POST', '/api/v1/admin/cache/clear'],
];

for (const roleKey of DEPARTMENT_ROLE_KEYS) {
  test(`${roleKey}: password login returns a full session directly, with no MFA prompt or enrolment step`, async () => {
    const email = `dept-login-${roleKey}@example.test`;
    await createTestUser({ roleKey, email });

    const res = await login(email);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.data.accessToken, 'a full session access token is issued');
    assert.equal(body.data.mfaRequired, undefined);
    assert.equal(body.data.mfaEnrollmentRequired, undefined);
    assert.equal(body.data.user.roleKey, roleKey);
    // Existing session response fields are unchanged.
    assert.deepEqual(Object.keys(body.data.user).sort(), ['email', 'id', 'mfaEnabled', 'name', 'roleKey']);
    assert.ok(extractCookie(res, 'vyoma_refresh'), 'the refresh cookie is set as for any other role');
  });

  test(`${roleKey}: is denied (403) on every existing admin API, reads and writes alike`, async () => {
    const { token } = await tokenFor(roleKey, `dept-deny-${roleKey}@example.test`);
    for (const [method, path] of EXISTING_ADMIN_ENDPOINTS) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(method, path, { token, body: method === 'GET' || method === 'DELETE' ? undefined : {} });
      assert.equal(res.status, 403, `${roleKey} ${method} ${path} must be forbidden, got ${res.status}`);
      // eslint-disable-next-line no-await-in-loop
      assert.equal((await res.json()).code, 'FORBIDDEN', `${method} ${path}`);
    }
  });
}

test('super_admin still requires MFA enrolment at login (unchanged by the new roles)', async () => {
  await createTestUser({ roleKey: 'super_admin', email: 'dept-super-mfa@example.test' });
  const res = await login('dept-super-mfa@example.test');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.mfaEnrollmentRequired, true);
  assert.equal(body.data.accessToken, undefined, 'no full session before enrolment');
});

test('admin login is unchanged: a direct session with no MFA step', async () => {
  await createTestUser({ roleKey: 'admin', email: 'dept-admin-login@example.test' });
  const res = await login('dept-admin-login@example.test');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.data.accessToken);
  assert.equal(body.data.mfaEnrollmentRequired, undefined);
});

test('a Super Admin can create an administrator for each department role, and each new account can log in', async () => {
  const { token } = await tokenFor('super_admin', 'dept-creator-super@example.test');
  for (const roleKey of DEPARTMENT_ROLE_KEYS) {
    const email = `dept-created-${roleKey}@example.test`;
    // eslint-disable-next-line no-await-in-loop
    const res = await request('POST', '/api/v1/admin/users', {
      token,
      body: { name: `Created ${roleKey}`, email, password: 'CreatedPassw0rd!', roleKey },
    });
    assert.equal(res.status, 201, roleKey);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await res.json()).data.roleKey, roleKey);
    // eslint-disable-next-line no-await-in-loop
    const loginRes = await login(email, 'CreatedPassw0rd!');
    assert.equal(loginRes.status, 200, `${roleKey} account must be able to log in`);
  }
});

test('an Admin (Sub Admin) cannot create department administrators', async () => {
  const { token } = await tokenFor('admin', 'dept-creator-admin@example.test');
  const res = await request('POST', '/api/v1/admin/users', {
    token,
    body: { name: 'Blocked', email: 'dept-blocked@example.test', password: 'BlockedPassw0rd!', roleKey: 'finance_admin' },
  });
  assert.equal(res.status, 403);
  assert.equal(await UserModel.exists({ email: 'dept-blocked@example.test' }), null);
});

test('a department administrator cannot create users or assign any role, including its own or super_admin', async () => {
  const { token } = await tokenFor('hr_admin', 'dept-escalate-hr@example.test');
  for (const roleKey of ['super_admin', 'admin', 'hr_admin']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await request('POST', '/api/v1/admin/users', {
      token,
      body: { name: 'Escalation', email: `dept-escalate-${roleKey}@example.test`, password: 'EscalatePassw0rd!', roleKey },
    });
    assert.equal(res.status, 403, roleKey);
  }
  assert.equal(await UserModel.countDocuments({ email: /^dept-escalate-.*@example\.test$/, name: 'Escalation' }), 0);
});

test('disabling a department administrator revokes the existing access token and refresh token', async () => {
  const { token: superToken } = await tokenFor('super_admin', 'dept-disable-super@example.test');
  const target = await createTestUser({ roleKey: 'finance_admin', email: 'dept-disable-target@example.test' });

  const loginRes = await login('dept-disable-target@example.test');
  const { accessToken } = (await loginRes.json()).data;
  const refreshCookie = extractCookie(loginRes, 'vyoma_refresh');
  assert.equal((await request('GET', '/api/v1/auth/me', { token: accessToken })).status, 200);

  const disableRes = await request('PATCH', `/api/v1/admin/users/${target._id}/disable`, { token: superToken });
  assert.equal(disableRes.status, 200);

  assert.equal((await request('GET', '/api/v1/auth/me', { token: accessToken })).status, 401, 'existing access token is revoked');
  assert.equal((await request('POST', '/api/v1/auth/refresh', { cookie: refreshCookie })).status, 401, 'existing refresh token is revoked');
});

test('a refresh re-reads the stored role, but a database grant outside the approved definition is never honoured', async () => {
  await createTestUser({ roleKey: 'marketing_admin', email: 'dept-refresh-marketing@example.test' });
  const loginRes = await login('dept-refresh-marketing@example.test');
  const refreshCookie = extractCookie(loginRes, 'vyoma_refresh');
  const original = await RoleModel.findOne({ key: 'marketing_admin' }).lean();
  const permissionsOf = (accessToken) => JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString()).permissions;

  try {
    // An unexpected database edit adding an existing module permission is
    // capped away: the refreshed session cannot reach that module.
    await RoleModel.updateOne({ key: 'marketing_admin' }, { $set: { permissions: ['marketing:dashboard', 'redirects:read'] } });
    const refreshRes = await request('POST', '/api/v1/auth/refresh', { cookie: refreshCookie });
    assert.equal(refreshRes.status, 200);
    const { accessToken } = (await refreshRes.json()).data;
    assert.deepEqual(permissionsOf(accessToken), ['marketing:dashboard']);
    assert.equal((await request('GET', '/api/v1/admin/redirects', { token: accessToken })).status, 403);

    // Removing the approved permission from the stored role is reflected on
    // the next refresh (the stored role is still re-read each time).
    await RoleModel.updateOne({ key: 'marketing_admin' }, { $set: { permissions: [] } });
    const secondRefresh = await request('POST', '/api/v1/auth/refresh', { cookie: extractCookie(refreshRes, 'vyoma_refresh') || refreshCookie });
    assert.equal(secondRefresh.status, 200);
    assert.deepEqual(permissionsOf((await secondRefresh.json()).data.accessToken), []);
  } finally {
    await RoleModel.updateOne({ key: 'marketing_admin' }, { $set: { permissions: original.permissions } });
  }
});
