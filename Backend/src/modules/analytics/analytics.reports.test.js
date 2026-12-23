// Analytics modules 6-15, permissions, filters, exports, scheduled reports
// and verified donation totals. Google is NEVER contacted (in-process mock in
// __fixtures__/googleMock.js); the database is a throwaway in-memory MongoDB
// owned by this file. Analytics permissions used here are PROPOSED and exist
// only in these fixtures.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createAnalyticsRouter, defaultAnalyticsDeps } from './analytics.routes.js';
import { createAnalyticsCache, createQuotaGuard } from './analyticsAdapters.js';
import { createGoogleMock, DONATION_EVENTS } from './__fixtures__/googleMock.js';
import { renderCsv, renderXlsx, renderPdf, pdfSafe, reportTables } from './analyticsExport.js';
import { readZipEntries, sheetNames } from '../../utils/xlsxWriter.js';
import { computeNextRun, runDueSchedules, startAnalyticsReportScheduler, authorisedRecipients } from './analyticsSchedules.js';
import { AnalyticsReportScheduleModel, AnalyticsReportRunModel } from './analyticsSchedule.model.js';
import { createDonationTotals } from './analyticsDonations.js';
import { collectReportSpecs } from './analyticsCompatibility.js';
import { validateFields, PROPOSED_CUSTOM_DIMENSIONS, zonedDayBounds } from './analyticsQuery.js';
import { EVENT_INVENTORY, NAMED_REQUIRED_EVENTS } from './analyticsEventInventory.js';
import { IMPLEMENTED_MODULES } from './analyticsModules.js';
import { UserModel } from '../auth/user.model.js';
import { RoleModel } from '../auth/role.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { DonationModel } from '../donations/donation.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const SA_EMAIL = 'analytics-reader@test-project.iam.gserviceaccount.com';
const READY_ENV = { ANALYTICS_LIVE: 'enabled', GA4_PROPERTY_ID: '123456789', GOOGLE_SERVICE_ACCOUNT_EMAIL: SA_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.replace(/\n/g, '\\n'), SEARCH_CONSOLE_SITE_URL: 'sc-domain:example.org', DEPARTMENT_ADMIN_ROLLOUT: 'enabled' };
const SECRETS = [privateKey.split('\n')[1], SA_EMAIL, 'mock-access-token-secret', 'SHOULD-NOT-LEAK'];

const ids = { super: new mongoose.Types.ObjectId(), marketing: new mongoose.Types.ObjectId(), finance: new mongoose.Types.ObjectId(), disabled: new mongoose.Types.ObjectId(), admin: new mongoose.Types.ObjectId() };
const stub = (key, roleKey, permissions) => ({ id: String(ids[key] || new mongoose.Types.ObjectId()), email: `${key}@example.test`, roleKey, permissions });
const USERS = {
  super: stub('super', 'super_admin', ['*']),
  marketing: stub('marketing', 'marketing_admin', ['marketing:dashboard', 'analytics:read']),
  marketingExport: stub('marketing', 'marketing_admin', ['marketing:dashboard', 'analytics:read', 'analytics:export']),
  // Schedule management requires export as well (a schedule delivers exported files).
  marketingSchedules: stub('marketing', 'marketing_admin', ['marketing:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage']),
  marketingDashboardOnly: stub('marketing', 'marketing_admin', ['marketing:dashboard']),
  admin: stub('admin', 'admin', ['content:read', 'content:write', 'settings:read', 'settings:write', 'analytics:read', 'analytics:export']),
  finance: stub('finance', 'finance_admin', ['finance:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage']),
  hr: stub('hr', 'hr_admin', ['hr:dashboard', 'analytics:read']),
  blog: stub('blog', 'blog_editor', ['blog:dashboard', 'analytics:read']),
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
    { key: 'admin', name: 'Admin', permissions: ['content:read', 'content:write'] },
    // Stored permissions beyond the approved cap: the cap removes analytics:read.
    { key: 'marketing_admin', name: 'Marketing Team Admin', permissions: ['marketing:dashboard', 'analytics:read'] },
    { key: 'finance_admin', name: 'Finance Team Admin', permissions: ['finance:dashboard'] },
  ]);
  await UserModel.create([
    { _id: ids.super, name: 'Super', email: 'super@example.test', passwordHash: 'x', roleKey: 'super_admin' },
    { _id: ids.marketing, name: 'Marketing', email: 'marketing@example.test', passwordHash: 'x', roleKey: 'marketing_admin' },
    { _id: ids.finance, name: 'Finance', email: 'finance@example.test', passwordHash: 'x', roleKey: 'finance_admin' },
    { _id: ids.admin, name: 'Admin', email: 'admin@example.test', passwordHash: 'x', roleKey: 'admin' },
    { _id: ids.disabled, name: 'Former', email: 'former@example.test', passwordHash: 'x', roleKey: 'super_admin', status: 'disabled' },
  ]);
});

