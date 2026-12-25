// Employee records and private HR documents are DISABLED until management
// approves activation (hrRecordsActivation.js). Verified through the REAL
// application (real requireAuth, real /api/v1/admin mount): every role --
// the core Super Admin included -- receives 403 HR_RECORDS_NOT_ACTIVATED on
// every route, before validation, body parsing, rate limiting, database
// access or audit writes. The switch cannot be turned on in production.
// Throwaway in-memory MongoDB; nothing is activated or approved.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { RoleModel } from '../auth/role.model.js';
import { signAccessToken } from '../auth/auth.service.js';
import { env as appEnv } from '../../config/env.js';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { HR_RECORD_PERMISSIONS } from './hrRecords.access.js';
import { hrRecordsAdminRouter } from './hrRecords.routes.js';
import {
  HR_RECORDS_ENABLED,
  HR_RECORDS_NOT_ACTIVATED_CODE,
  isHrRecordsEnabled,
  overrideHrRecordsEnabledForTests,
  requireHrRecordsActivated,
} from './hrRecordsActivation.js';

process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';

const ALL_HR = Object.values(HR_RECORD_PERMISSIONS);
let env;

before(async () => {
  overrideHrRecordsEnabledForTests(null);
  env = await setupTestEnv();
  // Store the HR record permissions on the role prematurely: the switch
  // must refuse regardless of what a role record or token carries.
  await RoleModel.updateOne({ key: 'hr_admin' }, { $addToSet: { permissions: { $each: ALL_HR } } });
});

after(async () => {
  overrideHrRecordsEnabledForTests(null);
  await teardownTestEnv(env);
});

function call(token, method, path, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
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

let userCounter = 0;
async function tokenFor(roleKey) {
  userCounter += 1;
  const user = await createTestUser({ roleKey, email: `hr-activation-${roleKey}-${userCounter}@example.test` });
  return { user, token: signAccessToken(user, await RoleModel.findOne({ key: roleKey }).lean()) };
}

function endpoints() {
  const id = String(new mongoose.Types.ObjectId());
  const documentId = String(new mongoose.Types.ObjectId());
  return [
    ['list', 'GET', ''],
    ['list with query', 'GET', '?q=anything&status=active&page=1'],
    ['detail', 'GET', `/${id}`],
    ['create', 'POST', '', { employeeCode: 'TEST-001', fullName: 'Test Employee 1' }],
    ['create (invalid body)', 'POST', '', { unexpected: true }],
    ['update', 'PATCH', `/${id}`, { revision: 1, designation: 'X' }],
    ['documents list', 'GET', `/${id}/documents`],
    ['documents upload', 'POST', `/${id}/documents`, pdfForm()],
    ['documents download', 'GET', `/${id}/documents/${documentId}/download`],
  ];
}

async function collectionNames() {
  return (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name);
}

test('the switch is a code constant that is off, and no environment variable turns it on', () => {
  assert.equal(HR_RECORDS_ENABLED, false);
  const saved = process.env.HR_RECORDS_ENABLED;
  process.env.HR_RECORDS_ENABLED = 'true';
  try {
    assert.equal(isHrRecordsEnabled(), false);
  } finally {
    if (saved === undefined) delete process.env.HR_RECORDS_ENABLED;
    else process.env.HR_RECORDS_ENABLED = saved;
  }
});

test('the activation gate is mounted ahead of every HR route, after only the no-store header', () => {
  const layers = hrRecordsAdminRouter.stack;
  assert.equal(layers[0].route, undefined);
  assert.equal(layers[1].route, undefined);
  assert.equal(layers[1].handle, requireHrRecordsActivated);
  assert.ok(layers.slice(2).every((layer) => layer.route), 'every later layer is a route');
});

test('Super Admin, hr_admin, core admin and other roles all receive 403 HR_RECORDS_NOT_ACTIVATED on every route', async () => {
  const auditBefore = await AuditLogModel.countDocuments();
  const roles = ['super_admin', 'hr_admin', 'admin', 'finance_admin', 'marketing_admin', 'blog_editor'];
  const tokens = [];
  for (const roleKey of roles) {
    const { user, token } = await tokenFor(roleKey);
    tokens.push([roleKey, token]);
    if (roleKey === 'hr_admin') {
      const forged = jwt.sign(
        { sub: String(user._id), email: user.email, roleKey: 'hr_admin', permissions: [...ALL_HR, '*'] },
        appEnv.auth.accessTokenSecret,
        { expiresIn: '15m' }
      );
      tokens.push(['hr_admin (forged token)', forged]);
    }
  }
  for (const [label, token] of tokens) {
    for (const [name, method, path, body] of endpoints()) {
      const res = await call(token, method, path, body);
      assert.equal(res.status, 403, `${label} ${name}`);
      assert.equal(res.headers.get('cache-control'), 'no-store, private', `${label} ${name} Cache-Control`);
      const json = await res.json();
      assert.equal(json.code, HR_RECORDS_NOT_ACTIVATED_CODE, `${label} ${name}`);
      assert.equal(json.success, false);
    }
  }

  const names = await collectionNames();
  assert.ok(!names.includes('employeerecords'), 'no employee record collection is created');
  assert.ok(!names.includes('hrdocuments'), 'no HR document collection is created');
  assert.equal(await AuditLogModel.countDocuments({ action: /^hr_/ }), 0, 'nothing is audited');
  assert.equal(await AuditLogModel.countDocuments(), auditBefore, 'no audit entry of any kind is written');
});

test('repeated uploads while disabled never reach the rate limiter (always 403, never 429)', async () => {
  const { token } = await tokenFor('super_admin');
  const id = String(new mongoose.Types.ObjectId());
  for (let i = 0; i < 35; i += 1) {
    const res = await call(token, 'POST', `/${id}/documents`, pdfForm());
    assert.equal(res.status, 403, `upload attempt ${i + 1}`);
    assert.equal((await res.json()).code, HR_RECORDS_NOT_ACTIVATED_CODE);
  }
});

test('anonymous callers still receive 401 from requireAuth, before the gate', async () => {
  const res = await call(null, 'GET', '');
  assert.equal(res.status, 401);
});

test('the switch cannot be turned on in production, and a pre-existing test override is ignored there', () => {
  const saved = process.env.NODE_ENV;
  overrideHrRecordsEnabledForTests(true);
  try {
    process.env.NODE_ENV = 'production';
    assert.throws(() => overrideHrRecordsEnabledForTests(true), /cannot be overridden in production/);
    assert.throws(() => overrideHrRecordsEnabledForTests(null), /cannot be overridden in production/);
    assert.equal(isHrRecordsEnabled(), false, 'production always uses the code constant');
  } finally {
    if (saved === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = saved;
    overrideHrRecordsEnabledForTests(null);
  }
  assert.equal(isHrRecordsEnabled(), false);
  assert.throws(() => overrideHrRecordsEnabledForTests('true'), /must be true, false or null/);
});
