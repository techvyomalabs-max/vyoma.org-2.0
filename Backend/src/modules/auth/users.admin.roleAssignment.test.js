// Role selection in routine account creation (POST /api/v1/admin/users):
// a Super Admin may assign Sub Admin (admin) or a department role; Super
// Admin and any other role are refused; permissions and MFA settings are
// never taken from the client. Throwaway in-memory MongoDB and the real app.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { setupTestEnv, teardownTestEnv, createTestUser } from './authTestHelpers.js';
import { signAccessToken } from './auth.service.js';
import { RoleModel } from './role.model.js';
import { UserModel } from './user.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { ASSIGNABLE_ROLE_KEYS, isAssignableRoleKey } from './assignableRoles.js';
import { DEPARTMENT_ROLE_KEYS, ROLE_DEFINITIONS } from './roleDefinitions.js';

let env;
const PASSWORD = 'LongEnough123!';

before(async () => {
  env = await setupTestEnv();
  assert.equal(mongoose.connection.host, '127.0.0.1', 'in-memory test database only');
});
after(async () => {
  await teardownTestEnv(env);
});

async function tokenFor(roleKey, email) {
  const user = await createTestUser({ roleKey, email });
  const role = await RoleModel.findOne({ key: roleKey });
  return { user, token: signAccessToken(user, role) };
}

async function createUser(token, payload) {
  const res = await fetch(`${env.baseUrl}/api/v1/admin/users`, {
    method: 'POST',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { res, body: await res.json().catch(() => null) };
}

const created = (email) => UserModel.exists({ email });

test('the assignable roles are exactly Sub Admin and the four department roles, from the canonical definitions', () => {
  assert.deepEqual([...ASSIGNABLE_ROLE_KEYS], ['admin', 'finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']);
  assert.deepEqual(ASSIGNABLE_ROLE_KEYS.slice(1), [...DEPARTMENT_ROLE_KEYS]);
  for (const key of ASSIGNABLE_ROLE_KEYS) assert.ok(ROLE_DEFINITIONS.some((r) => r.key === key), key);
  assert.equal(isAssignableRoleKey('super_admin'), false);
  assert.equal(isAssignableRoleKey(undefined), false);
});

test('a Super Admin can create an account for each of the five assignable roles; the role is stored, audited and nothing else is granted', async () => {
  const { user: actor, token } = await tokenFor('super_admin', 'assign-actor@example.test');
  for (const roleKey of ASSIGNABLE_ROLE_KEYS) {
    const email = `assign-${roleKey}@example.test`;
    // eslint-disable-next-line no-await-in-loop
    const { res, body } = await createUser(token, { name: `New ${roleKey}`, email, password: PASSWORD, roleKey });
    assert.equal(res.status, 201, roleKey);
    assert.equal(body.data.roleKey, roleKey);
    assert.equal(body.data.status, 'active');
    assert.equal(body.data.mfaEnabled, false);
    assert.equal('passwordHash' in body.data, false);
    // eslint-disable-next-line no-await-in-loop
    const stored = await UserModel.findOne({ email }).lean();
    assert.equal(stored.roleKey, roleKey);
    assert.ok(stored.passwordHash && stored.passwordHash !== PASSWORD, 'password stored hashed');
    assert.equal(stored.mfaSecret, null);
    assert.equal('permissions' in stored, false, 'permissions come only from the role record');
    // eslint-disable-next-line no-await-in-loop
    const audit = await AuditLogModel.findOne({ action: 'users.created', targetId: String(stored._id) }).lean();
    assert.equal(audit.actorEmail, actor.email);
    assert.deepEqual(audit.details, { email, roleKey });
  }
});

test('the existing Sub Admin creation request still works, including a differently cased role key', async () => {
  const { token } = await tokenFor('super_admin', 'assign-compat-actor@example.test');
  const { res, body } = await createUser(token, { name: 'Compat', email: 'assign-compat@example.test', password: PASSWORD, roleKey: ' Admin ' });
  assert.equal(res.status, 201);
  assert.equal(body.data.roleKey, 'admin');
});

test('a missing or non-text role is refused and nothing is created', async () => {
  const { token } = await tokenFor('super_admin', 'assign-missing-actor@example.test');
  for (const [i, roleKey] of [undefined, '', null, 7, ['admin'], { key: 'admin' }].entries()) {
    const email = `assign-missing-${i}@example.test`;
    // eslint-disable-next-line no-await-in-loop
    const { res, body } = await createUser(token, { name: 'X', email, password: PASSWORD, ...(roleKey === undefined ? {} : { roleKey }) });
    assert.equal(res.status, 422, String(roleKey));
    assert.ok(body.fieldErrors.roleKey);
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await created(email), null);
  }
});

test('Super Admin creation through the routine API is refused (any casing), with nothing created or audited', async () => {
  const { token } = await tokenFor('super_admin', 'assign-super-actor@example.test');
  const before = await AuditLogModel.countDocuments({ action: 'users.created' });
  for (const [i, roleKey] of ['super_admin', ' SUPER_ADMIN ', 'Super_Admin'].entries()) {
    const email = `assign-super-${i}@example.test`;
    // eslint-disable-next-line no-await-in-loop
    const { res, body } = await createUser(token, { name: 'Escalation', email, password: PASSWORD, roleKey });
    assert.equal(res.status, 422, roleKey);
    assert.equal(body.code, 'ROLE_NOT_ASSIGNABLE');
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await created(email), null);
  }
  assert.equal(await AuditLogModel.countDocuments({ action: 'users.created' }), before);
});

