// Employee records through the REAL application (real requireAuth, real
// permission cap, real /api/v1/admin mount): the HR record permissions are
// blocked in the department permission catalogue, so no hr_admin session
// can reach any HR record endpoint today -- even with the permissions
// stored on its role record prematurely, or a token minted to carry them.
// No private storage adapter is registered here, exactly as on a real
// server, so the document endpoints fail closed even for the Super Admin.
// The module itself is disabled by hrRecordsActivation.js; this file enables
// it through the test-only override (refused in production) so the
// permission cap and storage fail-closed checks behind the switch stay
// covered. The disabled state is verified in hrRecords.activation.test.js.
// Throwaway in-memory MongoDB; nothing is activated or approved.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { RoleModel } from '../auth/role.model.js';
import { signAccessToken } from '../auth/auth.service.js';
import { effectivePermissions } from '../auth/departmentAccess.js';
import { DEPARTMENT_PERMISSION_CATALOGUE } from '../auth/departmentPermissionGrants.js';
import { KNOWN_PERMISSION_ENVIRONMENTS } from '../auth/departmentPermissionEnvironment.js';
import { env as appEnv } from '../../config/env.js';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';
import { isHrDocumentStorageConfigured } from './hrDocumentStorage.js';
import { HR_RECORD_PERMISSIONS } from './hrRecords.access.js';
import { overrideHrRecordsEnabledForTests } from './hrRecordsActivation.js';

process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

const ALL_HR = Object.values(HR_RECORD_PERMISSIONS);
let env;

before(async () => {
  overrideHrRecordsEnabledForTests(true);
  env = await setupTestEnv();
  await RoleModel.updateOne({ key: 'hr_admin' }, { $addToSet: { permissions: { $each: ALL_HR } } });
});

after(async () => {
  overrideHrRecordsEnabledForTests(null);
  await teardownTestEnv(env);
});

function call(token, method, path, body) {
  const headers = { authorization: `Bearer ${token}` };
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  return fetch(`${env.baseUrl}/api/v1/admin/hr-records${path}`, { method, headers, body: payload });
}

const pdfForm = () => {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from('%PDF-1.4\nsynthetic')], { type: 'application/pdf' }), 'x.pdf');
  return form;
};

test('the HR record permissions stay blocked and are capped away in every known environment', () => {
  for (const permission of ALL_HR) {
    assert.ok(DEPARTMENT_PERMISSION_CATALOGUE[permission]?.blockedReason, `${permission} must remain blocked`);
  }
  for (const environment of [...KNOWN_PERMISSION_ENVIRONMENTS, null, 'production']) {
    const effective = effectivePermissions('hr_admin', ['hr:dashboard', ...ALL_HR], environment);
    for (const permission of ALL_HR) assert.ok(!effective.includes(permission), `${permission} granted in ${environment}`);
  }
});

test('starting the application creates no HR collection; no private storage is configured', async () => {
  const names = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name);
  assert.ok(!names.includes('employeerecords'));
  assert.ok(!names.includes('hrdocuments'));
  assert.equal(isHrDocumentStorageConfigured(), false);
});

test('hr_admin is refused on every HR record endpoint, with stored permissions or a forged token', async () => {
  const user = await createTestUser({ roleKey: 'hr_admin', email: 'hr-cap@example.test' });
  const token = signAccessToken(user, await RoleModel.findOne({ key: 'hr_admin' }).lean());
  const forged = jwt.sign(
    { sub: String(user._id), email: user.email, roleKey: 'hr_admin', permissions: [...ALL_HR, '*'] },
    appEnv.auth.accessTokenSecret,
    { expiresIn: '15m' }
  );
  const id = String(new mongoose.Types.ObjectId());
  for (const candidate of [token, forged]) {
    const results = [
      await call(candidate, 'GET', ''),
      await call(candidate, 'GET', `/${id}`),
      await call(candidate, 'POST', '', { employeeCode: 'TEST-001', fullName: 'Test Employee 1' }),
      await call(candidate, 'PATCH', `/${id}`, { revision: 1, designation: 'X' }),
      await call(candidate, 'GET', `/${id}/documents`),
      await call(candidate, 'POST', `/${id}/documents`, pdfForm()),
      await call(candidate, 'GET', `/${id}/documents/${id}/download`),
    ];
    for (const res of results) assert.equal(res.status, 403);
  }
  const names = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name);
  assert.ok(!names.includes('employeerecords'));
});

test('core admin is refused; Super Admin reaches records, but documents fail closed without private storage', async () => {
  const admin = await createTestUser({ roleKey: 'admin', email: 'hr-cap-admin@example.test' });
  const adminToken = signAccessToken(admin, await RoleModel.findOne({ key: 'admin' }).lean());
  assert.equal((await call(adminToken, 'GET', '')).status, 403);

  const superAdmin = await createTestUser({ roleKey: 'super_admin', email: 'hr-cap-super@example.test' });
  const superToken = signAccessToken(superAdmin, await RoleModel.findOne({ key: 'super_admin' }).lean());
  const list = await call(superToken, 'GET', '');
  assert.equal(list.status, 200);
  const created = await call(superToken, 'POST', '', { employeeCode: 'TEST-001', fullName: 'Test Employee 1' });
  assert.equal(created.status, 201);
  const { id } = (await created.json()).data;
  const up = await call(superToken, 'POST', `/${id}/documents`, pdfForm());
  assert.equal(up.status, 503);
  assert.equal((await up.json()).code, 'HR_STORAGE_NOT_CONFIGURED');
  const down = await call(superToken, 'GET', `/${id}/documents/${String(new mongoose.Types.ObjectId())}/download`);
  assert.equal(down.status, 503);
  assert.equal(await mongoose.connection.collection('media').countDocuments(), 0);
});