function readyDeps(mockOptions = {}, extra = {}) {
  const mock = createGoogleMock(mockOptions);
  const deps = defaultAnalyticsDeps({ env: READY_ENV, transport: mock.transport });
  const donations = { totals: async ({ startDate }) => (startDate >= '2026-11-18' ? [{ currency: 'INR', amount: 1500.5, donations: 3 }, { currency: 'USD', amount: 50, donations: 1 }] : [{ currency: 'INR', amount: 1000, donations: 2 }]) };
  return { mock, deps: { ...deps, cache: createAnalyticsCache(), quota: createQuotaGuard(), today: () => '2026-12-17', donations, ...extra } };
}

async function withApp(resolveDeps, fn) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { const k = req.get('x-test-user'); if (k) req.user = USERS[k]; next(); });
  app.use('/api/v1/admin/analytics', createAnalyticsRouter({ resolveDeps }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1/admin/analytics`;
  const call = async (who, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { ...(who ? { 'x-test-user': who } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const buf = Buffer.from(await res.arrayBuffer());
    const text = buf.toString('utf8');
    let json = null;
    try { json = JSON.parse(text); } catch { /* binary export */ }
    return { status: res.status, body: json, text, buf, headers: res.headers };
  };
  try {
    await fn(call);
  } finally {
    await new Promise((r) => server.close(r));
  }
}
const dataCalls = (mock) => mock.calls.filter((c) => c.url.endsWith(':runReport'));

// --- Permissions --------------------------------------------------------------------------

test('analytics permissions: dashboard alone opens nothing; export and schedules need their own permission; configuration is Super Admin only; other roles are refused', async () => {
  const { deps } = readyDeps();
  await withApp(() => deps, async (call) => {
    for (const who of ['marketingDashboardOnly', 'admin', 'finance', 'hr', 'blog', null]) {
      // eslint-disable-next-line no-await-in-loop
      for (const path of ['/status', '/modules/campaign', '/exports/campaign?format=csv', '/schedules']) assert.equal((await call(who, 'GET', path)).status, 403, `${who} ${path}`);
    }
    assert.equal((await call('marketing', 'GET', '/modules/campaign')).status, 200);
    assert.equal((await call('marketing', 'GET', '/exports/campaign?format=csv')).status, 403, 'read does not imply export');
    assert.equal((await call('marketing', 'GET', '/schedules')).status, 403, 'read does not imply schedule management');
    assert.equal((await call('marketingExport', 'GET', '/schedules')).status, 403);
    const viewer = (await call('marketing', 'GET', '/status')).body.data;
    assert.deepEqual(viewer.capabilities, { export: false, schedules: false, configure: false });
    assert.equal(viewer.configuration, undefined);
    const superStatus = (await call('super', 'GET', '/status')).body.data;
    assert.deepEqual(superStatus.capabilities, { export: true, schedules: true, configure: true });
    assert.equal(superStatus.scheduledDelivery, 'disabled', 'scheduled delivery is off by default');
    assert.ok(superStatus.modules.every((m) => m.implemented && Array.isArray(m.filters)));
  });
});

// --- Filters, validation, cache isolation -----------------------------------------------------

test('filters: validated strictly, applied to every Data API request of the report, and isolated in the cache', async () => {
  const { deps, mock } = readyDeps();
  await withApp(() => deps, async (call) => {
    assert.equal((await call('marketing', 'GET', '/modules/campaign?country=%3Cscript%3E')).body.code, 'ANALYTICS_INVALID_FILTER');
    assert.equal((await call('marketing', 'GET', '/modules/campaign?page=/donate%3Fx%3D1')).status, 400);
    assert.equal((await call('marketing', 'GET', '/modules/campaign?campaign=x')).body.code, 'ANALYTICS_FILTER_NOT_ALLOWED', 'campaign filter not offered by the campaign module');
    assert.equal((await call('marketing', 'GET', '/modules/real-time?country=India')).status, 400, 'real-time data cannot be filtered');
    assert.equal((await call('marketing', 'GET', '/modules/campaign?utm=x')).status, 422);
    assert.equal(dataCalls(mock).length, 0, 'invalid requests never reach Google');

    const res = await call('marketing', 'GET', '/modules/campaign?range=last7&country=India&device=mobile');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.filters, { country: 'India', device: 'mobile' });
    const calls = dataCalls(mock);
    assert.ok(calls.length >= 7);
    for (const c of calls) {
      const json = JSON.stringify(c.body.dimensionFilter);
      assert.ok(json.includes('"fieldName":"country"') && json.includes('"value":"India"') && json.includes('"fieldName":"deviceCategory"'), 'every report carries the filters');
    }
    const n = dataCalls(mock).length;
    await call('marketing', 'GET', '/modules/campaign?range=last7&country=India&device=mobile');
    assert.equal(dataCalls(mock).length, n, 'same filters: served from cache');
    await call('marketing', 'GET', '/modules/campaign?range=last7&country=Germany&device=mobile');
    assert.ok(dataCalls(mock).length > n, 'different filters: never served from another filter\'s cache entry');
  });
});

test('every report request uses only allowlisted fields, bounded rows and no more than 4 dimensions / 10 metrics; custom dimensions only when registered', async () => {
  const { dataApi } = await collectReportSpecs();
  assert.ok(dataApi.length > 40);
  for (const spec of dataApi) assert.doesNotThrow(() => validateFields('data', spec), JSON.stringify(spec));
  const { deps, mock } = readyDeps();
  await withApp(() => deps, async (call) => {
    for (const key of IMPLEMENTED_MODULES) {
      // eslint-disable-next-line no-await-in-loop
      const res = await call('super', 'GET', `/modules/${key}`);
      assert.equal(res.status, 200, key);
      assert.equal(res.body.data.state, 'ok', key);
      assert.equal(res.body.data.verification.status, 'pending-live-verification', `${key}: never claimed as verified`);
      for (const secret of SECRETS) assert.ok(!res.text.includes(secret), `${key}: no credentials`);
    }
  });
  for (const c of dataCalls(mock)) {
    assert.ok(c.body.limit <= 250);
    assert.ok(!JSON.stringify(c.body).includes('customEvent:'), 'unregistered custom dimensions are never queried');
  }
});

// --- Conversion -----------------------------------------------------------------------------

test('conversion: existing GA4 key events are distinguished from proposed website events; no conversions are invented; the event filter is restricted', async () => {
  const { deps } = readyDeps({ keyEvents: ['form_submit'] });
  await withApp(() => deps, async (call) => {
    const body = (await call('marketing', 'GET', '/modules/conversion?range=last30')).body.data;
    const classification = body.sections.find((s) => s.key === 'classification');
    const row = (name) => classification.rows.find((r) => r.event === name);
    assert.match(row('form_submit').classification, /Existing GA4 key event/);
    assert.match(row('donation_success').classification, /Proposed website event/);
    assert.equal(row('donation_success').collected, 'Not collected yet');
    assert.ok(body.unavailable.some((u) => u.feature === 'Proposed website conversions'));
    const keyEventTable = body.sections.find((s) => s.key === 'key-events');
    assert.ok(keyEventTable.rows.every((r) => r.eventName !== 'donation_success'), 'proposed events are never shown with figures');
    assert.equal((await call('marketing', 'GET', '/modules/conversion?event=page_view')).body.code, 'ANALYTICS_INVALID_FILTER');
    assert.equal((await call('marketing', 'GET', '/modules/conversion?event=form_submit')).status, 200);
  });
});

// --- Donation funnel ---------------------------------------------------------------------------

test('donation funnel: no funnel is built from separate event totals; with every step collected the closed funnel comes from Google; amounts stay per currency', async () => {
  const notCollected = readyDeps();
  await withApp(() => notCollected.deps, async (call) => {
    const body = (await call('marketing', 'GET', '/modules/donation-funnel?range=last30')).body.data;
    assert.ok(!body.sections.some((s) => s.type === 'funnel'));
    assert.ok(body.sections.find((s) => s.key === 'funnel-status').items.every((i) => i.state === 'unavailable'));
    assert.equal(body.sections.find((s) => s.key === 'payment-failures').cards[0].value, null, 'not collected is unknown, not zero');
    assert.ok(!notCollected.mock.calls.some((c) => c.url.endsWith(':runFunnelReport')));
  });
  const collected = readyDeps({ events: DONATION_EVENTS, customDimensions: ['customEvent:donation_scheme'] });
  await withApp(() => collected.deps, async (call) => {
    const body = (await call('marketing', 'GET', '/modules/donation-funnel?range=last30')).body.data;
    const funnelCalls = collected.mock.calls.filter((c) => c.url.endsWith(':runFunnelReport'));
    assert.equal(funnelCalls.length, 1);
    assert.equal(funnelCalls[0].url, 'https://analyticsdata.googleapis.com/v1alpha/properties/123456789:runFunnelReport');
    assert.equal(funnelCalls[0].body.funnel.isOpenFunnel, false, 'closed (sequential) funnel');
    assert.deepEqual(funnelCalls[0].body.funnel.steps.map((s) => s.filterExpression.funnelEventFilter.eventName), ['donation_page_view', 'donation_scheme_select', 'donation_details_complete', 'begin_checkout', 'donation_success']);
    const funnel = body.sections.find((s) => s.type === 'funnel');
    assert.deepEqual(funnel.steps.map((s) => s.activeUsers), [1000, 600, 360, 216, 130], 'every stage count is Google\'s');
    assert.equal(funnel.steps[0].completionRate, 0.6);
    assert.equal(funnel.steps[0].abandonments, 400);
    assert.equal(funnel.steps[4].name, 'Verified successful payment');
    assert.ok(body.sections.some((s) => s.key === 'schemes'), 'scheme activity when the custom dimension is registered');
    const verified = body.sections.find((s) => s.key === 'verified-donations');
    assert.deepEqual(verified.rows.map((r) => [r.currency, r.amount, r.donations]), [['INR', 1500.5, 3], ['USD', 50, 1]], 'one row per currency; never combined');
    assert.equal(verified.rows.find((r) => r.currency === 'USD').amount__previous, 0, 'a currency absent in the previous period compares with 0');
    assert.ok(!JSON.stringify(body).match(/donor|email|phone|receipt|order_|pay_/i), 'no donor or payment details');
  });
});

test('verified donation totals: only verified payments, calendar days in the property time zone, currencies never combined (case-insensitive), nothing personal', async () => {
  const base = { schemeSlug: 'general', donor: { name: 'Donor', email: 'donor@example.test', phone: '9999999999' } };
  const { start, end } = zonedDayBounds('2026-12-01', '2026-12-01', 'Asia/Kolkata');
  assert.equal(start.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(end.toISOString(), '2026-12-01T18:30:00.000Z');
  await DonationModel.collection.insertMany([
    { ...base, amount: 100, currency: 'INR', status: 'paid_verified', paidAt: new Date('2026-11-30T18:30:00Z') },
    { ...base, amount: 200, currency: 'inr', status: 'receipt_sent', paidAt: new Date('2026-12-01T18:29:59Z') },
    { ...base, amount: 300, currency: 'INR', status: 'paid_verified', paidAt: new Date('2026-12-01T18:30:00Z') },
    { ...base, amount: 400, currency: 'INR', status: 'created', paidAt: new Date('2026-12-01T05:00:00Z') },
    { ...base, amount: 25.25, currency: 'USD', status: 'paid_verified', paidAt: new Date('2026-12-01T05:00:00Z') },
  ]);
  const rows = await createDonationTotals({ timeZone: 'Asia/Kolkata' }).totals({ startDate: '2026-12-01', endDate: '2026-12-01' });
  assert.deepEqual(rows, [{ currency: 'INR', amount: 300, donations: 2 }, { currency: 'USD', amount: 25.25, donations: 1 }]);
});

// --- Search Console ------------------------------------------------------------------------------

test('Search Console: totals from Google (CTR and position never averaged), device and page filters sent to Google, sitemaps, availability and official links', async () => {
  const { deps, mock } = readyDeps();
  await withApp(() => deps, async (call) => {
    const body = (await call('marketing', 'GET', '/modules/seo-search-console?range=last30&device=mobile&page=/media/blog')).body.data;
    const cards = Object.fromEntries(body.sections.find((s) => s.key === 'summary').cards.map((c) => [c.metric, c]));
    assert.equal(cards.ctr.value, 0.0353, 'CTR is Google\'s total, not an average of rows');
    assert.equal(cards.position.lowerIsBetter, true);
    assert.equal(body.sections.find((s) => s.key === 'countries').rows[0].country, 'IND');
    assert.equal(body.sections.find((s) => s.key === 'sitemaps').rows[0].submittedPages, 120, 'web pages only (images are not added)');
    const states = Object.fromEntries(body.sections.find((s) => s.key === 'availability').items.map((i) => [i.label, i.state]));
    assert.equal(states.Indexing, 'link-only');
    assert.equal(states['Core Web Vitals'], 'unavailable');
    assert.equal(states['Sitemap information'], 'available');
    assert.ok(body.sections.find((s) => s.type === 'links').items.every((l) => l.href.startsWith('https://search.google.com/search-console/') && l.href.includes('resource_id=sc-domain%3Aexample.org')));
    const scCalls = mock.calls.filter((c) => c.url.includes('searchAnalytics'));
    assert.ok(scCalls.every((c) => c.body.dataState === 'final' && JSON.stringify(c.body.dimensionFilterGroups) === JSON.stringify([{ groupType: 'and', filters: [{ dimension: 'device', operator: 'equals', expression: 'MOBILE' }, { dimension: 'page', operator: 'contains', expression: '/media/blog' }] }])));
    assert.equal((await call('marketing', 'GET', '/modules/seo-search-console?country=India')).status, 400, 'country is not a Search Console filter here');
  });
  const noSite = readyDeps({}, { searchConsole: undefined });
  await withApp(() => noSite.deps, async (call) => {
    assert.equal((await call('marketing', 'GET', '/modules/seo-search-console')).body.data.state, 'not-connected');
  });
});

// --- Content, retention, missing vs zero --------------------------------------------------------

test('content: section totals come from one filtered query each (users are never summed); categories and authors need registered custom dimensions', async () => {
  const { deps, mock } = readyDeps();
  await withApp(() => deps, async (call) => {
    const body = (await call('marketing', 'GET', '/modules/content-blog?range=last30')).body.data;
    const sectionCalls = dataCalls(mock).filter((c) => !c.body.dimensions.length && JSON.stringify(c.body.dimensionFilter || {}).includes('BEGINS_WITH') && c.body.metrics.some((m) => m.name === 'activeUsers'));
    assert.equal(sectionCalls.length, 8);
    assert.equal(body.sections.find((s) => s.key === 'sections').rows.length, 8);
    assert.ok(body.unavailable.some((u) => u.feature === 'Blog categories'));
    assert.ok(body.unavailable.some((u) => u.feature === 'Author performance'));
  });
  const registered = readyDeps({ customDimensions: ['customEvent:content_category', 'customEvent:content_author'] });
  await withApp(() => registered.deps, async (call) => {
    const body = (await call('marketing', 'GET', '/modules/content-blog?range=last30')).body.data;
    assert.ok(body.sections.some((s) => s.key === 'categories') && body.sections.some((s) => s.key === 'authors'));
  });
});

test('retention: each cohort is compared only with its own first week; missing weeks are unknown; journeys are unavailable', async () => {
  const { deps, mock } = readyDeps();
  await withApp(() => deps, async (call) => {
    const body = (await call('marketing', 'GET', '/modules/user-behaviour-retention?range=last30')).body.data;
    const cohortCall = mock.calls.find((c) => c.body?.cohortSpec);
    assert.equal(cohortCall.body.cohortSpec.cohortsRange.granularity, 'WEEKLY');
    assert.equal(cohortCall.body.dateRanges, undefined, 'cohort reports carry no date ranges');
    const rows = body.sections.find((s) => s.key === 'retention').rows;
    assert.equal(rows.length, 6);
    assert.equal(rows[0].week0, 200);
    assert.equal(rows[0].week1, 100 / 200);
    assert.equal(rows[5].week1, null, 'the newest cohort has no week 1 yet');
    assert.ok(body.unavailable.some((u) => /journeys/.test(u.feature)));
  });
});

test('trends: a day without a row is zero only when Google applied no thresholds; otherwise unknown', async () => {
  for (const [thresholded, expected] of [[false, 0], [true, null]]) {
    const { deps } = readyDeps({ thresholded, missingDates: ['20261217'] });
    // eslint-disable-next-line no-await-in-loop
    await withApp(() => deps, async (call) => {
      const body = (await call('marketing', 'GET', '/modules/page-performance?range=last7')).body.data;
      const trend = body.sections.find((s) => s.type === 'trend');
      assert.equal(trend.points.length, 7, 'every day of the period');
      assert.equal(trend.points.find((p) => p.date === '2026-12-17').values.screenPageViews, expected, 'a day without a row');
      assert.ok(typeof trend.points.find((p) => p.date === '2026-12-11').values.screenPageViews === 'number', 'a day with data');
    });
  }
});

// --- Exports ---------------------------------------------------------------------------------------

test('exports: same figures and filters as the dashboard, permission-checked, audited without contents, and refused when not connected', async () => {
  const { deps } = readyDeps();
  await withApp(() => deps, async (call) => {
    const dashboard = (await call('marketingExport', 'GET', '/modules/website-overview?range=last7&country=India')).body.data;
    const csv = await call('marketingExport', 'GET', '/exports/website-overview?format=csv&range=last7&country=India');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type'), /^text\/csv/);
    assert.equal(csv.headers.get('content-disposition'), 'attachment; filename="analytics-website-overview-2026-12-11-2026-12-17.csv"');
    assert.equal(csv.headers.get('cache-control'), 'no-store');
    const activeUsers = dashboard.sections[0].cards.find((c) => c.metric === 'activeUsers').value;
    assert.ok(csv.text.includes(`"Active users","${activeUsers}"`), 'the export carries the dashboard\'s figure');
    assert.ok(csv.text.includes('"Filters","country: India"'));
    const xlsx = await call('marketingExport', 'GET', '/exports/website-overview?format=xlsx&range=last7&country=India');
    assert.equal(xlsx.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const entries = readZipEntries(xlsx.buf);
    assert.ok(entries['xl/workbook.xml'].includes('name="Summary"'));
    const pdf = await call('marketingExport', 'GET', '/exports/website-overview?format=pdf&range=last7');
    assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.buf.subarray(-6).toString().includes('%%EOF'));
    assert.equal((await call('marketingExport', 'GET', '/exports/website-overview?format=docx')).status, 422);
    assert.equal((await call('marketingExport', 'GET', '/exports/website-overview?format=csv&country=%3D1%2B1')).status, 400);
    for (const r of [csv, xlsx, pdf]) for (const secret of SECRETS) assert.ok(!r.buf.includes(secret), 'no credentials in exports');
    const audits = await AuditLogModel.find({ action: 'analytics.export' }).lean();
    assert.equal(audits.length, 3);
    assert.deepEqual(audits[0].details.filters, { country: 'India' });
    assert.ok(audits.every((a) => !('sections' in (a.details || {}))), 'no report contents in the audit log');
  });
  const notConnected = { ...defaultAnalyticsDeps({ env: {} }), cache: createAnalyticsCache() };
  await withApp(() => notConnected, async (call) => {
    assert.equal((await call('super', 'GET', '/exports/website-overview?format=csv')).body.code, 'ANALYTICS_NOT_CONNECTED');
  });
});

test('CSV and Excel never let report text become a formula; Excel output is a valid package; PDF text is reduced safely', () => {
  const body = {
    module: 'campaign',
    title: 'Campaign Analytics',
    range: { current: { startDate: '2026-12-01', endDate: '2026-12-07' }, previous: null },
    filters: {},
    generatedAt: '2026-12-17T00:00:00Z',
    sections: [{ key: 'campaigns', type: 'table', title: 'Campaigns: [all]/*?', columns: [{ key: 'name', label: 'Campaign', format: 'text' }, { key: 'sessions', label: 'Sessions', format: 'number' }, { key: 'rate', label: 'Engagement rate', format: 'percent' }], rows: [{ name: '=HYPERLINK("http://x","y")', sessions: 12, rate: 0.4567 }, { name: '+cmd|calc', sessions: null, rate: null }, { name: 'संस्कृत ā', sessions: 3, rate: 0 }] }],
    notices: [],
    unavailable: [],
  };
  const csv = renderCsv(body).toString('utf8');
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"",""y"")"`));
  assert.ok(csv.includes(`"'+cmd|calc"`));
  assert.ok(csv.includes('"Engagement rate (%)"') && csv.includes('"45.67"'), 'percentages in export units');
  assert.ok(csv.includes('"संस्कृत ā"'), 'CSV keeps the original text');
  const entries = readZipEntries(renderXlsx(body));
  const sheet = entries['xl/worksheets/sheet2.xml'];
  assert.ok(!sheet.includes('<f>'), 'no formulas');
  assert.ok(sheet.includes('t="inlineStr"') && sheet.includes('=HYPERLINK(&quot;http://x&quot;,&quot;y&quot;)'));
  assert.ok(sheet.includes('<v>45.67</v>'));
  assert.ok(entries['xl/workbook.xml'].includes('name="Campaigns   all'), 'sheet names are sanitised');
  assert.deepEqual(sheetNames(['A', 'a', 'x'.repeat(40)]), ['A', 'a (2)', 'x'.repeat(31)]);
  assert.equal(pdfSafe('संस्कृत ā Ś'), '??????? a S');
  assert.equal(reportTables(body).tables[0].rows[1][1], null, 'missing stays empty, never 0');
});

