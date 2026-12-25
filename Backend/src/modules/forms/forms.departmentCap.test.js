// Production permission cap preservation for forms: through the REAL app
// (real requireAuth, real cap), department administrators cannot reach any
// forms endpoint today -- even with forms permissions stored on their role
// records prematurely, or a token minted to carry them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { RoleModel } from '../auth/role.model.js';
import { signAccessToken } from '../auth/auth.service.js';
import { FormSubmissionModel } from './formSubmission.model.js';
import { env as appEnv } from '../../config/env.js';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';

// These tests exercise department sessions with department access ENABLED
// (SEC-001). The disabled default is covered by auth/departmentRollout.test.js.
process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

const FORMS_PERMISSIONS = {
  hr_admin: ['forms:hr:read', 'forms:hr:update'],
  marketing_admin: ['forms:marketing:read', 'forms:marketing:update'],
  finance_admin: ['forms:finance:read', 'forms:finance:update'],
  blog_editor: [],
};
let env;
let careersId;

before(async () => {
  env = await setupTestEnv();
  careersId = String((await FormSubmissionModel.create({ formKey: 'contact', values: { name: 'c', email: 'c@example.test', message: 'm', subject: 'Careers' } }))._id);
  for (const [key, permissions] of Object.entries(FORMS_PERMISSIONS)) {
    if (permissions.length) await RoleModel.updateOne({ key }, { $addToSet: { permissions: { $each: permissions } } });
  }
});

after(async () => {
  await teardownTestEnv(env);
});

function call(token, method, path, body) {
  const headers = { authorization: `Bearer ${token}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${env.baseUrl}/api/v1/admin/forms${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

for (const roleKey of Object.keys(FORMS_PERMISSIONS)) {
  test(`${roleKey}: capped session is refused on every forms endpoint`, async () => {
    const user = await createTestUser({ roleKey, email: `forms-cap-${roleKey}@example.test` });
    const role = await RoleModel.findOne({ key: roleKey }).lean();
    const token = signAccessToken(user, role);
    assert.equal(jwt.decode(token).permissions.length, 1, 'only the dashboard permission is issued');
    const forged = jwt.sign(
      { sub: String(user._id), email: user.email, roleKey, permissions: [...FORMS_PERMISSIONS[roleKey], 'forms:read', 'forms:write', '*'] },
      appEnv.auth.accessTokenSecret,
      { expiresIn: '15m' }
    );
    for (const candidate of [token, forged]) {
      assert.equal((await call(candidate, 'GET', '/')).status, 403);
      assert.equal((await call(candidate, 'GET', `/${careersId}`)).status, 403);
      assert.equal((await call(candidate, 'PATCH', `/${careersId}`, { status: 'handled' })).status, 403);
    }
    assert.equal((await FormSubmissionModel.findById(careersId).lean()).status, 'new');
  });
}

test('Admin and Super Admin keep full forms access through the real app', async () => {
  for (const roleKey of ['admin', 'super_admin']) {
    const user = await createTestUser({ roleKey, email: `forms-cap-core-${roleKey}@example.test` });
    const token = signAccessToken(user, await RoleModel.findOne({ key: roleKey }).lean());
    const res = await call(token, 'GET', '/');
    assert.equal(res.status, 200, roleKey);
    assert.equal((await res.json()).meta.total, 1);
  }
});
