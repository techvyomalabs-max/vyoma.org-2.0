// Production permission cap preservation for media: through the REAL app
// (real requireAuth, real cap), department administrators cannot reach any
// media endpoint today -- even with department media permissions stored on
// their role records prematurely, or a token minted to carry them.
// No storage is reached: S3 is not configured in tests and every request is
// refused before the upload body is parsed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { RoleModel } from '../auth/role.model.js';
import { signAccessToken } from '../auth/auth.service.js';
import { MediaModel } from './media.model.js';
import { env as appEnv } from '../../config/env.js';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';

// These tests exercise department sessions with department access ENABLED
// (SEC-001). The disabled default is covered by auth/departmentRollout.test.js.
process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

const STORED = ['media:department:read', 'media:department:upload', 'media:shared-images:read'];
let env;
let mediaId;

before(async () => {
  env = await setupTestEnv();
  const owner = await createTestUser({ roleKey: 'admin', email: 'media-cap-owner@example.test' });
  mediaId = String((await MediaModel.create({
    filename: 'x.png', mimeType: 'image/png', size: 1, kind: 'image', storageKey: 'media/x.png', url: 'https://cdn.example.test/media/x.png',
    uploadedBy: owner._id, uploadedByEmail: owner.email, department: 'blog', visibility: 'public',
  }))._id);
  for (const key of ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']) {
    await RoleModel.updateOne({ key }, { $addToSet: { permissions: { $each: STORED } } });
  }
});

after(async () => {
  await teardownTestEnv(env);
});

function call(token, method, path, body) {
  const headers = { authorization: `Bearer ${token}` };
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  return fetch(`${env.baseUrl}/api/v1/admin${path}`, { method, headers, body: payload });
}

for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']) {
  test(`${roleKey}: capped session is refused on every media endpoint`, async () => {
    const user = await createTestUser({ roleKey, email: `media-cap-${roleKey}@example.test` });
    const token = signAccessToken(user, await RoleModel.findOne({ key: roleKey }).lean());
    assert.equal(jwt.decode(token).permissions.length, 1, 'only the dashboard permission is issued');
    const forged = jwt.sign(
      { sub: String(user._id), email: user.email, roleKey, permissions: [...STORED, 'media:read', 'media:write', '*'] },
      appEnv.auth.accessTokenSecret,
      { expiresIn: '15m' }
    );
    for (const candidate of [token, forged]) {
      const form = new FormData();
      form.append('file', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'x.png');
      assert.equal((await call(candidate, 'GET', '/media')).status, 403);
      assert.equal((await call(candidate, 'GET', `/media/${mediaId}`)).status, 403);
      assert.equal((await call(candidate, 'POST', '/media', form)).status, 403);
      assert.equal((await call(candidate, 'DELETE', `/media/${mediaId}`)).status, 403);
      assert.equal((await call(candidate, 'PATCH', `/media/${mediaId}/sharing`, { sharedWithDepartments: [] })).status, 403);
      assert.equal((await call(candidate, 'POST', '/photo-processing', {})).status, 403);
    }
    assert.equal(await MediaModel.countDocuments(), 1);
  });
}

test('Admin and Super Admin keep full media access through the real app', async () => {
  for (const roleKey of ['admin', 'super_admin']) {
    const user = await createTestUser({ roleKey, email: `media-cap-core-${roleKey}@example.test` });
    const token = signAccessToken(user, await RoleModel.findOne({ key: roleKey }).lean());
    const res = await call(token, 'GET', '/media');
    assert.equal(res.status, 200, roleKey);
    assert.equal((await res.json()).data.length, 1);
    assert.equal((await call(token, 'GET', `/media/${mediaId}`)).status, 200);
  }
});