test('PDF export renders every section type without error', async () => {
  const { deps } = readyDeps({ events: DONATION_EVENTS });
  await withApp(() => deps, async (call) => {
    for (const key of ['donation-funnel', 'seo-search-console', 'user-behaviour-retention', 'reports-export']) {
      // eslint-disable-next-line no-await-in-loop
      const body = (await call('super', 'GET', `/modules/${key}?range=last30`)).body.data;
      // eslint-disable-next-line no-await-in-loop
      const pdf = await renderPdf(body);
      assert.equal(pdf.subarray(0, 5).toString(), '%PDF-', key);
    }
  });
});

// --- Scheduled reports ---------------------------------------------------------------------------

const scheduleBody = (over = {}) => ({ name: 'Weekly overview', module: 'website-overview', range: 'last7', compare: 'previous_period', filters: { country: 'India' }, format: 'csv', frequency: 'weekly', dayOfWeek: 1, timeOfDay: '09:00', timeZone: 'Asia/Kolkata', recipients: [String(ids.super)], ...over });

test('next run times: daily, weekly and monthly in the schedule time zone, including a daylight-saving change', () => {
  const after = new Date('2026-12-17T05:00:00Z'); // 10:30 in Kolkata, a Thursday
  assert.equal(computeNextRun({ frequency: 'daily', timeOfDay: '09:00', timeZone: 'Asia/Kolkata' }, after).toISOString(), '2026-12-18T03:30:00.000Z');
  assert.equal(computeNextRun({ frequency: 'daily', timeOfDay: '11:00', timeZone: 'Asia/Kolkata' }, after).toISOString(), '2026-12-17T05:30:00.000Z');
  assert.equal(computeNextRun({ frequency: 'weekly', dayOfWeek: 1, timeOfDay: '09:00', timeZone: 'Asia/Kolkata' }, after).toISOString(), '2026-12-21T03:30:00.000Z');
  assert.equal(computeNextRun({ frequency: 'monthly', dayOfMonth: 1, timeOfDay: '09:00', timeZone: 'Asia/Kolkata' }, after).toISOString(), '2027-01-01T03:30:00.000Z');
  // London moves to summer time on 29 March 2026.
  assert.equal(computeNextRun({ frequency: 'daily', timeOfDay: '09:00', timeZone: 'Europe/London' }, new Date('2026-03-28T12:00:00Z')).toISOString(), '2026-03-29T08:00:00.000Z');
});

