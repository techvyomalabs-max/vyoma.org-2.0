// Department-wise analytics authorisation on every analytics endpoint:
// status, reports, refresh, exports and scheduled-report management.
// Google is NEVER contacted (in-process mock); the database is a throwaway
// in-memory MongoDB owned by this file. The Marketing analytics permissions
// are PROPOSED (grant set v4) and exist here only as request fixtures; the
// approved permission cap does not grant them to any real session.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createAnalyticsRouter, defaultAnalyticsDeps } from './analytics.routes.js';
import { createAnalyticsCache, createQuotaGuard } from './analyticsAdapters.js';
import { createGoogleMock } from './__fixtures__/googleMock.js';
import { UserModel } from '../auth/user.model.js';
import { RoleModel } from '../auth/role.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const READY_ENV = {
  ANALYTICS_LIVE: 'enabled',
  GA4_PROPERTY_ID: '123456789',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'analytics-reader@test-project.iam.gserviceaccount.com',
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.replace(/\n/g, '\\n'),
  DEPARTMENT_ADMIN_ROLLOUT: 'enabled',
};
const superId = new mongoose.Types.ObjectId();
const persona = (roleKey, permissions, id = new mongoose.Types.ObjectId()) => ({ id: String(id), email: `${roleKey}@example.test`, roleKey, permissions });

// [label, user, expected { read, export, schedules }]
const MATRIX = [
  ['Super Admin', persona('super_admin', ['*'], superId), { read: true, export: true, schedules: true }],
  ['Marketing Admin with analytics read, export and schedules', persona('marketing_admin', ['marketing:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage']), { read: true, export: true, schedules: true }],
  ['Marketing Admin with analytics read and export', persona('marketing_admin', ['marketing:dashboard', 'analytics:read', 'analytics:export']), { read: true, export: true, schedules: false }],
  ['Marketing Admin with analytics read only', persona('marketing_admin', ['marketing:dashboard', 'analytics:read']), { read: true, export: false, schedules: false }],
  ['Marketing Admin with schedules but no export', persona('marketing_admin', ['marketing:dashboard', 'analytics:read', 'analytics:schedules:manage']), { read: true, export: false, schedules: false }],
  ['Marketing Admin, dashboard only (approved cap)', persona('marketing_admin', ['marketing:dashboard']), { read: false, export: false, schedules: false }],
  ['Admin holding analytics permissions', persona('admin', ['content:read', 'content:write', 'analytics:read', 'analytics:export', 'analytics:schedules:manage']), { read: false, export: false, schedules: false }],
  ['Finance Admin holding analytics permissions', persona('finance_admin', ['finance:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage']), { read: false, export: false, schedules: false }],
  ['HR Admin holding analytics permissions', persona('hr_admin', ['hr:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage']), { read: false, export: false, schedules: false }],
  ['Blog Editor holding analytics permissions', persona('blog_editor', ['blog:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage']), { read: false, export: false, schedules: false }],
];

let mem;
before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
});
after(async () => {
  await mongoose.disconnect();
  await mem.stop();
});
beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname, 'only the in-memory database');
  await mongoose.connection.dropDatabase();
  await RoleModel.create([{ key: 'super_admin', name: 'Super Admin', permissions: ['*'] }]);
  await UserModel.create([{ _id: superId, name: 'Super', email: 'super@example.test', passwordHash: 'x', roleKey: 'super_admin' }]);
});

async function withApp(user, fn) {
  const mock = createGoogleMock();
  const deps = { ...defaultAnalyticsDeps({ env: READY_ENV, transport: mock.transport }), cache: createAnalyticsCache(), quota: createQuotaGuard({ maxPerMinute: 10000 }), today: () => '2026-12-17', donations: null };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = user; next(); });
  app.use('/api/v1/admin/analytics', createAnalyticsRouter({ resolveDeps: () => deps }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1/admin/analytics`;
  const call = async (method, path, body) => (await fetch(`${base}${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })).status;
  try {
    await fn(call, mock);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const SCHEDULE = { name: 'Weekly overview', module: 'website-overview', range: 'last7', compare: 'previous_period', filters: {}, format: 'pdf', frequency: 'weekly', dayOfWeek: 1, timeOfDay: '09:00', timeZone: 'Asia/Kolkata', recipients: [String(superId)] };

for (const [label, user, expected] of MATRIX) {
  test(`analytics access matrix (server): ${label}`, async () => {
    await withApp(user, async (call, mock) => {
      const ok = (allowed, status = 200) => (allowed ? status : 403);
      const got = {
        status: await call('GET', '/status'),
        report: await call('GET', '/modules/website-overview?range=last7'),
        refresh: await call('GET', '/modules/website-overview?range=last7&refresh=1'),
        export: await call('GET', '/exports/website-overview?format=csv&range=last7'),
        listSchedules: await call('GET', '/schedules'),
        createSchedule: await call('POST', '/schedules', SCHEDULE),
      };
      assert.deepEqual(got, {
        status: ok(expected.read),
        report: ok(expected.read),
        refresh: ok(expected.read),
        export: ok(expected.export),
        listSchedules: ok(expected.schedules),
        // Super Admin may address any authorised administrator. A Marketing
        // manager passes authorisation but may address only Marketing accounts
        // that can read and export, and none can under the approved cap, so a
        // Super Admin recipient is refused as a recipient (422), not as a caller (403).
        createSchedule: !expected.schedules ? 403 : user.roleKey === 'super_admin' ? 201 : 422,
      });
      if (!expected.read) assert.equal(mock.calls.length, 0, 'a refused session never reaches Google');
    });
  });
}
