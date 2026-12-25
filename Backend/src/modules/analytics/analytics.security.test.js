// Analytics security and scheduled delivery: schedule permissions (read +
// export + schedules), recipient checks at save, enable and run time, report
// time zone validation, request rate limits, scheduler lifecycle and the mail
// delivery adapter.
//
// Side effects: a throwaway in-memory MongoDB owned by this file; HTTP only
// to an ephemeral 127.0.0.1 server. Google is never contacted (in-process
// mock transport). No email is ever sent: every delivery uses a stub
// sendMail, and the real mailer is never called.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createAnalyticsRouter, defaultAnalyticsDeps, ANALYTICS_RATE_LIMITS } from './analytics.routes.js';
import { analyticsAccessFor, canManageSchedules, canReceiveReports } from './analyticsAccess.js';
import { readAnalyticsConfig, resolveAnalyticsTimeZone, DEFAULT_ANALYTICS_TIME_ZONE } from './analyticsConfig.js';
import { createDonationTotals } from './analyticsDonations.js';
import { createAnalyticsCache, createQuotaGuard } from './analyticsAdapters.js';
import { createGoogleMock } from './__fixtures__/googleMock.js';
import { runDueSchedules, startAnalyticsReportScheduler, authorisedRecipients } from './analyticsSchedules.js';
import { createReportMailDelivery, mailDeliveryState, startScheduledAnalyticsReports } from './analyticsReportDelivery.js';
import { AnalyticsReportScheduleModel, AnalyticsReportRunModel } from './analyticsSchedule.model.js';
import { UserModel } from '../auth/user.model.js';
import { RoleModel } from '../auth/role.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const SA_EMAIL = 'analytics-reader@test-project.iam.gserviceaccount.com';
const READY_ENV = { ANALYTICS_LIVE: 'enabled', GA4_PROPERTY_ID: '123456789', GOOGLE_SERVICE_ACCOUNT_EMAIL: SA_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.replace(/\n/g, '\\n'), SEARCH_CONSOLE_SITE_URL: 'sc-domain:example.org', DEPARTMENT_ADMIN_ROLLOUT: 'enabled' };
const DELIVERY_ENV = { ...READY_ENV, ANALYTICS_SCHEDULED_REPORTS: 'enabled' };
const SECRETS = [privateKey.split('\n')[1], SA_EMAIL, 'mock-access-token-secret'];

const ids = { super: new mongoose.Types.ObjectId(), super2: new mongoose.Types.ObjectId(), marketing: new mongoose.Types.ObjectId(), disabled: new mongoose.Types.ObjectId() };
const stub = (key, roleKey, permissions) => ({ id: String(ids[key] || new mongoose.Types.ObjectId()), email: `${key}@example.test`, roleKey, permissions });
const MARKETING = ['marketing:dashboard'];
const USERS = {
  super: stub('super', 'super_admin', ['*']),
  marketingRead: stub('marketing', 'marketing_admin', [...MARKETING, 'analytics:read']),
  marketingSchedulesNoExport: stub('marketing', 'marketing_admin', [...MARKETING, 'analytics:read', 'analytics:schedules:manage']),
  marketingManager: stub('marketing', 'marketing_admin', [...MARKETING, 'analytics:read', 'analytics:export', 'analytics:schedules:manage']),
  other: stub('other', 'marketing_admin', [...MARKETING, 'analytics:read']),
};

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
  await AnalyticsReportRunModel.syncIndexes();
  await RoleModel.create([
    { key: 'super_admin', name: 'Super Admin', permissions: ['*'] },
    // Stored permissions beyond the approved cap: the cap removes the analytics permissions.
    { key: 'marketing_admin', name: 'Marketing Team Admin', permissions: ['marketing:dashboard', 'analytics:read', 'analytics:export'] },
  ]);
  await UserModel.create([
    { _id: ids.super, name: 'Super', email: 'super@example.test', passwordHash: 'x', roleKey: 'super_admin' },
    { _id: ids.super2, name: 'Second', email: 'second@example.test', passwordHash: 'x', roleKey: 'super_admin' },
    { _id: ids.marketing, name: 'Marketing', email: 'marketing@example.test', passwordHash: 'x', roleKey: 'marketing_admin' },
    { _id: ids.disabled, name: 'Former', email: 'former@example.test', passwordHash: 'x', roleKey: 'super_admin', status: 'disabled' },
  ]);
});