test('schedules: created disabled; recipients must be active administrators with analytics access under the permission cap; Marketing managers are scoped; edits are version-checked and audited', async () => {
  const { deps } = readyDeps();
  await withApp(() => deps, async (call) => {
    const bad = await call('super', 'POST', '/schedules', scheduleBody({ recipients: [String(ids.finance), String(ids.disabled), String(ids.marketing)] }));
    assert.equal(bad.status, 422);
    assert.equal(bad.body.code, 'RECIPIENT_NOT_AUTHORISED');
    assert.deepEqual(bad.body.fieldErrors?.recipients ?? bad.body.details?.recipients ?? bad.body.errors?.recipients, [String(ids.finance), String(ids.disabled), String(ids.marketing)], 'Finance, a disabled account and a Marketing account whose analytics:read is removed by the cap');
    assert.equal((await call('super', 'POST', '/schedules', scheduleBody({ module: 'real-time' }))).status, 422);
    assert.equal((await call('super', 'POST', '/schedules', scheduleBody({ timeZone: 'Mars/Base' }))).status, 422);
    assert.equal((await call('super', 'POST', '/schedules', scheduleBody({ filters: { campaign: 'x' }, module: 'campaign' }))).status, 422);
    const created = await call('super', 'POST', '/schedules', scheduleBody());
    assert.equal(created.status, 201);
    const s = created.body.data;
    assert.equal(s.enabled, false, 'never enabled by default');
    assert.equal(s.department, 'core');
    assert.equal(s.recipients[0].email, 'super@example.test');
    assert.equal((await call('marketingSchedules', 'GET', '/schedules')).body.data.schedules.length, 0, 'Marketing does not see core schedules');
    assert.equal((await call('marketingSchedules', 'POST', '/schedules', scheduleBody())).body.code, 'RECIPIENT_NOT_AUTHORISED', 'Marketing may address Marketing accounts only');
    assert.equal((await call('marketingSchedules', 'PATCH', `/schedules/${s.id}`, { version: 1, name: 'x' })).status, 404);
    const options = (await call('super', 'GET', '/schedules/options')).body.data;
    assert.deepEqual(options.recipients.map((r) => r.email), ['super@example.test'], 'only authorised administrators are offered');
    const updated = await call('super', 'PATCH', `/schedules/${s.id}`, { version: 1, name: 'Renamed', frequency: 'daily' });
    assert.equal(updated.body.data.version, 2);
    assert.equal(updated.body.data.dayOfWeek, null);
    assert.equal((await call('super', 'PATCH', `/schedules/${s.id}`, { version: 1, name: 'Stale' })).status, 409, 'concurrent edit refused');
    assert.equal((await call('super', 'PATCH', `/schedules/${s.id}`, { version: 2, enabled: true })).status, 422, 'enabling is a separate, explicit action');
    assert.equal((await call('super', 'PATCH', `/schedules/${s.id}`, { version: 2 })).status, 422, 'an empty edit is refused, not counted');
    const enabled = await call('super', 'POST', `/schedules/${s.id}/enable`, { version: 2 });
    assert.equal(enabled.body.data.enabled, true);
    assert.equal((await call('super', 'DELETE', `/schedules/${s.id}`, { version: 2 })).status, 409);
    assert.equal((await call('super', 'DELETE', `/schedules/${s.id}`, { version: 3 })).status, 200);
    const actions = (await AuditLogModel.find({ targetType: 'AnalyticsReportSchedule' }).lean()).map((a) => a.action).sort();
    assert.deepEqual(actions, ['analytics.schedule.created', 'analytics.schedule.deleted', 'analytics.schedule.enabled', 'analytics.schedule.updated']);
  });
});

