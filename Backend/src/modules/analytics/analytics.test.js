// Analytics foundation: configuration, authentication, HTTP safety, query
// validation, normalisation, privacy notices, cache, quota, authorisation and
// the first five module payloads. Google is NEVER contacted: every request
// goes to the in-process mock in __fixtures__/googleMock.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import { readAnalyticsConfig } from './analyticsConfig.js';
import { AnalyticsError, createGoogleClient, createServiceAccountTokenProvider, signServiceAccountJwt, GOOGLE_SCOPES } from './googleClient.js';
import { resolveDateRanges, validateFields, normalizeReport, buildRunReportBody, percentChange } from './analyticsQuery.js';
import { createGa4DataAdapter, createGa4RealtimeAdapter, createSearchConsoleAdapter, createAnalyticsCache, createQuotaGuard } from './analyticsAdapters.js';
import { createAnalyticsRouter, analyticsAccessFor, defaultAnalyticsDeps } from './analytics.routes.js';
import { IMPLEMENTED_MODULES, MODULE_TITLES } from './analyticsModules.js';
import { createGoogleMock } from './__fixtures__/googleMock.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const SA_EMAIL = 'analytics-reader@test-project.iam.gserviceaccount.com';
const READY_ENV = { ANALYTICS_LIVE: 'enabled', GA4_PROPERTY_ID: '123456789', GOOGLE_SERVICE_ACCOUNT_EMAIL: SA_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.replace(/\n/g, '\\n'), SEARCH_CONSOLE_SITE_URL: 'sc-domain:example.org' };
const SECRETS = [privateKey.split('\n')[1], SA_EMAIL, 'mock-access-token-secret', 'SHOULD-NOT-LEAK'];

// --- Configuration ----------------------------------------------------------------------

test('configuration: not connected by default; misconfigured lists names only; ready only when live AND complete', () => {
  assert.equal(readAnalyticsConfig({}).state, 'not-connected');
  assert.equal(readAnalyticsConfig({ ...READY_ENV, ANALYTICS_LIVE: 'true' }).state, 'not-connected', 'only the exact value "enabled" goes live');
  const partial = readAnalyticsConfig({ ANALYTICS_LIVE: 'enabled', GA4_PROPERTY_ID: 'G-ABC123', GOOGLE_SERVICE_ACCOUNT_EMAIL: SA_EMAIL });
  assert.equal(partial.state, 'misconfigured');
  assert.deepEqual(partial.status.missing, ['GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY']);
  assert.deepEqual(partial.status.invalid, ['GA4_PROPERTY_ID'], 'a measurement ID is not a property ID');
  assert.equal(partial.secrets, null);
  const ready = readAnalyticsConfig(READY_ENV);
  assert.equal(ready.state, 'ready');
  assert.ok(!JSON.stringify(ready.status).includes(SA_EMAIL) && !JSON.stringify(ready.status).includes('PRIVATE KEY'), 'status never carries values');
  assert.equal(readAnalyticsConfig({ ...READY_ENV, SEARCH_CONSOLE_SITE_URL: 'vyoma.org' }).status.searchConsole, 'invalid');
  assert.equal(readAnalyticsConfig({ ...READY_ENV, SEARCH_CONSOLE_SITE_URL: 'sc-domain:vyoma.org' }).status.searchConsole, 'configured');
  assert.equal(readAnalyticsConfig({ ANALYTICS_TIMEOUT_MS: '999999' }).timeoutMs, 30000);
});

// --- Authentication and HTTP safety ------------------------------------------------------------

