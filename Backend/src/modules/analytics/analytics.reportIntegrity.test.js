// Report integrity: dashboard refresh (cache bypass), trend date boundaries,
// truncated daily reports, Search Console daily points, retention cohort
// labels, and the consistency of the synthetic offline fixture. Google is
// NEVER contacted (in-process mock in __fixtures__/googleMock.js) and no
// database is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { createAnalyticsRouter, defaultAnalyticsDeps } from './analytics.routes.js';
import { createAnalyticsCache, createQuotaGuard } from './analyticsAdapters.js';
import { normalizeReport } from './analyticsQuery.js';
import { createGoogleMock, DONATION_EVENTS } from './__fixtures__/googleMock.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const READY_ENV = {
  ANALYTICS_LIVE: 'enabled',
  GA4_PROPERTY_ID: '123456789',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'analytics-reader@test-project.iam.gserviceaccount.com',
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.replace(/\n/g, '\\n'),
  SEARCH_CONSOLE_SITE_URL: 'sc-domain:example.org',
};
const SUPER = { id: 'a1b2c3d4e5f6a1b2c3d4e5f6', email: 'super@example.test', roleKey: 'super_admin', permissions: ['*'] };
const TODAY = '2026-12-17';

function readyDeps(mockOptions = {}) {
  const mock = createGoogleMock(mockOptions);
  const deps = defaultAnalyticsDeps({ env: READY_ENV, transport: mock.transport });
  return { mock, deps: { ...deps, cache: createAnalyticsCache(), quota: createQuotaGuard({ maxPerMinute: 10000 }), today: () => TODAY, donations: null } };
}