test('unknown and unsupported roles are refused before any lookup', async () => {
  const { token } = await tokenFor('super_admin', 'assign-unknown-actor@example.test');
  for (const [i, roleKey] of ['owner', '*', '__proto__', 'constructor', 'finance_admin2', 'admin;super_admin'].entries()) {
    const email = `assign-unknown-${i}@example.test`;
    // eslint-disable-next-line no-await-in-loop
    const { res, body } = await createUser(token, { name: 'X', email, password: PASSWORD, roleKey });
    assert.equal(res.status, 422, roleKey);
    assert.equal(body.code, 'ROLE_NOT_ASSIGNABLE');
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await created(email), null);
  }
});

test('database role validation is kept: an assignable role that is not provisioned is refused', async () => {
  const { token } = await tokenFor('super_admin', 'assign-unprovisioned-actor@example.test');
  const saved = await RoleModel.findOne({ key: 'blog_editor' }).lean();
  await RoleModel.deleteOne({ key: 'blog_editor' });
  try {
    const { res, body } = await createUser(token, { name: 'X', email: 'assign-unprovisioned@example.test', password: PASSWORD, roleKey: 'blog_editor' });
    assert.equal(res.status, 422);
    assert.equal(body.fieldErrors.roleKey, 'Unknown role.');
    assert.equal(await created('assign-unprovisioned@example.test'), null);
  } finally {
    await RoleModel.create(saved);
  }
});

test('client-supplied permissions, MFA settings and account status are refused', async () => {
  const { token } = await tokenFor('super_admin', 'assign-fields-actor@example.test');
  const attempts = [{ permissions: ['*'] }, { mfaRequired: false }, { mfaEnabled: true }, { mfaSecret: 'ABC' }, { status: 'disabled' }, { passwordHash: 'x' }, { refreshTokenVersion: 9 }];
  for (const [i, extra] of attempts.entries()) {
    const email = `assign-fields-${i}@example.test`;
    // eslint-disable-next-line no-await-in-loop
    const { res, body } = await createUser(token, { name: 'X', email, password: PASSWORD, roleKey: 'finance_admin', ...extra });
    assert.equal(res.status, 422, Object.keys(extra)[0]);
    assert.equal(body.fieldErrors[Object.keys(extra)[0]], 'Not accepted.');
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await created(email), null);
  }
});

test('only a Super Admin may create accounts: anonymous, Sub Admin and department sessions are refused', async () => {
  const sessions = [null, (await tokenFor('admin', 'assign-unauth-admin@example.test')).token];
  for (const roleKey of DEPARTMENT_ROLE_KEYS) {
    // eslint-disable-next-line no-await-in-loop
    sessions.push((await tokenFor(roleKey, `assign-unauth-${roleKey}@example.test`)).token);
  }
  for (const [i, token] of sessions.entries()) {
    const email = `assign-unauth-target-${i}@example.test`;
    // eslint-disable-next-line no-await-in-loop
    const { res } = await createUser(token, { name: 'X', email, password: PASSWORD, roleKey: 'marketing_admin' });
    assert.ok([401, 403].includes(res.status), `session ${i}: ${res.status}`);
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await created(email), null);
  }
});

test('duplicate email is refused for a department role exactly as for Sub Admin', async () => {
  const { token } = await tokenFor('super_admin', 'assign-dup-actor@example.test');
  assert.equal((await createUser(token, { name: 'First', email: 'assign-dup@example.test', password: PASSWORD, roleKey: 'hr_admin' })).res.status, 201);
  const { res, body } = await createUser(token, { name: 'Second', email: 'Assign-Dup@example.test', password: PASSWORD, roleKey: 'blog_editor' });
  assert.equal(res.status, 409);
  assert.equal(body.code, 'EMAIL_IN_USE');
  assert.equal((await UserModel.findOne({ email: 'assign-dup@example.test' }).lean()).roleKey, 'hr_admin', 'the existing account is unchanged');
});