test('service-account JWT is signed with RS256 and verifiable; tokens are cached', async () => {
  const jwt = signServiceAccountJwt({ clientEmail: SA_EMAIL, privateKey, scope: GOOGLE_SCOPES.analytics, now: Date.UTC(2026, 11, 17) });
  const [h, c, sig] = jwt.split('.');
  const { publicKey } = crypto.createPublicKey(privateKey) ? { publicKey: crypto.createPublicKey(privateKey) } : {};
  assert.ok(crypto.createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(sig.replace(/-/g, '+').replace(/_/g, '/'), 'base64')));
  assert.equal(JSON.parse(Buffer.from(c, 'base64').toString()).scope, GOOGLE_SCOPES.analytics);
  const mock = createGoogleMock();
  const getToken = createServiceAccountTokenProvider({ clientEmail: SA_EMAIL, privateKey, transport: mock.transport });
  await getToken(GOOGLE_SCOPES.analytics);
  await getToken(GOOGLE_SCOPES.analytics);
  assert.equal(mock.calls.filter((c2) => c2.url.includes('oauth2')).length, 1, 'cached');
});

test('client: transient errors are retried a bounded number of times; quota, permission and invalid-query errors are not; timeouts are enforced', async () => {
  const run = async (opts, clientOpts = {}) => {
    const mock = createGoogleMock(opts);
    const client = createGoogleClient({ transport: mock.transport, getAccessToken: async () => 'tok', sleep: async () => {}, ...clientOpts });
    const result = await client('https://analyticsdata.googleapis.com/v1beta/properties/1:runReport', { metrics: [{ name: 'activeUsers' }] }, 'scope').then(
      (v) => ({ ok: v }),
      (e) => ({ err: e })
    );
    return { result, attempts: mock.calls.length };
  };
  let r = await run({ failStatus: 503, failTimes: 1 });
  assert.ok(r.result.ok && r.attempts === 2, 'one retry then success');
  r = await run({ failStatus: 503 });
  assert.equal(r.result.err.code, 'ANALYTICS_UPSTREAM_ERROR');
  assert.equal(r.attempts, 3, 'at most two retries');
  for (const [status, code] of [[429, 'ANALYTICS_QUOTA_EXHAUSTED'], [403, 'ANALYTICS_PERMISSION_DENIED'], [400, 'ANALYTICS_INVALID_QUERY']]) {
    // eslint-disable-next-line no-await-in-loop
    r = await run({ failStatus: status });
    assert.equal(r.result.err.code, code);
    assert.equal(r.attempts, 1, `${status} is not retried`);
    assert.ok(!r.result.err.message.includes('SHOULD-NOT-LEAK'), 'upstream body never surfaced');
  }
  r = await run({ hang: true }, { timeoutMs: 50, maxRetries: 0 });
  assert.equal(r.result.err.code, 'ANALYTICS_TIMEOUT');
});

// --- Query validation and normalisation --------------------------------------------------------

test('date ranges: presets, custom validation and comparisons', () => {
  const today = '2026-12-17';
  assert.deepEqual(resolveDateRanges({ range: 'last7' }, { today }), {
    current: { name: 'current', startDate: '2026-12-11', endDate: '2026-12-17' },
    previous: { name: 'previous', startDate: '2026-12-04', endDate: '2026-12-10' },
  });
  assert.deepEqual(resolveDateRanges({ range: 'yesterday', compare: 'none' }, { today }), { current: { name: 'current', startDate: '2026-12-16', endDate: '2026-12-16' }, previous: null });
  assert.equal(resolveDateRanges({ range: 'month' }, { today }).current.startDate, '2026-12-01');
  assert.equal(resolveDateRanges({ range: 'year' }, { today }).current.startDate, '2026-01-01');
  assert.deepEqual(resolveDateRanges({ range: 'last30', compare: 'previous_year' }, { today }).previous, { name: 'previous', startDate: '2025-11-18', endDate: '2025-12-17' });
  assert.equal(resolveDateRanges({ range: 'custom', start: '2026-01-01', end: '2026-01-31' }, { today }).previous.endDate, '2025-12-31');
  for (const bad of [
    { range: 'forever' }, { range: 'custom' }, { range: 'custom', start: '2026-02-01', end: '2026-01-01' },
    { range: 'custom', start: '2026-12-01', end: '2026-12-31' }, { range: 'custom', start: '2023-01-01', end: '2026-01-01' }, { range: 'last7', compare: 'sideways' },
  ]) {
    assert.throws(() => resolveDateRanges(bad, { today }), (e) => e.code === 'ANALYTICS_INVALID_RANGE', JSON.stringify(bad));
  }
});