function readyDeps(extra = {}) {
  const mock = createGoogleMock();
  const deps = defaultAnalyticsDeps({ env: READY_ENV, transport: mock.transport });
  return { mock, deps: { ...deps, cache: createAnalyticsCache(), quota: createQuotaGuard(), today: () => '2026-12-17', donations: { totals: async () => [] }, ...extra } };
}

async function withApp(resolveDeps, fn, routerOptions = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { const k = req.get('x-test-user'); if (k) req.user = USERS[k]; next(); });
  app.use('/api/v1/admin/analytics', createAnalyticsRouter({ resolveDeps, ...routerOptions }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1/admin/analytics`;
  const call = async (who, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { ...(who ? { 'x-test-user': who } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* binary export */ }
    return { status: res.status, body: json, text, headers: res.headers };
  };
  try {
    await fn(call);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

// Captures everything written to the console while `fn` runs.
async function captureConsole(fn) {
  const lines = [];
  const original = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  for (const k of Object.keys(original)) console[k] = (...args) => lines.push(args.map(String).join(' '));
  try {
    const result = await fn();
    return { result, output: lines.join('\n') };
  } finally {
    Object.assign(console, original);
  }
}

const scheduleBody = (over = {}) => ({ name: 'Weekly overview', module: 'website-overview', range: 'last7', compare: 'previous_period', filters: {}, format: 'csv', frequency: 'weekly', dayOfWeek: 1, timeOfDay: '09:00', timeZone: 'Asia/Kolkata', recipients: [String(ids.super)], ...over });
const AT = new Date('2026-12-21T03:30:00Z');
const NOW = () => new Date('2026-12-21T03:31:00Z');
const makeSchedule = (over = {}) => AnalyticsReportScheduleModel.create({ ...scheduleBody(), recipients: [ids.super], enabled: true, department: 'core', nextRunAt: AT, ...over });

// --- Permission rules ----------------------------------------------------------------------------

test('access rules: schedule management needs read, export and schedules; recipients need read and export; Super Admin keeps full access', () => {
  const noExport = analyticsAccessFor(USERS.marketingSchedulesNoExport);
  assert.equal(noExport.read, true);
  assert.equal(noExport.export, false);
  assert.equal(noExport.schedules, false, 'analytics:schedules:manage without analytics:export grants nothing');
  assert.equal(canManageSchedules(noExport), false);
  assert.equal(canReceiveReports(noExport), false);
  assert.equal(canManageSchedules(analyticsAccessFor(USERS.marketingRead)), false);
  assert.equal(canReceiveReports(analyticsAccessFor(USERS.marketingRead)), false, 'read alone never receives report files');
  const manager = analyticsAccessFor(USERS.marketingManager);
  assert.equal(canManageSchedules(manager), true);
  assert.equal(canReceiveReports(manager), true);
  const admin = analyticsAccessFor(USERS.super);
  assert.deepEqual([canManageSchedules(admin), canReceiveReports(admin), admin.configure], [true, true, true]);
  assert.equal(canManageSchedules(null), false);
  assert.equal(canReceiveReports(undefined), false);
  assert.equal(analyticsAccessFor({ roleKey: 'finance_admin', permissions: ['analytics:read', 'analytics:export', 'analytics:schedules:manage'] }), null);
});

test('schedule management without export is refused on list, options, create, edit, enable and run history', async () => {
  const { deps } = readyDeps();
  const existing = await makeSchedule({ department: 'marketing', enabled: false });
  await withApp(() => deps, async (call) => {
    const status = (await call('marketingSchedulesNoExport', 'GET', '/status')).body.data;
    assert.deepEqual(status.capabilities, { export: false, schedules: false, configure: false });
    const attempts = [
      ['GET', '/schedules'],
      ['GET', '/schedules/options'],
      ['POST', '/schedules', scheduleBody({ recipients: [String(ids.marketing)] })],
      ['PATCH', `/schedules/${existing._id}`, { version: 1, format: 'pdf' }],
      ['POST', `/schedules/${existing._id}/enable`, { version: 1 }],
      ['GET', `/schedules/${existing._id}/runs`],
    ];
    for (const [method, path, body] of attempts) {
      // eslint-disable-next-line no-await-in-loop
      const res = await call('marketingSchedulesNoExport', method, path, body);
      assert.equal(res.status, 403, `${method} ${path}`);
    }
    const after = await AnalyticsReportScheduleModel.findById(existing._id).lean();
    assert.equal(after.enabled, false);
    assert.equal(after.format, 'csv');
    assert.equal(after.version, 1);
    // The same manager with export may open schedule management.
    assert.equal((await call('marketingManager', 'GET', '/schedules')).status, 200);
  });
});

test('recipients: checked on create, on every edit and on enable; Marketing managers may address Marketing accounts only', async () => {
  const { deps } = readyDeps();
  await withApp(() => deps, async (call) => {
    // The Marketing account's stored analytics permissions are removed by the
    // approved dashboard-only cap, so it can never receive report files.
    const capped = await call('super', 'POST', '/schedules', scheduleBody({ recipients: [String(ids.marketing)] }));
    assert.equal(capped.status, 422);
    assert.equal(capped.body.code, 'RECIPIENT_NOT_AUTHORISED');
    assert.equal((await call('marketingManager', 'POST', '/schedules', scheduleBody())).body.code, 'RECIPIENT_NOT_AUTHORISED', 'a Super Admin is not a Marketing recipient');
    const options = (await call('marketingManager', 'GET', '/schedules/options')).body.data;
    assert.deepEqual(options.recipients, [], 'no Marketing account currently holds read and export');

    const created = (await call('super', 'POST', '/schedules', scheduleBody({ recipients: [String(ids.super), String(ids.super2)] }))).body.data;
    assert.equal(created.enabled, false);
    // A recipient loses access after the schedule was saved.
    await UserModel.updateOne({ _id: ids.super2 }, { $set: { status: 'disabled' } });
    const edit = await call('super', 'PATCH', `/schedules/${created.id}`, { version: 1, name: 'Renamed' });
    assert.equal(edit.status, 422, 'an edit re-checks the unchanged recipient list');
    assert.equal(edit.body.code, 'RECIPIENT_NOT_AUTHORISED');
    const enable = await call('super', 'POST', `/schedules/${created.id}/enable`, { version: 1 });
    assert.equal(enable.status, 422, 'enabling re-checks recipients');
    assert.equal((await AnalyticsReportScheduleModel.findById(created.id).lean()).enabled, false);
    // Disabling is always possible, so a schedule can be stopped safely.
    assert.equal((await call('super', 'POST', `/schedules/${created.id}/disable`, { version: 1 })).status, 200);
    const fixed = await call('super', 'PATCH', `/schedules/${created.id}`, { version: 2, recipients: [String(ids.super)] });
    assert.equal(fixed.status, 200);
    assert.equal((await call('super', 'POST', `/schedules/${created.id}/enable`, { version: 3 })).body.data.enabled, true);
  });
});

test('recipient re-check at run time: only active accounts with read and export; a Marketing schedule only reaches Marketing accounts', async () => {
  const { deps, mock } = readyDeps();
  const sent = [];
  const deliver = async (mail) => { sent.push(mail); };

  // Core schedule: one valid recipient, one disabled, one capped Marketing account.
  await makeSchedule({ recipients: [ids.super, ids.disabled, ids.marketing] });
  const [core] = await runDueSchedules({ deps, deliver, owner: 'run-a', now: NOW, env: READY_ENV });
  assert.equal(core.status, 'succeeded');
  assert.deepEqual(sent[0].to, ['super@example.test']);
  const audit = await AuditLogModel.findOne({ action: 'analytics.schedule.delivered' }).lean();
  assert.equal(audit.details.recipientCount, 1);
  assert.equal(audit.details.recipientsDropped, 2);

  // Marketing schedule whose stored recipient is a Super Admin (for example
  // written before this rule): dropped at run time, nothing generated or sent.
  await AnalyticsReportScheduleModel.deleteMany({});
  await makeSchedule({ department: 'marketing', recipients: [ids.super] });
  const callsBefore = mock.calls.length;
  const [marketing] = await runDueSchedules({ deps, deliver, owner: 'run-b', now: NOW, env: READY_ENV });
  assert.equal(marketing.status, 'failed');
  assert.equal(marketing.errorCode, 'NO_AUTHORISED_RECIPIENTS');
  assert.equal(mock.calls.length, callsBefore, 'no report is generated without an authorised recipient');
  assert.equal(sent.length, 1);

  const direct = await authorisedRecipients([String(ids.super), String(ids.marketing)], { env: READY_ENV, marketingOnly: true });
  assert.deepEqual(direct.authorised, []);
});

// --- Report time zone ----------------------------------------------------------------------------

test('ANALYTICS_TIMEZONE: valid zones are used, an invalid zone falls back safely and is reported by name only', async () => {
  assert.deepEqual(resolveAnalyticsTimeZone({}), { timeZone: DEFAULT_ANALYTICS_TIME_ZONE, valid: true, configured: false });
  assert.deepEqual(resolveAnalyticsTimeZone({ ANALYTICS_TIMEZONE: ' Europe/London ' }), { timeZone: 'Europe/London', valid: true, configured: true });
  for (const bad of ['Mars/Base', 'Asia Kolkata', 'x'.repeat(100), '../../etc/passwd']) {
    const zone = resolveAnalyticsTimeZone({ ANALYTICS_TIMEZONE: bad });
    assert.equal(zone.valid, false, JSON.stringify(bad).slice(0, 40));
    assert.equal(zone.timeZone, DEFAULT_ANALYTICS_TIME_ZONE);
  }
  const notLive = readAnalyticsConfig({ ANALYTICS_TIMEZONE: 'Mars/Base' });
  assert.equal(notLive.state, 'not-connected');
  assert.ok(notLive.status.invalid.includes('ANALYTICS_TIMEZONE'));
  const live = readAnalyticsConfig({ ...READY_ENV, ANALYTICS_TIMEZONE: 'Mars/Base' });
  assert.equal(live.state, 'misconfigured', 'live reports stay off until the zone is corrected');
  assert.equal(live.secrets, null);
  assert.equal(readAnalyticsConfig({ ...READY_ENV, ANALYTICS_TIMEZONE: 'Europe/London' }).state, 'ready');

  // No RangeError at request time.
  const deps = defaultAnalyticsDeps({ env: { ANALYTICS_TIMEZONE: 'Mars/Base' } });
  assert.match(deps.today(), /^\d{4}-\d{2}-\d{2}$/);
  let match = null;
  const model = { aggregate: (pipeline) => { match = pipeline[0].$match; return { option: async () => [] }; } };
  assert.deepEqual(await createDonationTotals({ timeZone: 'Mars/Base', model }).totals({ startDate: '2026-12-01', endDate: '2026-12-01' }), []);
  assert.equal(match.paidAt.$gte.toISOString(), '2026-11-30T18:30:00.000Z', 'default zone used for day boundaries');

  await withApp(() => ({ ...defaultAnalyticsDeps({ env: { ANALYTICS_TIMEZONE: 'Mars/Base' } }), cache: createAnalyticsCache() }), async (call) => {
    const superStatus = await call('super', 'GET', '/status');
    assert.equal(superStatus.status, 200);
    assert.ok(superStatus.body.data.configuration.invalid.includes('ANALYTICS_TIMEZONE'));
    assert.ok(!superStatus.text.includes('Mars/Base'), 'the value itself is never returned');
    const viewer = await call('marketingRead', 'GET', '/status');
    assert.equal(viewer.body.data.configuration, undefined, 'only Super Admin sees configuration names');
    const report = await call('marketingRead', 'GET', '/modules/website-overview');
    assert.equal(report.status, 200, 'an invalid zone never turns a request into a server error');
  });
});

// --- Rate limiting ---------------------------------------------------------------------------------

test('rate limits: per administrator, stricter for exports, 429 with the standard error body', async () => {
  assert.ok(ANALYTICS_RATE_LIMITS.exports < ANALYTICS_RATE_LIMITS.requests);
  const { deps } = readyDeps();
  await withApp(() => deps, async (call) => {
    for (let i = 0; i < 4; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      assert.equal((await call('marketingRead', 'GET', '/status')).status, 200);
    }
    const limited = await call('marketingRead', 'GET', '/status');
    assert.equal(limited.status, 429);
    assert.equal(limited.body.code, 'RATE_LIMITED');
    assert.ok(limited.headers.get('ratelimit-limit') || limited.headers.get('ratelimit'), 'standard rate-limit headers');
    assert.equal((await call('super', 'GET', '/status')).status, 200, 'another administrator has a separate allowance');

    const first = await call('super', 'GET', '/exports/website-overview?format=csv');
    assert.equal(first.status, 200);
    const second = await call('super', 'GET', '/exports/website-overview?format=pdf');
    assert.equal(second.status, 429, 'exports are limited more strictly');
    assert.equal(second.body.code, 'RATE_LIMITED');
    assert.equal(await AuditLogModel.countDocuments({ action: 'analytics.export' }), 1, 'a refused export is never built or audited as an export');
  }, { rateLimits: { requests: 4, exports: 1 } });

  await withApp(() => deps, async (call) => {
    assert.equal((await call(null, 'GET', '/status')).status, 403, 'unauthenticated callers are refused before rate limiting');
  });
});

function assertRetryAfter(limited, windowMs) {
  const header = limited.headers.get('retry-after');
  assert.match(header || '', /^[1-9]\d*$/, 'Retry-After is a positive whole number of seconds');
  const seconds = Number(header);
  assert.ok(seconds >= 1 && seconds <= Math.ceil(windowMs / 1000), `Retry-After ${seconds}s lies within the window`);
  assert.deepEqual(limited.body, {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Too many requests. Please try again later.',
    fieldErrors: { retryAfterSeconds: seconds },
  }, 'the body carries the same number of seconds as the header');
  return seconds;
}

test('rate limits: analytics 429 responses carry Retry-After and the same retryAfterSeconds in the body', async () => {
  const { deps } = readyDeps();
  const windowMs = 60 * 1000;
  await withApp(() => deps, async (call) => {
    for (let i = 0; i < 2; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const ok = await call('marketingRead', 'GET', '/status');
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get('retry-after'), null, 'no Retry-After on an allowed request');
    }
    assertRetryAfter(await call('marketingRead', 'GET', '/status'), windowMs);
    assertRetryAfter(await call('marketingRead', 'GET', '/modules/website-overview'), windowMs);

    assert.equal((await call('super', 'GET', '/exports/website-overview?format=csv')).status, 200);
    assertRetryAfter(await call('super', 'GET', '/exports/website-overview?format=csv'), windowMs);
  }, { rateLimits: { windowMs, requests: 2, exports: 1 } });
});

test('rate limits: the Retry-After value is computed from the reset time and is never below 1 second', async () => {
  const { retryAfterSecondsFor } = await import('../../middleware/rateLimit.js');
  const now = 1_000_000;
  assert.equal(retryAfterSecondsFor({ resetTime: new Date(now + 30_500) }, 60_000, now), 31);
  assert.equal(retryAfterSecondsFor({ resetTime: new Date(now + 1) }, 60_000, now), 1);
  assert.equal(retryAfterSecondsFor({ resetTime: new Date(now) }, 60_000, now), 1, 'a window resetting now still asks for 1 second');
  assert.equal(retryAfterSecondsFor({ resetTime: new Date(now - 5_000) }, 60_000, now), 1);
  assert.equal(retryAfterSecondsFor({}, 900_000, now), 900, 'without a reset time the full window is used');
  assert.equal(retryAfterSecondsFor(undefined, 900_000, now), 900);
});

test('rate limits: limiters that do not opt in keep the original 429 body exactly', async () => {
  const { makeRateLimiter } = await import('../../middleware/rateLimit.js');
  const app = express();
  app.use('/plain', makeRateLimiter({ windowMs: 60_000, max: 1 }), (_req, res) => res.json({ ok: true }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const url = `http://127.0.0.1:${server.address().port}/plain`;
    assert.equal((await fetch(url)).status, 200);
    const limited = await fetch(url);
    assert.equal(limited.status, 429);
    assert.deepEqual(await limited.json(), { success: false, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' }, 'no fieldErrors are added');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// --- Scheduler lifecycle --------------------------------------------------------------------------

test('scheduler: never starts unless ANALYTICS_SCHEDULED_REPORTS is exactly enabled and delivery is supplied', async () => {
  const { deps } = readyDeps();
  await makeSchedule();
  let delivered = 0;
  const deliver = async () => { delivered += 1; };
  for (const env of [{}, { ANALYTICS_SCHEDULED_REPORTS: '' }, { ANALYTICS_SCHEDULED_REPORTS: 'true' }, { ANALYTICS_SCHEDULED_REPORTS: 'Enabled' }, { ANALYTICS_SCHEDULED_REPORTS: ' enabled' }]) {
    const handle = startAnalyticsReportScheduler({ deps: () => deps, deliver, env });
    assert.equal(handle.enabled, false, JSON.stringify(env));
    assert.equal(handle.runOnce, undefined);
    // eslint-disable-next-line no-await-in-loop
    await handle.stop();
  }
  assert.equal(startAnalyticsReportScheduler({ deps: () => deps, env: DELIVERY_ENV }).enabled, false, 'no delivery function, no scheduler');

  const logs = [];
  const logger = { log: (m) => logs.push(m), error: (m) => logs.push(m) };
  const off = startScheduledAnalyticsReports({ env: {}, logger, deliver });
  assert.equal(off.enabled, false);
  await off.stop();
  assert.ok(logs.includes('[server] scheduled analytics report delivery: disabled (default)'));
  const odd = startScheduledAnalyticsReports({ env: { ANALYTICS_SCHEDULED_REPORTS: 'yes' }, logger, deliver });
  assert.equal(odd.enabled, false);
  assert.ok(logs.includes('[server] scheduled analytics report delivery: disabled (unrecognised value)'));
  assert.equal(delivered, 0);
  assert.equal(await AnalyticsReportRunModel.countDocuments(), 0, 'nothing ran');
});

test('scheduler: when enabled it runs due schedules with the injected delivery and stops cleanly', async () => {
  const { deps } = readyDeps();
  await makeSchedule({ nextRunAt: new Date(Date.now() - 60000) });
  const sent = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const deliver = async (mail) => { await gate; sent.push(mail); };
  const logs = [];
  const handle = startScheduledAnalyticsReports({ env: DELIVERY_ENV, deps: () => deps, deliver, mailState: () => 'configured', logger: { log: (m) => logs.push(m), error: (m) => logs.push(m) } });
  assert.equal(handle.enabled, true);
  assert.ok(logs.includes('[server] scheduled analytics report delivery: enabled (mail configured)'));
  const running = handle.runOnce();
  const stopping = handle.stop();
  let stopped = false;
  stopping.then(() => { stopped = true; });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(stopped, false, 'stop() waits for the run in progress');
  release();
  await Promise.all([running, stopping]);
  assert.equal(sent.length, 1);
  const run = await AnalyticsReportRunModel.findOne().lean();
  assert.equal(run.status, 'succeeded');
  // After stop nothing runs again.
  await AnalyticsReportScheduleModel.updateMany({}, { $set: { nextRunAt: new Date(Date.now() - 1000) } });
  await handle.runOnce();
  assert.equal(sent.length, 1);

  const unconfigured = [];
  const warn = startScheduledAnalyticsReports({ env: DELIVERY_ENV, deps: () => deps, deliver, mailState: () => 'not-configured', logger: { log: (m) => unconfigured.push(m), error: (m) => unconfigured.push(m) } });
  assert.ok(unconfigured.some((m) => /mail is not configured/.test(m)));
  await warn.stop();
});

test('scheduler: an unexpected failure is logged by code only and never escapes the timer', async () => {
  const lines = [];
  const handle = startAnalyticsReportScheduler({
    deps: () => { throw Object.assign(new Error('secret-bearing message SHOULD-NOT-LEAK'), { code: 'DEPS_UNAVAILABLE' }); },
    deliver: async () => {},
    env: DELIVERY_ENV,
    logger: { error: (...a) => lines.push(a.join(' ')) },
  });
  await handle.runOnce();
  await handle.stop();
  assert.equal(lines.length, 1);
  assert.match(lines[0], /DEPS_UNAVAILABLE/);
  assert.ok(!lines[0].includes('SHOULD-NOT-LEAK'));
});

// --- Mail delivery adapter ----------------------------------------------------------------------

const MAIL = () => ({ to: ['super@example.test', 'second@example.test'], subject: 'Website analytics: Website Overview (2026-12-11 to 2026-12-17)', text: 'The scheduled report is attached.', attachments: [{ filename: 'analytics.csv', content: Buffer.from('Active users,REPORT-CONTENT-1234'), contentType: 'text/csv' }] });

test('delivery adapter: one message per recipient through the mailer; only counts are logged', async () => {
  const calls = [];
  const sendMail = async (msg) => { calls.push(msg); return { sent: true, messageId: 'm' }; };
  const logs = [];
  const deliver = createReportMailDelivery({ sendMail, mailState: () => 'configured', env: DELIVERY_ENV, logger: { log: (m) => logs.push(m) } });
  assert.deepEqual(await deliver(MAIL()), { delivered: 2 });
  assert.deepEqual(calls.map((c) => c.to), ['super@example.test', 'second@example.test'], 'recipients never see each other');
  assert.equal(calls[0].attachments[0].filename, 'analytics.csv');
  assert.ok(Buffer.isBuffer(calls[1].attachments[0].content));
  assert.deepEqual(logs, ['[analytics] scheduled report delivery: delivered=2 failed=0']);
});

test('delivery adapter: disabled, unconfigured, invalid provider, failed and partial sends fail with safe codes; nothing is logged but counts', async () => {
  const mail = MAIL();
  const expectCode = async (deliver, code, deliveredCount = 0) => {
    await assert.rejects(deliver(mail), (err) => err.code === code && err.deliveredCount === deliveredCount && !/example\.test|REPORT-CONTENT/.test(err.message));
  };
  let calls = 0;
  const neverCalled = async () => { calls += 1; return { sent: true }; };
  const quiet = { log: () => {} };
  await expectCode(createReportMailDelivery({ sendMail: neverCalled, mailState: () => 'configured', env: READY_ENV, logger: quiet }), 'SCHEDULED_DELIVERY_DISABLED');
  await expectCode(createReportMailDelivery({ sendMail: neverCalled, mailState: () => 'not-configured', env: DELIVERY_ENV, logger: quiet }), 'MAIL_NOT_CONFIGURED');
  await expectCode(createReportMailDelivery({ sendMail: neverCalled, mailState: () => 'provider-invalid', env: DELIVERY_ENV, logger: quiet }), 'MAIL_PROVIDER_INVALID');
  await assert.rejects(createReportMailDelivery({ sendMail: neverCalled, mailState: () => 'configured', env: DELIVERY_ENV, logger: quiet })({ ...mail, to: [] }), { code: 'NO_AUTHORISED_RECIPIENTS' });
  assert.equal(calls, 0, 'the mailer is never reached when delivery is disabled or mail is not configured');

  const logs = [];
  const logger = { log: (m) => logs.push(m) };
  await expectCode(createReportMailDelivery({ sendMail: async () => ({ sent: false, reason: 'send_failed' }), mailState: () => 'configured', env: DELIVERY_ENV, logger }), 'MAIL_SEND_FAILED');
  let n = 0;
  await expectCode(createReportMailDelivery({ sendMail: async () => { n += 1; return n === 1 ? { sent: true } : { sent: false }; }, mailState: () => 'configured', env: DELIVERY_ENV, logger }), 'PARTIAL_DELIVERY', 1);
  await expectCode(createReportMailDelivery({ sendMail: async () => { throw new Error('smtp auth failed for super@example.test REPORT-CONTENT'); }, mailState: () => 'configured', env: DELIVERY_ENV, logger }), 'MAIL_SEND_FAILED');
  assert.ok(logs.every((l) => /^\[analytics\] scheduled report delivery: delivered=\d+ failed=\d+$/.test(l)), logs.join('\n'));

  assert.equal(mailDeliveryState({ mailProvider: null, smtpConfigured: () => false, gmailApiConfigured: () => true }), 'not-configured');
  assert.equal(mailDeliveryState({ mailProvider: null, smtpConfigured: () => true, gmailApiConfigured: () => false }), 'configured');
  assert.equal(mailDeliveryState({ mailProvider: 'gmail-api', smtpConfigured: () => true, gmailApiConfigured: () => false }), 'not-configured');
  assert.equal(mailDeliveryState({ mailProvider: 'gmail-api', smtpConfigured: () => false, gmailApiConfigured: () => true }), 'configured');
  assert.equal(mailDeliveryState({ mailProvider: 'sendgrid', smtpConfigured: () => true, gmailApiConfigured: () => true }), 'provider-invalid');
});

test('scheduled run through the mail adapter: unconfigured mail is a recorded failed run; a delivered run logs and stores no addresses, contents or credentials', async () => {
  const { deps } = readyDeps();
  await makeSchedule({ recipients: [ids.super, ids.super2] });
  const unconfigured = createReportMailDelivery({ sendMail: async () => { throw new Error('must not be called'); }, mailState: () => 'not-configured', env: DELIVERY_ENV, logger: { log: () => {} } });
  const { result: [failed], output: failedOutput } = await captureConsole(() => runDueSchedules({ deps, deliver: unconfigured, owner: 'mail-a', now: NOW, env: DELIVERY_ENV }));
  assert.equal(failed.status, 'failed');
  assert.equal(failed.errorCode, 'MAIL_NOT_CONFIGURED');
  const failedRun = await AnalyticsReportRunModel.findOne({ leaseOwner: 'mail-a' }).lean();
  assert.equal(failedRun.errorCode, 'MAIL_NOT_CONFIGURED');
  assert.equal(failedRun.recipientCount, 0);
  assert.ok(!/example\.test/.test(failedOutput));

  // Next occurrence, mail configured (stub transport).
  await AnalyticsReportScheduleModel.updateMany({}, { $set: { nextRunAt: new Date(AT.getTime() + 1000) } });
  const outbox = [];
  const deliver = createReportMailDelivery({ sendMail: async (msg) => { outbox.push(msg); return { sent: true }; }, mailState: () => 'configured', env: DELIVERY_ENV });
  const { result: [ok], output } = await captureConsole(() => runDueSchedules({ deps, deliver, owner: 'mail-b', now: NOW, env: DELIVERY_ENV }));
  assert.equal(ok.status, 'succeeded');
  assert.equal(outbox.length, 2);
  assert.ok(outbox[0].attachments[0].content.length > 0);
  const reportText = outbox[0].attachments[0].content.toString('utf8');
  assert.ok(reportText.length > 20);
  for (const forbidden of [...SECRETS, 'super@example.test', 'second@example.test', 'Weekly overview', reportText.slice(0, 40)]) {
    assert.ok(!output.includes(forbidden), `console output must not include ${forbidden.slice(0, 30)}`);
  }
  assert.match(output, /delivered=2 failed=0/);
  const stored = JSON.stringify([await AnalyticsReportRunModel.find().lean(), await AuditLogModel.find({ action: /^analytics\.schedule\./ }).lean()]);
  for (const forbidden of [...SECRETS, 'super@example.test', 'second@example.test', reportText.slice(0, 40)]) {
    assert.ok(!stored.includes(forbidden), `run and audit records must not include ${forbidden.slice(0, 30)}`);
  }
  // The same occurrence is never delivered twice, whatever the adapter.
  await AnalyticsReportScheduleModel.updateMany({}, { $set: { nextRunAt: new Date(AT.getTime() + 1000) } });
  const [again] = await runDueSchedules({ deps, deliver, owner: 'mail-c', now: NOW, env: DELIVERY_ENV });
  assert.equal(again.status, 'duplicate-skipped');
  assert.equal(outbox.length, 2);
});