async function withApp(deps, fn, rateLimits) {
  const app = express();
  app.use((req, _res, next) => { req.user = SUPER; next(); });
  app.use('/api/v1/admin/analytics', createAnalyticsRouter({ resolveDeps: () => deps, ...(rateLimits ? { rateLimits } : {}) }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1/admin/analytics`;
  const get = async (path) => {
    const res = await fetch(`${base}${path}`);
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  };
  try {
    await fn(get);
  } finally {
    await new Promise((r) => server.close(r));
  }
}
const reportCalls = (mock) => mock.calls.filter((c) => c.url.endsWith(':runReport')).length;
const section = (body, key) => body.sections.find((s) => s.key === key);
const cardsOf = (s) => Object.fromEntries(s.cards.map((c) => [c.metric, c.value]));

// --- Refresh ---------------------------------------------------------------------------------------

test('refresh: ?refresh=1 skips the cache and keeps the period, comparison and filters; a plain repeat is served from the cache', async () => {
  const { deps, mock } = readyDeps();
  await withApp(deps, async (get) => {
    const query = '?range=last7&compare=previous_year&channel=Email';
    const first = await get(`/modules/website-overview${query}`);
    assert.equal(first.status, 200);
    assert.equal(first.body.data.cached, undefined);
    const afterFirst = reportCalls(mock);

    const repeat = await get(`/modules/website-overview${query}`);
    assert.equal(repeat.body.data.cached, true, 'a plain repeat is the cached copy');
    assert.equal(reportCalls(mock), afterFirst, 'no upstream call for a cached repeat');

    const refreshed = await get(`/modules/website-overview${query}&refresh=1`);
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.body.data.cached, undefined, 'a refresh is never the cached copy');
    assert.ok(reportCalls(mock) > afterFirst, 'a refresh asks Google again');
    assert.deepEqual(refreshed.body.data.range, first.body.data.range, 'same period and comparison');
    assert.deepEqual(refreshed.body.data.filters, { channel: 'Email' }, 'same filters; refresh is not a filter');
    assert.ok(refreshed.body.data.generatedAt >= first.body.data.generatedAt);

    const afterRefresh = reportCalls(mock);
    const repeatAfterRefresh = await get(`/modules/website-overview${query}`);
    assert.equal(repeatAfterRefresh.body.data.cached, true, 'the refreshed result replaces the cached copy');
    assert.equal(repeatAfterRefresh.body.data.generatedAt, refreshed.body.data.generatedAt);
    assert.equal(reportCalls(mock), afterRefresh);
  });
});

test('refresh: only refresh=1 is accepted, exports refuse it, and refreshes have their own per-user limit', async () => {
  const { deps } = readyDeps();
  await withApp(deps, async (get) => {
    for (const bad of ['0', 'true', 'yes']) assert.equal((await get(`/modules/website-overview?range=last7&refresh=${bad}`)).status, 422, bad);
    assert.equal((await get('/modules/website-overview?range=last7&refresh=1&refresh=1')).status, 422, 'a repeated parameter is refused');
    assert.equal((await get('/exports/website-overview?format=csv&range=last7&refresh=1')).status, 422, 'exports never bypass the cache');
  });
  const limited = readyDeps();
  await withApp(limited.deps, async (get) => {
    assert.equal((await get('/modules/website-overview?range=last7&refresh=1')).status, 200);
    assert.equal((await get('/modules/website-overview?range=last7&refresh=1')).status, 200);
    const third = await get('/modules/website-overview?range=last7&refresh=1');
    assert.equal(third.status, 429, 'refresh limit reached');
    assert.ok(Number(third.headers.get('retry-after')) >= 1);
    assert.equal((await get('/modules/website-overview?range=last7')).status, 200, 'cached reports stay available');
  }, { refreshes: 2 });
});

// --- Trend date boundaries ----------------------------------------------------------------------

test('trends: a single-day period plots exactly that day, in every daily trend', async () => {
  const { deps } = readyDeps();
  await withApp(deps, async (get) => {
    for (const key of ['website-overview', 'geographic', 'traffic-acquisition', 'device-technology', 'page-performance', 'conversion', 'event-tracking', 'campaign', 'reports-export']) {
      // eslint-disable-next-line no-await-in-loop
      const body = (await get(`/modules/${key}?range=custom&start=2026-12-16&end=2026-12-16&compare=none`)).body.data;
      for (const trend of body.sections.filter((s) => s.type === 'trend')) {
        assert.deepEqual(trend.points.map((p) => p.date), ['2026-12-16'], `${key}: ${trend.key}`);
      }
    }
  });
});

test('trends: rows dated outside the period are never plotted, and points are in date order', async () => {
  const mock = createGoogleMock();
  // Upstream returns a day after the period: it must be ignored.
  const transport = async (url, init) => {
    const res = await mock.transport(url, init);
    if (!String(url).endsWith(':runReport')) return res;
    const body = await res.json();
    if (body.dimensionHeaders?.[0]?.name === 'date' && body.rows?.length) {
      body.rows.push({ ...body.rows[0], dimensionValues: [{ value: '20261224' }, ...body.rows[0].dimensionValues.slice(1)] });
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const deps = { ...defaultAnalyticsDeps({ env: READY_ENV, transport }), cache: createAnalyticsCache(), quota: createQuotaGuard({ maxPerMinute: 10000 }), today: () => TODAY, donations: null };
  await withApp(deps, async (get) => {
    const body = (await get('/modules/event-tracking?range=custom&start=2026-12-14&end=2026-12-16')).body.data;
    const dates = section(body, 'trend').points.map((p) => p.date);
    assert.deepEqual(dates, ['2026-12-14', '2026-12-15', '2026-12-16']);
  });
});

test('trends: a daily report cut by the row limit leaves the missing days blank (never zero) and says so', async () => {
  const { deps } = readyDeps();
  await withApp(deps, async (get) => {
    const body = (await get('/modules/page-performance?range=custom&start=2026-01-01&end=2026-12-16&compare=none')).body.data;
    const trend = section(body, 'trend');
    assert.equal(trend.points.length, 350, 'every day of the period');
    assert.equal(trend.points.at(-1).values.screenPageViews, null, 'a day beyond the row limit is unknown, not zero');
    assert.equal(typeof trend.points[0].values.screenPageViews, 'number');
    assert.match(trend.note, /row limit/);
  });
  assert.equal(normalizeReport({ rows: [], rowCount: 0 }).truncated, undefined, 'a complete report is not marked');
  assert.equal(normalizeReport({ rows: [{ dimensionValues: [], metricValues: [] }], rowCount: 5 }).truncated, true);
});

test('Search Console: daily points cover exactly the period; days Search Console has not returned stay blank', async () => {
  const { deps } = readyDeps();
  await withApp(deps, async (get) => {
    const body = (await get('/modules/seo-search-console?range=custom&start=2026-12-01&end=2026-12-07')).body.data;
    const clicks = section(body, 'clicks-trend').points;
    assert.deepEqual(clicks.map((p) => p.date), ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']);
    assert.ok(clicks.every((p) => p.values.clicks === null || typeof p.values.clicks === 'number'));
  });
});

test('retention: cohorts are labelled with their seven days and the table explains its span', async () => {
  const { deps } = readyDeps();
  await withApp(deps, async (get) => {
    const body = (await get('/modules/user-behaviour-retention?range=last7')).body.data;
    const retention = section(body, 'retention');
    assert.equal(retention.rows.length, 6);
    for (const row of retention.rows) assert.match(row.cohort, /^\d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}$/);
    assert.equal(retention.rows.at(-1).cohort, '2026-12-11 to 2026-12-17', 'the last cohort ends on the period end');
    assert.match(retention.note, /ending on 2026-12-17/);
  });
});

// --- Synthetic fixture consistency -----------------------------------------------------------------

test('fixture: rows are internally consistent (engaged sessions, bounce rate, users, key events)', async () => {
  const { deps } = readyDeps({ keyEvents: ['form_submit'] });
  await withApp(deps, async (get) => {
    const overview = cardsOf((await get('/modules/website-overview?range=last30')).body.data.sections[0]);
    assert.ok(Math.abs(overview.engagementRate + overview.bounceRate - 1) < 1e-9, 'bounce rate = 1 - engagement rate');
    assert.ok(overview.activeUsers <= overview.totalUsers && overview.newUsers <= overview.totalUsers);

    const acquisition = (await get('/modules/traffic-acquisition?range=last30')).body.data;
    for (const s of acquisition.sections.filter((x) => x.type === 'table')) {
      for (const row of s.rows) if (typeof row.engagedSessions === 'number') assert.ok(row.engagedSessions <= row.sessions, `${s.key}: engaged sessions <= sessions`);
    }

    const events = (await get('/modules/event-tracking?range=last30')).body.data;
    for (const row of section(events, 'events').rows) {
      assert.ok(row.keyEvents <= row.eventCount);
      assert.equal(row.keyEvents > 0, row.classification === 'Yes', `${row.eventName}: key-event counts only for key events`);
    }
  });
});

test('fixture: page titles belong to their page paths, and content sections differ by path', async () => {
  const { deps } = readyDeps();
  await withApp(deps, async (get) => {
    const pages = section((await get('/modules/page-performance?range=last30')).body.data, 'pages');
    const titles = Object.fromEntries(pages.rows.map((r) => [r.pagePath, r.pageTitle]));
    assert.equal(titles['/'], 'Home');
    assert.equal(titles['/donate'], 'Donate');
    assert.equal(titles['/media/blog/sanskrit-grammar'], 'Sanskrit grammar basics');
    assert.equal(new Set(pages.rows.map((r) => `${r.pagePath}|${r.pageTitle}`)).size, pages.rows.length, 'one title per path');

    const content = (await get('/modules/content-blog?range=last30')).body.data;
    const blogPosts = section(content, 'blog-posts');
    assert.ok(blogPosts.rows.length >= 2);
    for (const r of blogPosts.rows) {
      assert.ok(r.pagePath.startsWith('/media/blog/'));
      assert.equal(r.pageTitle, titles[r.pagePath], 'a blog post carries its own title');
    }
    const views = section(content, 'sections').rows.map((r) => r.screenPageViews);
    assert.ok(new Set(views.map(String)).size > 2, 'content sections are not all identical');
  });
});

test('fixture: filters change the figures they should, and donation counts never appear without donation events', async () => {
  const { deps } = readyDeps();
  await withApp(deps, async (get) => {
    const all = cardsOf((await get('/modules/website-overview?range=last30')).body.data.sections[0]);
    const email = cardsOf((await get('/modules/website-overview?range=last30&channel=Email')).body.data.sections[0]);
    const mobile = cardsOf((await get('/modules/website-overview?range=last30&device=mobile')).body.data.sections[0]);
    assert.ok(email.sessions < all.sessions && mobile.sessions < all.sessions, 'a filter narrows the totals');
    assert.notEqual(email.sessions, mobile.sessions);

    const campaign = (await get('/modules/campaign?range=last30&channel=Email')).body.data;
    for (const s of campaign.sections.filter((x) => x.type === 'table')) {
      for (const row of s.rows) if ('sessionDefaultChannelGroup' in row) assert.equal(row.sessionDefaultChannelGroup, 'Email');
    }

    const funnel = (await get('/modules/donation-funnel?range=last30')).body.data;
    assert.equal(section(funnel, 'campaigns').rows.length, 0, 'no donation_success events, so no campaign counts');
    assert.ok(section(funnel, 'funnel-status').items.every((i) => i.state === 'unavailable'));
  });
  const withDonations = readyDeps({ events: ['page_view', ...DONATION_EVENTS] });
  await withApp(withDonations.deps, async (get) => {
    const funnel = (await get('/modules/donation-funnel?range=last30')).body.data;
    assert.ok(section(funnel, 'campaigns').rows.length > 0, 'donation_success collected: campaign counts shown');
  });
});

// --- Refresh protection for the shared Google allowance ------------------------------------------

test('quota guard: refreshes start only while half the minute is free; ordinary loading keeps the rest; retry times point at the end of the window', async () => {
  let t = 1_000_000;
  const quota = createQuotaGuard({ maxPerMinute: 10, now: () => t });
  const ok = () => quota.run(async () => ({ quota: null }));
  for (let i = 0; i < 4; i += 1) await ok();
  assert.doesNotThrow(() => quota.admitRefresh(), 'below half the minute: a refresh may start');
  await ok();
  t += 20_000;
  assert.throws(() => quota.admitRefresh(), (err) => err.code === 'ANALYTICS_REFRESH_DEFERRED' && err.status === 429 && err.retryAfterMs === 40_000, 'half used: refresh deferred until the window ends');
  for (let i = 0; i < 5; i += 1) await ok(); // ordinary loading still has the other half
  await assert.rejects(ok(), (err) => err.code === 'ANALYTICS_QUOTA_EXHAUSTED' && err.retryAfterMs === 40_000, 'the retry time is the end of the window, not one second');
  t += 40_000;
  assert.doesNotThrow(() => quota.admitRefresh(), 'a new window admits refreshes again');
});

test('refresh: deferred (429 ANALYTICS_REFRESH_DEFERRED with a retry time) while the shared allowance is busy, and ordinary report loading still works', async () => {
  const { deps } = readyDeps();
  deps.quota = createQuotaGuard({ maxPerMinute: 30 });
  await withApp(deps, async (get) => {
    assert.equal((await get('/modules/content-blog?range=last30')).status, 200, '16 upstream requests: more than half of a 30-request minute');
    const refused = await get('/modules/website-overview?range=last7&refresh=1');
    assert.equal(refused.status, 429);
    assert.equal(refused.body.code, 'ANALYTICS_REFRESH_DEFERRED');
    assert.ok(refused.body.fieldErrors.retryAfterSeconds >= 1 && refused.body.fieldErrors.retryAfterSeconds <= 60);
    assert.equal((await get('/modules/website-overview?range=last7')).status, 200, 'ordinary loading keeps its share');
  });
});

test('refresh: at most a short burst per administrator per minute (429 RATE_LIMITED with Retry-After)', async () => {
  const { deps } = readyDeps();
  await withApp(deps, async (get) => {
    assert.equal((await get('/modules/website-overview?range=last7&refresh=1')).status, 200);
    assert.equal((await get('/modules/website-overview?range=last7&refresh=1')).status, 200);
    const third = await get('/modules/website-overview?range=last7&refresh=1');
    assert.equal(third.status, 429);
    assert.equal(third.body.code, 'RATE_LIMITED');
    assert.ok(Number(third.headers.get('retry-after')) >= 1 && Number(third.headers.get('retry-after')) <= 60);
  }, { refreshBurst: 2 });
});