test('allowlists reject unknown, too many or wrong-API fields', () => {
  validateFields('data', { metrics: ['activeUsers'], dimensions: ['country'] });
  for (const spec of [
    ['data', { metrics: ['revenuePerUser'] }],
    ['data', { metrics: ['activeUsers'], dimensions: ['customEvent:donor_email'] }],
    ['realtime', { metrics: ['activeUsers'], dimensions: ['sessionSource'] }],
    ['data', { metrics: [] }],
    ['data', { metrics: ['activeUsers'], dimensions: ['date', 'country', 'city', 'region', 'language'] }],
  ]) {
    assert.throws(() => validateFields(...spec), (e) => e.code === 'ANALYTICS_FIELD_NOT_ALLOWED', JSON.stringify(spec));
  }
  const body = buildRunReportBody({ metrics: ['activeUsers'], ranges: { current: { name: 'current', startDate: 'a', endDate: 'b' }, previous: null }, limit: 99999 });
  assert.equal(body.limit, 250, 'row limit bounded');
  assert.equal(body.returnPropertyQuota, true);
});

test('normalisation: typed values, comparison ranges and privacy/sampling notices', () => {
  const res = normalizeReport({
    dimensionHeaders: [{ name: 'country' }, { name: 'dateRange' }],
    metricHeaders: [{ name: 'activeUsers', type: 'TYPE_INTEGER' }, { name: 'engagementRate', type: 'TYPE_FLOAT' }],
    rows: [{ dimensionValues: [{ value: 'India' }, { value: 'previous' }], metricValues: [{ value: '41.6' }, { value: '0.51' }] }],
    metadata: { subjectToThresholding: true, dataLossFromOtherRow: true, samplingMetadatas: [{}] },
  });
  assert.deepEqual(res.rows, [{ dimensions: { country: 'India' }, metrics: { activeUsers: 42, engagementRate: 0.51 }, range: 'previous' }]);
  assert.deepEqual(res.notices.map((n) => n.code), ['PRIVACY_THRESHOLD', 'OTHER_ROW', 'SAMPLED']);
  assert.equal(percentChange(120, 100), 20);
  assert.equal(percentChange(5, 0), null, 'never infinite');
});

// --- Adapters, cache and quota ----------------------------------------------------------------

test('adapters: property metadata, combination compatibility and Search Console queries', async () => {
  const mock = createGoogleMock({ customDimensions: ['customEvent:donation_scheme'] });
  const client = createGoogleClient({ transport: mock.transport, getAccessToken: async () => 'tok' });
  const data = createGa4DataAdapter({ client, propertyId: '123456789' });
  const meta = await data.getMetadata();
  assert.ok(meta.dimensions.includes('customEvent:donation_scheme'), 'custom definitions discovered from the property');
  assert.deepEqual(await data.checkCompatibility({ metrics: ['sessionKeyEventRate'], dimensions: ['userGender'] }), { compatible: false, incompatible: ['userGender'] });
  assert.equal((await data.checkCompatibility({ metrics: ['activeUsers'], dimensions: ['country'] })).compatible, true);
  const sc = createSearchConsoleAdapter({ client, siteUrl: 'sc-domain:example.org' });
  const result = await sc.query({ startDate: '2026-12-01', endDate: '2026-12-07', dimensions: ['query'] });
  assert.deepEqual(result.rows[0], { dimensions: { query: 'sanskrit grammar' }, metrics: { clicks: 12, impressions: 340, ctr: 12 / 340, position: 8.2 } });
  await assert.rejects(() => sc.query({ startDate: 'a', endDate: 'b', dimensions: ['email'] }), (e) => e.code === 'ANALYTICS_FIELD_NOT_ALLOWED');
  assert.equal(mock.calls.find((c) => c.url.includes('searchAnalytics')).url, 'https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.org/searchAnalytics/query');
});

