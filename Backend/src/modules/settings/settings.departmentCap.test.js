// Production permission cap preservation for settings: through the REAL
// app (real requireAuth, real cap), department administrators cannot reach
// any settings, cache or SEO admin endpoint today -- even with department
// settings permissions stored prematurely or a token minted to carry them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { RoleModel } from '../auth/role.model.js';
import { signAccessToken } from '../auth/auth.service.js';
import { env as appEnv } from '../../config/env.js';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';

// These tests exercise department sessions with department access ENABLED
// (SEC-001). The disabled default is covered by auth/departmentRollout.test.js.
process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

const STORED = {
  finance_admin: ['settings:finance:read', 'settings:finance:change-request'],
  marketing_admin: ['settings:marketing:read', 'settings:marketing:write', 'settings:marketing:change-request'],
  hr_admin: [],
  blog_editor: [],
};
let env;

before(async () => {
  env = await setupTestEnv();
  await mongoose.connection.collection('sitesettings').insertOne({ contactInboxEmail: 'inbox@example.test', socialLinks: { linkedin: null }, maintenanceMode: false });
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
  return fetch(`${env.baseUrl}/api/v1/admin${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

for (const roleKey of Object.keys(STORED)) {
  test(`${roleKey}: capped session is refused on every settings, cache and SEO admin endpoint`, async () => {
    const user = await createTestUser({ roleKey, email: `settings-cap-${roleKey}@example.test` });
    const token = signAccessToken(user, await RoleModel.findOne({ key: roleKey }).lean());
    assert.equal(jwt.decode(token).permissions.length, 1, 'only the dashboard permission is issued');
    const forged = jwt.sign(
      { sub: String(user._id), email: user.email, roleKey, permissions: [...STORED[roleKey], 'settings:read', 'settings:write', '*'] },
      appEnv.auth.accessTokenSecret,
      { expiresIn: '15m' }
    );
    for (const candidate of [token, forged]) {
      assert.equal((await call(candidate, 'GET', '/settings')).status, 403);
      assert.equal((await call(candidate, 'PUT', '/settings', { socialLinks: { linkedin: 'https://www.linkedin.com/x' } })).status, 403);
      assert.equal((await call(candidate, 'GET', '/cache/status')).status, 403);
      assert.equal((await call(candidate, 'PUT', '/cache/toggle', { enabled: false })).status, 403);
      assert.equal((await call(candidate, 'POST', '/seo/sync', {})).status, 403);
    }
    const doc = await mongoose.connection.collection('sitesettings').findOne({});
    assert.equal(doc.socialLinks.linkedin, null);
  });
}

test('Admin and Super Admin keep full settings access through the real app', async () => {
  for (const roleKey of ['admin', 'super_admin']) {
    const user = await createTestUser({ roleKey, email: `settings-cap-core-${roleKey}@example.test` });
    const token = signAccessToken(user, await RoleModel.findOne({ key: roleKey }).lean());
    const res = await call(token, 'GET', '/settings');
    assert.equal(res.status, 200, roleKey);
    assert.equal((await res.json()).data.contactInboxEmail, 'inbox@example.test');
  }
});
