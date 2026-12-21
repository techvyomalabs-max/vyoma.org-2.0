// Production permission cap preservation for the approval workflow: through
// the REAL app (real requireAuth, real cap), department administrators
// cannot create, list or read approval requests today -- even with
// change-request permissions stored prematurely or a token minted to carry
// them. Admin never gains approval authority; Super Admin reviewer access
// works.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { RoleModel } from '../auth/role.model.js';
import { signAccessToken } from '../auth/auth.service.js';
import { ChangeRequestModel } from './changeRequest.model.js';
import { env as appEnv } from '../../config/env.js';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';

// These tests exercise department sessions with department access ENABLED
// (SEC-001). The disabled default is covered by auth/departmentRollout.test.js.
process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

const STORED = {
  finance_admin: ['settings:finance:change-request', 'cms:change-request', 'donation-schemes:manage'],
  marketing_admin: ['settings:marketing:change-request'],
  hr_admin: ['cms:change-request'],
  blog_editor: [],
};
let env;
let requestId;
let fingerprint;

before(async () => {
  env = await setupTestEnv();
  await mongoose.connection.collection('sitesettings').insertOne({ financeContactEmail: 'finance@example.test', contactInboxEmail: 'inbox@example.test' });
  const requester = await createTestUser({ roleKey: 'finance_admin', email: 'approval-cap-requester@example.test' });
  fingerprint = 'a'.repeat(64);
  requestId = String((await ChangeRequestModel.create({
    targetKey: 'finance.finance-contact-email', department: 'finance', requestedBy: requester._id, requestedByEmail: requester.email,
    proposedValue: 'new@example.test', proposalFingerprint: fingerprint, baseVersion: 'b'.repeat(64), status: 'pending', activeTargetKey: 'finance.finance-contact-email',
  }))._id);
  for (const [key, permissions] of Object.entries(STORED)) {
    if (permissions.length) await RoleModel.updateOne({ key }, { $addToSet: { permissions: { $each: permissions } } });
  }
});

after(async () => {
  await teardownTestEnv(env);
});

function call(token, method, path, body) {
  const headers = { authorization: `Bearer ${token}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${env.baseUrl}/api/v1/admin/approval-requests${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

for (const roleKey of Object.keys(STORED)) {
  test(`${roleKey}: capped session cannot create, list, read, cancel or decide approval requests`, async () => {
    const user = await createTestUser({ roleKey, email: `approval-cap-${roleKey}@example.test` });
    const token = signAccessToken(user, await RoleModel.findOne({ key: roleKey }).lean());
    assert.equal(jwt.decode(token).permissions.length, 1, 'only the dashboard permission is issued');
    const forged = jwt.sign(
      { sub: String(user._id), email: user.email, roleKey, permissions: [...STORED[roleKey], 'settings:write', '*'] },
      appEnv.auth.accessTokenSecret,
      { expiresIn: '15m' }
    );
    for (const candidate of [token, forged]) {
      assert.equal((await call(candidate, 'POST', '/', { targetKey: 'finance.finance-contact-email', proposedValue: 'x@example.test' })).status, 403);
      assert.equal((await call(candidate, 'POST', '/', { targetKey: 'finance.donation-scheme', targetRef: 'general-donation', proposedValue: { name: 'x' } })).status, 403);
      const schemes = await fetch(`${env.baseUrl}/api/v1/admin/donations/schemes/manage`, { headers: { authorization: `Bearer ${candidate}` } });
      assert.equal(schemes.status, 403, 'scheme management view');
      assert.equal((await call(candidate, 'GET', '/')).status, 403);
      assert.equal((await call(candidate, 'GET', `/${requestId}`)).status, 403);
      assert.equal((await call(candidate, 'POST', `/${requestId}/cancel`, {})).status, 403);
      assert.equal((await call(candidate, 'POST', `/${requestId}/approve`, { proposalFingerprint: fingerprint })).status, 403);
    }
    assert.equal(await ChangeRequestModel.countDocuments(), 1);
    assert.equal((await ChangeRequestModel.findById(requestId).lean()).status, 'pending');
  });
}

test('Admin keeps no approval authority; Super Admin can list and read requests', async () => {
  const admin = await createTestUser({ roleKey: 'admin', email: 'approval-cap-admin@example.test' });
  const adminToken = signAccessToken(admin, await RoleModel.findOne({ key: 'admin' }).lean());
  assert.equal((await call(adminToken, 'GET', '/')).status, 403);
  assert.equal((await call(adminToken, 'POST', `/${requestId}/approve`, { proposalFingerprint: fingerprint })).status, 403);
  assert.equal((await call(adminToken, 'POST', `/${requestId}/reject`, { proposalFingerprint: fingerprint })).status, 403);

  const superUser = await createTestUser({ roleKey: 'super_admin', email: 'approval-cap-super@example.test' });
  const superToken = signAccessToken(superUser, await RoleModel.findOne({ key: 'super_admin' }).lean());
  const list = await call(superToken, 'GET', '/');
  assert.equal(list.status, 200);
  assert.equal((await list.json()).meta.total, 1);
  assert.equal((await call(superToken, 'GET', `/${requestId}`)).status, 200);
  assert.equal((await ChangeRequestModel.findById(requestId).lean()).status, 'pending');
});