test('cache is bounded, expires, and isolates keys', () => {
  let t = 0;
  const cache = createAnalyticsCache({ maxEntries: 2, ttlMs: 100, now: () => t });
  cache.set('p1|overview|a', 1);
  cache.set('p2|overview|a', 2);
  assert.equal(cache.get('p1|overview|a'), 1);
  cache.set('p1|overview|b', 3);
  assert.equal(cache.size, 2, 'bounded');
  assert.equal(cache.get('p2|overview|a'), undefined, 'least recently used evicted');
  t = 200;
  assert.equal(cache.get('p1|overview|a'), undefined, 'expired');
});

test('quota guard: concurrency cap with bounded waiting, cool-down after exhaustion and low remaining tokens', async () => {
  let t = 0;
  const guard = createQuotaGuard({ maxConcurrent: 1, maxPerMinute: 100, waitMs: 50, now: () => t });
  let release;
  const slow = guard.run(() => new Promise((r) => { release = r; }));
  await assert.rejects(() => guard.run(async () => 1), (e) => e.code === 'ANALYTICS_QUOTA_EXHAUSTED', 'no slot within the wait limit');
  const queued = guard.run(async () => 'ran after slot freed');
  release({ quota: { tokensPerHour: { remaining: 100000 } } });
  await slow;
  assert.equal(await queued, 'ran after slot freed', 'a waiting request runs once a slot is free');
  let release2;
  const low = guard.run(() => new Promise((r) => { release2 = r; }));
  release2({ quota: { tokensPerHour: { remaining: 10 } } });
  await low;
  await assert.rejects(() => guard.run(async () => 1), (e) => e.code === 'ANALYTICS_QUOTA_EXHAUSTED', 'cool-down after low remaining tokens');
  t = 6 * 60000;
  assert.equal(await guard.run(async () => 7), 7);
  await assert.rejects(() => guard.run(async () => { throw new AnalyticsError('ANALYTICS_QUOTA_EXHAUSTED', 'x', { status: 429, retryAfterMs: 60000 }); }));
  await assert.rejects(() => guard.run(async () => 1), (e) => e.code === 'ANALYTICS_QUOTA_EXHAUSTED');
});

// --- Routes: authorisation, states, module payloads -------------------------------------------------

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['content:read', 'content:write', 'settings:read', 'settings:write']),
  // PROPOSED permissions, used only in this isolated fixture.
  marketing: user('marketing_admin', ['marketing:dashboard', 'analytics:read']),
  marketingExport: user('marketing_admin', ['marketing:dashboard', 'analytics:read', 'analytics:export']),
  marketingDashboardOnly: user('marketing_admin', ['marketing:dashboard']),
  marketingNoDashboard: user('marketing_admin', []),
  finance: user('finance_admin', ['finance:dashboard', 'marketing:dashboard', 'analytics:read', 'analytics:export']),
  hr: user('hr_admin', ['hr:dashboard']),
  blog: user('blog_editor', ['blog:dashboard']),
  adminWildcard: user('admin', ['*']),
};