test('scheduled runs: delivered once per occurrence even with two instances; recipients re-checked; failures recorded and bounded; no report contents stored or logged; off by default', async () => {
  const { deps } = readyDeps();
  const at = new Date('2026-12-21T03:30:00Z');
  const make = (over = {}) => AnalyticsReportScheduleModel.create({ ...scheduleBody(), recipients: [ids.super], enabled: true, department: 'core', nextRunAt: at, ...over });
  const schedule = await make();
  const sent = [];
  const deliver = async (mail) => {
    await new Promise((r) => setTimeout(r, 20));
    sent.push(mail);
  };
  const now = () => new Date('2026-12-21T03:31:00Z');
  const [a, b] = await Promise.all([runDueSchedules({ deps, deliver, owner: 'instance-a', now, env: READY_ENV }), runDueSchedules({ deps, deliver, owner: 'instance-b', now, env: READY_ENV })]);
  assert.equal(sent.length, 1, 'exactly one delivery across two instances');
  assert.equal([...a, ...b].filter((r) => r.status === 'succeeded').length, 1);
  assert.deepEqual(sent[0].to, ['super@example.test']);
  assert.match(sent[0].attachments[0].filename, /^analytics-website-overview-2026-12-11-2026-12-17\.csv$/);
  assert.match(sent[0].text, /^The scheduled website analytics report "Weekly overview" for 2026-12-11 to 2026-12-17 is attached\.\n\nYou receive it as an administrator with analytics access\./, 'the message body carries no figures');
  const after = await AnalyticsReportScheduleModel.findById(schedule._id).lean();
  assert.equal(after.nextRunAt.toISOString(), '2026-12-28T03:30:00.000Z');
  assert.equal(after.lease.owner, null);
  // Re-running the same occurrence (for example after a restart) never sends again.
  await AnalyticsReportScheduleModel.updateOne({ _id: schedule._id }, { $set: { nextRunAt: at } });
  const again = await runDueSchedules({ deps, deliver, owner: 'instance-c', now, env: READY_ENV });
  assert.equal(again[0].status, 'duplicate-skipped');
  assert.equal(sent.length, 1);
  const runs = await AnalyticsReportRunModel.find().lean();
  assert.equal(runs.length, 1);
  assert.ok(!JSON.stringify(runs).includes('Active users'), 'no report contents in run records');
  const audits = await AuditLogModel.find({ action: /^analytics\.schedule\./ }).lean();
  assert.ok(!JSON.stringify(audits).includes('Active users'), 'no report contents in the audit log');

  // A recipient who lost access is dropped; with none left the run fails safely.
  await AnalyticsReportScheduleModel.deleteMany({});
  await UserModel.updateOne({ _id: ids.super }, { $set: { status: 'disabled' } });
  const failing = await make();
  for (let i = 0; i < 5; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await AnalyticsReportScheduleModel.updateOne({ _id: failing._id }, { $set: { nextRunAt: new Date(at.getTime() + i * 1000) } });
    // eslint-disable-next-line no-await-in-loop
    const [r] = await runDueSchedules({ deps, deliver, owner: `o${i}`, now, env: READY_ENV });
    assert.equal(r.errorCode, 'NO_AUTHORISED_RECIPIENTS');
  }
  const disabled = await AnalyticsReportScheduleModel.findById(failing._id).lean();
  assert.equal(disabled.enabled, false, 'disabled after repeated failures');
  assert.equal(disabled.consecutiveFailures, 5);
  assert.equal(sent.length, 1);

  // Not connected: the run fails instead of sending an empty report.
  await UserModel.updateOne({ _id: ids.super }, { $set: { status: 'active' } });
  await AnalyticsReportScheduleModel.deleteMany({});
  await make();
  const [nc] = await runDueSchedules({ deps: { ...defaultAnalyticsDeps({ env: {} }), cache: createAnalyticsCache() }, deliver, owner: 'n', now, env: READY_ENV });
  assert.equal(nc.errorCode, 'ANALYTICS_NOT_CONNECTED');
  assert.equal(sent.length, 1);

  const scheduler = startAnalyticsReportScheduler({ deps: () => deps, deliver, env: {} });
  assert.equal(scheduler.enabled, false, 'the scheduler does not start unless ANALYTICS_SCHEDULED_REPORTS=enabled');
  await scheduler.stop();
});

