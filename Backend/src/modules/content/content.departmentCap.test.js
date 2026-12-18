// Production permission cap preservation for the CMS: through the REAL app
// (real requireAuth, real cap), department administrators cannot reach any
// CMS endpoint today -- even if cms permissions were added to their stored
// role records prematurely, and even with a token minted to carry them.
// Throwaway in-memory MongoDB via authTestHelpers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { RoleModel } from '../auth/role.model.js';
import { signAccessToken } from '../auth/auth.service.js';
import { ContentModel } from './content.model.js';
import { env as appEnv } from '../../config/env.js';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';

// These tests exercise department sessions with department access ENABLED
// (SEC-001). The disabled default is covered by auth/departmentRollout.test.js.
process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

const CMS_PERMISSIONS = {
  hr_admin: ['cms:hr:edit', 'cms:hr:publish'],
  marketing_admin: ['cms:marketing:edit', 'cms:marketing:publish'],
  finance_admin: ['cms:finance:edit', 'cms:finance:publish'],
};
let env;

before(async () => {
  env = await setupTestEnv();
  await ContentModel.create({ type: 'pages/about', data: { BOARD: ['b0'], PATRON_CATEGORIES: ['p0'] }, status: 'published' });
  // Simulate premature activation in the database (never done for real).
  for (const [key, permissions] of Object.entries(CMS_PERMISSIONS)) {
    await RoleModel.updateOne({ key }, { $addToSet: { permissions: { $each: permissions } } });
  }
});

after(async () => {
  await teardownTestEnv(env);
});

function call(token, method, path, body) {
  const headers = { authorization: `Bearer ${token}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${env.baseUrl}/api/v1/admin/content${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

const ENDPOINTS = [
  ['GET', '/types'],
  ['GET', '/?type=pages/about'],
  ['GET', '/preview?type=pages/about'],
  ['GET', '/revisions?type=pages/about'],
  ['PUT', '/', { type: 'pages/about', data: { BOARD: ['x'] }, baseRevision: 'x' }],
  ['POST', '/publish', { type: 'pages/about' }],
  ['POST', '/unpublish', { type: 'pages/about' }],
];

for (const roleKey of Object.keys(CMS_PERMISSIONS)) {
  test(`${roleKey}: capped session is refused on every CMS endpoint even with cms permissions stored`, async () => {
    const user = await createTestUser({ roleKey, email: `cms-cap-${roleKey}@example.test` });
    const role = await RoleModel.findOne({ key: roleKey }).lean();
    assert.ok(CMS_PERMISSIONS[roleKey].every((p) => role.permissions.includes(p)), 'stored role holds the cms permissions');
    const token = signAccessToken(user, role);
    assert.deepEqual(jwt.decode(token).permissions, [`${roleKey.split('_')[0]}:dashboard`], 'issued session is capped');

    // A token minted to carry the cms permissions directly is re-capped per request.
    const forged = jwt.sign(
      { sub: String(user._id), email: user.email, roleKey, permissions: [...CMS_PERMISSIONS[roleKey], 'content:write', '*'] },
      appEnv.auth.accessTokenSecret,
      { expiresIn: '15m' }
    );
    for (const candidate of [token, forged]) {
      for (const [method, path, body] of ENDPOINTS) {
        const res = await call(candidate, method, path, body);
        assert.equal(res.status, 403, `${method} ${path}`);
      }
    }
    assert.deepEqual((await ContentModel.findOne({ type: 'pages/about' }).lean()).data, { BOARD: ['b0'], PATRON_CATEGORIES: ['p0'] });
  });
}

test('Admin and Super Admin keep full CMS access through the real app', async () => {
  for (const roleKey of ['admin', 'super_admin']) {
    const user = await createTestUser({ roleKey, email: `cms-cap-core-${roleKey}@example.test` });
    const token = signAccessToken(user, await RoleModel.findOne({ key: roleKey }).lean());
    const res = await call(token, 'GET', '/?type=pages/about');
    assert.equal(res.status, 200, roleKey);
    assert.deepEqual((await res.json()).data.data, { BOARD: ['b0'], PATRON_CATEGORIES: ['p0'] });
  }
});