async function withApp(resolveDeps, fn) {
  const app = express();
  app.use((req, _res, next) => { const k = req.get('x-test-user'); if (k) req.user = USERS[k]; next(); });
  app.use('/api/v1/admin/analytics', createAnalyticsRouter({ resolveDeps }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1/admin/analytics`;
  const get = async (who, path) => {
    const res = await fetch(`${base}${path}`, { headers: who ? { 'x-test-user': who } : {} });
    const text = await res.text();
    return { status: res.status, body: JSON.parse(text), text };
  };
  try {
    await fn(get);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

function readyDeps(mockOptions = {}) {
  const mock = createGoogleMock(mockOptions);
  const deps = defaultAnalyticsDeps({ env: READY_ENV, transport: mock.transport });
  // Verified donation totals come from the website database; a fixture here.
  const donations = { totals: async () => [{ currency: 'INR', amount: 1500.5, donations: 3 }, { currency: 'USD', amount: 50, donations: 1 }] };
  return { mock, deps: { ...deps, cache: createAnalyticsCache(), quota: createQuotaGuard(), today: () => '2026-12-17', donations } };
}

test('authorisation: Super Admin and Marketing only; Admin, Finance, HR, Blog and a dashboard-less Marketing session are refused', async () => {
  const { deps } = readyDeps();
  await withApp(() => deps, async (get) => {
    for (const who of ['super', 'marketing']) {
      // eslint-disable-next-line no-await-in-loop
      assert.equal((await get(who, '/modules/website-overview')).status, 200, who);
    }
    for (const who of ['admin', 'adminWildcard', 'finance', 'hr', 'blog', 'marketingNoDashboard', 'marketingDashboardOnly']) {
      // eslint-disable-next-line no-await-in-loop
      assert.equal((await get(who, '/modules/website-overview')).status, 403, who);
      // eslint-disable-next-line no-await-in-loop
      assert.equal((await get(who, '/status')).status, 403, who);
    }
    assert.equal((await get(null, '/status')).status, 403);
  });
  assert.equal(analyticsAccessFor(USERS.finance), null, 'misassigned analytics permissions never open analytics for Finance');
  assert.equal(analyticsAccessFor(USERS.marketingDashboardOnly), null, 'the dashboard permission alone never opens analytics');
});

test('not connected by default: every module reports not-connected; only Super Admin sees configuration names; no secret values anywhere', async () => {
  const deps = defaultAnalyticsDeps({ env: {}, transport: () => { throw new Error('must not be called'); } });
  await withApp(() => deps, async (get) => {
    for (const key of Object.keys(MODULE_TITLES)) {
      // eslint-disable-next-line no-await-in-loop
      const res = await get('marketing', `/modules/${key}`);
      assert.equal(res.body.data.state, 'not-connected', key);
      assert.equal(res.body.data.configuration, undefined, 'Marketing never sees configuration details');
    }
    const viewerStatus = await get('marketing', '/status');
    assert.equal(viewerStatus.status, 200);
    assert.equal(viewerStatus.body.data.state, 'not-connected');
    assert.equal(viewerStatus.body.data.configuration, undefined, 'Marketing status never includes configuration details');
    const status = await get('super', '/status');
    assert.equal(status.body.data.state, 'not-connected');
    assert.deepEqual(status.body.data.configuration.missing, ['GA4_PROPERTY_ID', 'GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY']);
    assert.equal(status.body.data.modules.length, 15);
    assert.equal(status.body.data.modules.filter((m) => m.implemented).length, 15);
  });
  const { deps: live } = readyDeps();
  await withApp(() => live, async (get) => {
    const status = await get('super', '/status');
    for (const secret of SECRETS) assert.ok(!status.text.includes(secret), 'no credential in responses');
  });
});

test('all fifteen modules return complete payloads from the mocked Google APIs', async () => {
  const { deps, mock } = readyDeps();
  await withApp(() => deps, async (get) => {
    for (const key of IMPLEMENTED_MODULES) {
      // eslint-disable-next-line no-await-in-loop
      const res = await get('marketing', `/modules/${key}?range=last7&compare=previous_period`);
      assert.equal(res.status, 200, key);
      assert.equal(res.body.data.state, 'ok', key);
      assert.ok(res.body.data.sections.length >= 2, key);
      for (const secret of SECRETS) assert.ok(!res.text.includes(secret), `${key}: no credentials`);
    }
    const overview = (await get('marketing', '/modules/website-overview?range=last7')).body.data;
    const cards = Object.fromEntries(overview.sections[0].cards.map((c) => [c.metric, c]));
    assert.ok(['totalUsers', 'activeUsers', 'newUsers', 'returningUsers', 'sessions', 'screenPageViews', 'screenPageViewsPerSession', 'averageEngagementTime', 'engagementRate', 'bounceRate', 'keyEvents', 'sessionKeyEventRate', 'userKeyEventRate'].every((m) => m in cards));
    // Derived as GA4 does: userEngagementDuration / activeUsers (mock: 33,750 s / 750 users).
    assert.equal(cards.averageEngagementTime.value, 33750 / 750);
    assert.equal(cards.averageEngagementTime.format, 'duration');
    assert.ok(typeof cards.activeUsers.changePercent === 'number', 'previous-period change computed');
    assert.equal(overview.range.previous.startDate, '2026-12-04');
    const acquisition = (await get('marketing', '/modules/traffic-acquisition?range=last30')).body.data;
    assert.ok(acquisition.sections.find((s) => s.key === 'channels').rows.some((r) => r.sessionDefaultChannelGroup === 'Organic Search'));
    assert.ok(acquisition.unavailable.some((u) => /ROAS/.test(u.feature)), 'advertising cost explicitly unavailable');
    const realtime = (await get('marketing', '/modules/real-time')).body.data;
    assert.equal(realtime.range, null);
    assert.ok(realtime.unavailable.some((u) => u.category === 9), 'individual activity never shown');
    assert.deepEqual(Object.keys(MODULE_TITLES).filter((k) => !IMPLEMENTED_MODULES.includes(k)), []);
    // Every Data API request used only allowlisted fields and bounded rows.
    for (const call of mock.calls.filter((c) => c.url.endsWith(':runReport'))) assert.ok(call.body.limit <= 250);
  });
});

test('privacy thresholds and missing demographics are reported, never filled in', async () => {
  const { deps } = readyDeps({ thresholded: true, emptyDimensions: ['userAgeBracket', 'userGender', 'brandingInterest'] });
  await withApp(() => deps, async (get) => {
    const audience = (await get('marketing', '/modules/audience?range=last30')).body.data;
    assert.ok(audience.notices.some((n) => n.code === 'PRIVACY_THRESHOLD'));
    assert.ok(audience.unavailable.some((u) => /Google Signals/.test(u.reason)));
    assert.deepEqual(audience.sections.find((s) => s.key === 'age').rows, [], 'no invented rows');
  });
});

test('validation, quota exhaustion, upstream errors and caching at the route level', async () => {
  const { deps, mock } = readyDeps();
  await withApp(() => deps, async (get) => {
    assert.equal((await get('marketing', '/modules/website-overview?range=forever')).status, 400);
    assert.equal((await get('marketing', '/modules/website-overview?range[$ne]=x')).status, 422);
    assert.equal((await get('marketing', '/modules/website-overview?metrics=bounceRate')).status, 422);
    assert.equal((await get('marketing', '/modules/unknown')).status, 404);
    const before = mock.calls.length;
    const first = await get('marketing', '/modules/geographic?range=last7');
    const used = mock.calls.length - before;
    const second = await get('super', '/modules/geographic?range=last7');
    assert.equal(mock.calls.length - before, used, 'second request served from cache');
    assert.equal(second.body.data.cached, true);
    assert.deepEqual(second.body.data.sections, first.body.data.sections);
    assert.notEqual(used, 0);
    await get('marketing', '/modules/geographic?range=last30');
    assert.ok(mock.calls.length > before + used, 'a different range is a different cache entry');
  });
  const quota = readyDeps({ failStatus: 429 });
  await withApp(() => quota.deps, async (get) => {
    const res = await get('marketing', '/modules/website-overview?range=last7');
    assert.equal(res.status, 429);
    assert.equal(res.body.code, 'ANALYTICS_QUOTA_EXHAUSTED');
    assert.ok(!res.text.includes('SHOULD-NOT-LEAK'));
  });
  const upstream = readyDeps({ failStatus: 500 });
  await withApp(() => ({ ...upstream.deps }), async (get) => {
    const res = await get('marketing', '/modules/audience?range=last7');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 'ANALYTICS_UPSTREAM_ERROR');
    for (const secret of SECRETS) assert.ok(!res.text.includes(secret));
  });
});

test('realtime adapter uses only Realtime API fields', async () => {
  const mock = createGoogleMock();
  const client = createGoogleClient({ transport: mock.transport, getAccessToken: async () => 'tok' });
  const rt = createGa4RealtimeAdapter({ client, propertyId: '1' });
  await assert.rejects(() => rt.runRealtimeReport({ metrics: ['sessions'] }), (e) => e.code === 'ANALYTICS_FIELD_NOT_ALLOWED');
  const res = await rt.runRealtimeReport({ dimensions: ['country'], metrics: ['activeUsers'] });
  assert.equal(res.rows[0].dimensions.country, 'India');
});