test('recipient checks follow the department permission cap and rollout switch', async () => {
  const marketing = await authorisedRecipients([String(ids.marketing), String(ids.super), String(ids.admin)], { env: READY_ENV });
  assert.deepEqual(marketing.authorised.map((u) => u.email), ['super@example.test']);
  assert.deepEqual(marketing.rejected.sort(), [String(ids.admin), String(ids.marketing)].sort(), 'stored analytics:read is removed by the approved dashboard-only cap; Admin has no analytics access');
});

// --- Event inventory ---------------------------------------------------------------------------------

test('event inventory: every one of the 19 named events and the additional interactions is reconciled; enhanced-measurement events are never custom', () => {
  const names = EVENT_INVENTORY.map((e) => e.name);
  for (const name of NAMED_REQUIRED_EVENTS) assert.ok(names.includes(name), name);
  assert.equal(NAMED_REQUIRED_EVENTS.length, 19);
  for (const extra of ['donation_details_complete', 'csr_enquiry', 'course_action', 'gallery_view', 'video_complete']) assert.ok(names.includes(extra), extra);
  for (const e of EVENT_INVENTORY) assert.ok(['automatic', 'enhanced-measurement', 'proposed-custom', 'pending-confirmation', 'excluded-duplicate'].includes(e.status), e.name);
  for (const em of ['file_download', 'video_start', 'video_complete', 'view_search_results']) assert.equal(EVENT_INVENTORY.find((e) => e.name === em).status, 'enhanced-measurement');
  for (const e of EVENT_INVENTORY) for (const d of e.customDimensions) assert.ok(PROPOSED_CUSTOM_DIMENSIONS.includes(d), `${e.name}: ${d}`);
  assert.match(EVENT_INVENTORY.find((e) => e.name === 'donation_success').trigger, /Only after POST \/donations\/verify returns a verified payment status/);
});
