// Reporting additions: aggregate recent activity in Real-time, search
// visibility in SEO & Search Console, contact enquiries by category in
// Conversion and course-related actions in Content & Blog. Google is NEVER
// contacted (in-process mock in __fixtures__/googleMock.js) and no database
// is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { createAnalyticsRouter, defaultAnalyticsDeps } from './analytics.routes.js';
import { createAnalyticsCache, createQuotaGuard } from './analyticsAdapters.js';
import { REALTIME_DIMENSIONS, REALTIME_METRICS, PROPOSED_CUSTOM_DIMENSIONS, validateFields } from './analyticsQuery.js';
import { COURSE_ACTION_TYPES } from './analyticsModules.js';
import { reportTables } from './analyticsExport.js';
import { createGoogleMock } from './__fixtures__/googleMock.js';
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

function readyDeps(mockOptions = {}, today = TODAY) {
  const mock = createGoogleMock(mockOptions);
  const deps = defaultAnalyticsDeps({ env: READY_ENV, transport: mock.transport });
  return { mock, deps: { ...deps, cache: createAnalyticsCache(), quota: createQuotaGuard({ maxPerMinute: 10000 }), today: () => today, donations: null } };
}

async function withApp(deps, fn) {
  const app = express();
  app.use((req, _res, next) => { req.user = SUPER; next(); });
  app.use('/api/v1/admin/analytics', createAnalyticsRouter({ resolveDeps: () => deps }));
  app.use(errorHandler);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1/admin/analytics`;
  const get = async (path) => {
    const res = await fetch(`${base}${path}`);
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  try {
    await fn(get);
  } finally {
    await new Promise((r) => server.close(r));
  }
}
const section = (body, key) => body.sections.find((s) => s.key === key);
const cardsOf = (s) => Object.fromEntries(s.cards.map((c) => [c.metric, c.value]));

// --- Real-time: aggregate recent activity ---------------------------------------------------------

test('real-time: aggregate recent activity from Realtime API fields only, never individual-level', async () => {
  const { deps, mock } = readyDeps();
  await withApp(deps, async (get) => {
    const res = await get('/modules/real-time');
    assert.equal(res.status, 200);
    const body = res.body.data;
    for (const key of ['summary', 'minutes', 'pages', 'countries', 'events']) assert.ok(section(body, key), `existing section ${key} kept`);
    const activity = section(body, 'activity');
    assert.equal(activity.type, 'cards');
    const cards = cardsOf(activity);
    assert.ok(cards.eventCount > 0 && cards.screenPageViews > 0, 'totals come from Google');
    assert.equal(typeof cards.keyEvents, 'number');
    const perMinute = section(body, 'activity-by-minute');
    assert.equal(perMinute.type, 'table');
    assert.deepEqual(perMinute.rows.map((r) => r.minute), ['Current minute', '1 min ago', '2 min ago'], 'most recent minute first');
    assert.ok(perMinute.rows.every((r) => typeof r.activeUsers === 'number' && typeof r.eventCount === 'number'));
    assert.match(perMinute.note, /never shown/);
    const devices = section(body, 'devices');
    assert.deepEqual(devices.rows.map((r) => r.deviceCategory), ['mobile', 'desktop', 'tablet']);
    assert.ok(body.unavailable.some((u) => u.feature === 'Recent individual user activity' && u.category === 9), 'individual activity stays unavailable');

    // Every realtime request uses only allowlisted Realtime API fields.
    const realtimeCalls = mock.calls.filter((c) => c.url.endsWith(':runRealtimeReport'));
    assert.equal(realtimeCalls.length, 8);
    for (const c of realtimeCalls) {
      assert.ok(c.body.metrics.every((m) => REALTIME_METRICS.includes(m.name)));
      assert.ok(c.body.dimensions.every((d) => REALTIME_DIMENSIONS.includes(d.name)));
    }
    // No identifier-like field is ever requested.
    const requested = JSON.stringify(realtimeCalls.map((c) => c.body));
    assert.doesNotMatch(requested, /clientId|userId|streamId|sessionId|ip/i);
  });
});

test('real-time: minutes or devices without rows give empty tables, never invented rows', async () => {
  const { deps } = readyDeps({ emptyDimensions: ['minutesAgo', 'deviceCategory'] });
  await withApp(deps, async (get) => {
    const body = (await get('/modules/real-time')).body.data;
    assert.deepEqual(section(body, 'activity-by-minute').rows, []);
    assert.deepEqual(section(body, 'devices').rows, []);
  });
});

// --- SEO & Search Console: search visibility ------------------------------------------------------

test('search visibility: impressions, clicks, CTR and average position from Google totals only, with comparison', async () => {
  const searchQueries = [
    { query: 'vyoma sanskrit', clicks: 40, impressions: 400, position: 1.4 },
    { query: 'learn sanskrit online', clicks: 20, impressions: 600, position: 3 },
    { query: 'sanskrit grammar', clicks: 10, impressions: 800, position: 7.5 },
  ];
  const { deps, mock } = readyDeps({ searchQueries });
  await withApp(deps, async (get) => {
    const res = await get('/modules/seo-search-console?range=last30&compare=previous_period');
    assert.equal(res.status, 200);
    const body = res.body.data;
    for (const key of ['summary', 'clicks-trend', 'impressions-trend', 'queries', 'pages', 'countries', 'devices', 'sitemaps', 'availability', 'official-reports']) assert.ok(section(body, key), `existing section ${key} kept`);
    const visibility = section(body, 'search-visibility');
    assert.equal(visibility.type, 'cards');
    // Exactly the approved definition; no position-share or query-count figures.
    assert.deepEqual(visibility.cards.map((c) => c.metric), ['impressions', 'clicks', 'ctr', 'position']);
    const cards = Object.fromEntries(visibility.cards.map((c) => [c.metric, c]));
    // Google's own no-dimension totals (mock: 3400 impressions, 120 clicks, CTR 0.0353, position 8.2),
    // not sums or averages of the query rows (row CTR/position would differ).
    assert.equal(cards.impressions.value, 3400);
    assert.equal(cards.clicks.value, 120);
    assert.equal(cards.ctr.value, 0.0353);
    assert.equal(cards.ctr.format, 'percent');
    assert.equal(cards.position.value, 8.2);
    assert.equal(cards.position.lowerIsBetter, true);
    for (const m of ['impressions', 'clicks', 'ctr', 'position']) {
      assert.equal(typeof cards[m].previous, 'number', `${m}: previous period from Google`);
      assert.equal(typeof cards[m].changePercent, 'number');
    }
    // Both periods were asked of Google without dimensions.
    const totalsCalls = mock.calls.filter((c) => c.url.includes('/searchAnalytics/query') && !(c.body.dimensions || []).length);
    assert.equal(totalsCalls.length, 2);
    assert.doesNotMatch(JSON.stringify(visibility), /top ?3|top ?10|queriesTop|impressionsTop|queriesReturned/i);
    assert.doesNotMatch(visibility.note, /share|top 3|top 10/i);

    // The export carries the same section and its explanatory note.
    const exported = reportTables(body);
    const table = exported.tables.find((t) => t.title === 'Search visibility');
    assert.deepEqual(table.rows.map((r) => r[0]), ['Impressions', 'Clicks', 'Click-through rate (%)', 'Average position']);
    assert.ok(exported.notes.some((n) => n.startsWith('Search visibility:') && /never averaged/.test(n)));
  });
});

test('search visibility: no comparison leaves previous values unknown (null); no Google totals leave figures unknown, never zero', async () => {
  const { deps } = readyDeps({ searchQueries: [] });
  await withApp(deps, async (get) => {
    const visibility = section((await get('/modules/seo-search-console?compare=none')).body.data, 'search-visibility');
    const cards = Object.fromEntries(visibility.cards.map((c) => [c.metric, c]));
    assert.equal(cards.impressions.value, 3400, 'Google totals are shown even when no query rows are returned');
    for (const m of ['impressions', 'clicks', 'ctr', 'position']) {
      assert.equal(cards[m].previous, null);
      assert.equal(cards[m].changePercent, null);
    }
  });
  // Google returns no totals row (no search data for the period): every figure stays unknown.
  const empty = readyDeps({ noSearchTotals: true });
  await withApp(empty.deps, async (get) => {
    const res = await get('/modules/seo-search-console');
    assert.equal(res.status, 200);
    const cards = cardsOf(section(res.body.data, 'search-visibility'));
    for (const m of ['impressions', 'clicks', 'ctr', 'position']) assert.equal(cards[m], null, `${m} unknown`);
  });
});

// --- Conversion: contact enquiries by category -----------------------------------------------------

const ENQUIRY_DIM = 'customEvent:enquiry_category';
const enquiryCall = (mock) => mock.calls.filter((c) => c.url.endsWith(':runReport') && c.body.dimensions?.some((d) => d.name === ENQUIRY_DIM));

test('conversion: contact enquiries by category (CSR as its own row) when enquiry_category is registered', async () => {
  const { deps, mock } = readyDeps({ customDimensions: [ENQUIRY_DIM], events: ['page_view', 'contact_form_submit', 'form_submit'] });
  await withApp(deps, async (get) => {
    const res = await get('/modules/conversion?range=last30&compare=previous_period');
    assert.equal(res.status, 200);
    const body = res.body.data;
    const table = section(body, 'enquiries-by-category');
    assert.equal(table.type, 'table');
    assert.equal(table.title, 'Contact enquiries by category');
    assert.deepEqual(table.columns.map((c) => c.key), ['enquiryCategory', 'eventCount']);
    const rows = Object.fromEntries(table.rows.map((r) => [r.enquiryCategory, r]));
    assert.ok(rows.CSR, 'CSR enquiries are a separate row');
    assert.ok(rows.CSR.eventCount > 0 && typeof rows.CSR.eventCount__previous === 'number', 'current and previous periods from Google');
    // Every approved category is a named row; categories without GA4 rows are zero, never invented.
    assert.deepEqual(table.rows.map((r) => r.enquiryCategory).sort(), ['CSR', 'Courses', 'Donation', 'General', 'Media', 'Other (topic outside the listed categories)', 'Partnership', 'Volunteering']);
    assert.equal(rows.Media.eventCount, 0);
    assert.ok(table.rows.every((r, i) => i === 0 || table.rows[i - 1].eventCount >= r.eventCount), 'ordered by count');
    assert.ok(!table.columns.some((c) => c.format === 'percent'), 'no rate column is summed');
    assert.ok(!body.unavailable.some((u) => /enquiries by category/i.test(u.feature)));
    const [call] = enquiryCall(mock);
    assert.deepEqual(call.body.dimensionFilter, { filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: 'contact_form_submit', caseSensitive: true } } }, 'only successful contact form submissions are counted');
    assert.equal(call.body.dateRanges.length, 2);
    for (const key of ['summary', 'trend', 'key-events', 'classification', 'by-page', 'by-campaign', 'by-source', 'by-device', 'by-country']) assert.ok(section(body, key), `existing section ${key} kept`);

    // The export carries the table, both periods and its note.
    const exported = reportTables(body);
    const t = exported.tables.find((x) => x.title === 'Contact enquiries by category');
    assert.deepEqual(t.header, ['Enquiry category', 'Event count', 'Event count (previous period)', 'Change (%)']);
    assert.ok(t.rows.some((r) => r[0] === 'CSR'));
    assert.ok(exported.notes.some((n) => n.startsWith('Contact enquiries by category:') && /CSR/.test(n)));
  });
});

test('conversion: enquiry categories outside the approved list and "(not set)" are grouped and labelled, never dropped', async () => {
  const values = ['csr', 'general', '(not set)', 'CSR', 'spam-category', 'volunteering'];
  const { deps } = readyDeps({ customDimensions: [ENQUIRY_DIM], events: ['contact_form_submit'], dimensionValues: { [ENQUIRY_DIM]: values } });
  await withApp(deps, async (get) => {
    const body = (await get('/modules/conversion?compare=none')).body.data;
    const table = section(body, 'enquiries-by-category');
    const rows = Object.fromEntries(table.rows.map((r) => [r.enquiryCategory, r]));
    assert.ok(rows['Not set (no value sent)'].eventCount > 0);
    assert.ok(rows['Unrecognised value (outside the approved list)'].eventCount > 0, "'CSR' (wrong case) and unknown values are grouped, not counted as CSR");
    assert.ok(!('spam-category' in rows) && !('(not set)' in rows), 'raw unapproved values are never named rows');
    assert.equal(table.rows.at(-1).enquiryCategory, 'Unrecognised value (outside the approved list)');
    assert.equal(table.rows.at(-2).enquiryCategory, 'Not set (no value sent)');
    // Nothing is lost: the table adds up to the event count Google returned for every value.
    const sum = table.rows.reduce((s, r) => s + r.eventCount, 0);
    const unfiltered = readyDeps({ customDimensions: [ENQUIRY_DIM], events: ['contact_form_submit'], dimensionValues: { [ENQUIRY_DIM]: values } });
    const raw = await unfiltered.deps.data.runReport({ ranges: { current: body.range.current, previous: null }, dimensions: [ENQUIRY_DIM], metrics: ['eventCount'], filters: [{ field: 'eventName', match: 'exact', value: 'contact_form_submit' }] });
    assert.equal(sum, raw.rows.reduce((s, r) => s + r.metrics.eventCount, 0));
    assert.ok(!('eventCount__previous' in table.rows[0]), 'no comparison columns without a comparison');
  });
});

test('conversion: enquiries respect the report filters; an event filter for another event skips the table with a notice', async () => {
  const { deps, mock } = readyDeps({ customDimensions: [ENQUIRY_DIM], keyEvents: ['form_submit'], events: ['contact_form_submit', 'form_submit'] });
  await withApp(deps, async (get) => {
    const filtered = await get('/modules/conversion?country=India&device=mobile');
    assert.equal(filtered.status, 200);
    const fields = JSON.stringify(enquiryCall(mock).at(-1).body.dimensionFilter);
    for (const f of ['"eventName"', '"country"', '"deviceCategory"']) assert.ok(fields.includes(f), `${f} applied`);

    const same = await get('/modules/conversion?event=contact_form_submit');
    assert.equal(same.status, 200);
    assert.ok(section(same.body.data, 'enquiries-by-category'));

    const before = enquiryCall(mock).length;
    const other = await get('/modules/conversion?event=form_submit');
    assert.equal(other.status, 200);
    assert.equal(section(other.body.data, 'enquiries-by-category'), undefined);
    assert.equal(enquiryCall(mock).length, before, 'not queried');
    assert.ok(other.body.data.notices.some((n) => n.code === 'ENQUIRY_FILTER_NOT_APPLICABLE'));
  });
});

test('conversion: without the enquiry_category custom dimension the table is listed as unavailable and never queried', async () => {
  const { deps, mock } = readyDeps({ events: ['page_view', 'contact_form_submit'] });
  await withApp(deps, async (get) => {
    const body = (await get('/modules/conversion')).body.data;
    assert.equal(section(body, 'enquiries-by-category'), undefined);
    const entry = body.unavailable.find((u) => u.feature === 'Contact enquiries by category (including CSR)');
    assert.equal(entry.category, 4);
    assert.match(entry.reason, /custom dimension/);
    assert.ok(!mock.calls.some((c) => JSON.stringify(c.body || {}).includes(ENQUIRY_DIM)));
  });
});

// --- Content & Blog: course-related actions --------------------------------------------------------

const COURSE_DIM = 'customEvent:course_action_type';
const courseTypeCalls = (mock) => mock.calls.filter((c) => c.url.endsWith(':runReport') && c.body.dimensions?.some((d) => d.name === COURSE_DIM));

test('course actions: course_action_type is an allowed proposed custom dimension', () => {
  assert.ok(PROPOSED_CUSTOM_DIMENSIONS.includes(COURSE_DIM));
  assert.doesNotThrow(() => validateFields('data', { metrics: ['eventCount'], dimensions: [COURSE_DIM] }));
  assert.deepEqual(COURSE_ACTION_TYPES.map((t) => t.value), ['view', 'enquiry', 'referral', 'registration']);
});

test('course actions: totals and the breakdown by action type when the event exists and the dimension is registered', async () => {
  const { deps, mock } = readyDeps({ customDimensions: [COURSE_DIM], events: ['page_view', 'course_action'] });
  await withApp(deps, async (get) => {
    const res = await get('/modules/content-blog?range=last30&compare=previous_period');
    assert.equal(res.status, 200);
    const body = res.body.data;
    for (const key of ['sections', 'blog-posts', 'downloads', 'resource-access', 'files', 'videos']) assert.ok(section(body, key), `existing section ${key} kept`);
    const totals = Object.fromEntries(section(body, 'course-actions-total').cards.map((c) => [c.metric, c]));
    assert.ok(totals.courseActions.value > 0 && typeof totals.courseActions.previous === 'number');
    const table = section(body, 'course-actions');
    assert.deepEqual(table.columns.map((c) => c.key), ['courseActionType', 'eventCount']);
    assert.deepEqual(table.rows.map((r) => r.courseActionType).sort(), ['Course enquiries', 'Course views', 'Referrals to a learning platform', 'Verified registrations']);
    assert.ok(table.rows.every((r) => typeof r.eventCount__previous === 'number'));
    assert.equal(table.rows.reduce((s, r) => s + r.eventCount, 0), totals.courseActions.value, 'event counts are additive across types');
    const [call] = courseTypeCalls(mock);
    assert.deepEqual(call.body.dimensionFilter, { filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: 'course_action', caseSensitive: true } } });
    assert.ok(!body.unavailable.some((u) => /^Course-related actions/.test(u.feature)));
    assert.ok(reportTables(body).tables.some((t) => t.title === 'Course-related actions'));
  });
});

test('course actions: unapproved or missing action types are grouped and labelled', async () => {
  const { deps } = readyDeps({ customDimensions: [COURSE_DIM], events: ['course_action'], dimensionValues: { [COURSE_DIM]: ['view', '(not set)', 'purchase'] } });
  await withApp(deps, async (get) => {
    const rows = Object.fromEntries(section((await get('/modules/content-blog?compare=none')).body.data, 'course-actions').rows.map((r) => [r.courseActionType, r.eventCount]));
    assert.ok(rows['Course views'] > 0);
    assert.equal(rows['Verified registrations'], 0);
    assert.ok(rows['Not set (no value sent)'] > 0);
    assert.ok(rows['Unrecognised value (outside the approved list)'] > 0);
    assert.ok(!('purchase' in rows));
  });
});

test('course actions: without the dimension only the total is shown and the breakdown is unavailable (never queried)', async () => {
  const { deps, mock } = readyDeps({ events: ['page_view', 'course_action'] });
  await withApp(deps, async (get) => {
    const body = (await get('/modules/content-blog')).body.data;
    assert.ok(section(body, 'course-actions-total'));
    assert.equal(section(body, 'course-actions'), undefined);
    const entry = body.unavailable.find((u) => u.feature === 'Course-related actions by type');
    assert.equal(entry.category, 4);
    assert.match(entry.reason, /course_action_type/);
    assert.equal(courseTypeCalls(mock).length, 0);
  });
});

test('course actions: without collected course_action events nothing is shown and the dependency is named', async () => {
  const { deps, mock } = readyDeps({ customDimensions: [COURSE_DIM] });
  await withApp(deps, async (get) => {
    const body = (await get('/modules/content-blog')).body.data;
    assert.equal(section(body, 'course-actions-total'), undefined);
    assert.equal(section(body, 'course-actions'), undefined);
    const entry = body.unavailable.find((u) => u.feature === 'Course-related actions');
    assert.equal(entry.category, 3);
    assert.match(entry.reason, /course_action/);
    assert.equal(courseTypeCalls(mock).length, 0, 'the breakdown is not queried without the event');
  });
});

test('conversion: when Google withholds rows (privacy thresholds) a category without a row is unknown (null), never zero', async () => {
  const { deps } = readyDeps({ customDimensions: [ENQUIRY_DIM], events: ['page_view', 'contact_form_submit', 'form_submit'], thresholded: true });
  await withApp(deps, async (get) => {
    const table = section((await get('/modules/conversion?range=last30&compare=previous_period')).body.data, 'enquiries-by-category');
    const rows = Object.fromEntries(table.rows.map((r) => [r.enquiryCategory, r]));
    assert.ok(rows.CSR.eventCount > 0, 'reported categories keep Google\'s figures');
    assert.equal(rows.Media.eventCount, null, 'a withheld category is unknown, not zero');
    assert.equal(rows.Media.changePercent, null);
    const firstUnknown = table.rows.findIndex((r) => r.eventCount === null);
    assert.ok(firstUnknown > 0 && table.rows.slice(firstUnknown).every((r) => r.eventCount === null), 'unknown rows are listed after known counts');
  });
});
