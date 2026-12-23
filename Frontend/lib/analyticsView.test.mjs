// Analytics screen helpers: query validation (mirrors the server), value
// and change formatting, chart scaling, and the implemented-module list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsQuery, formatAnalyticsValue, formatChange, polylinePoints, polylineSegments, exportPath, filterError, heatmapShade, scheduleFormError, SCHEDULE_RANGE_OPTIONS, RANGE_OPTIONS, COMPARE_OPTIONS } from './analyticsView.js';
import { ANALYTICS_MODULES, ANALYTICS_IMPLEMENTED } from './adminAccess.js';

test('date filters: all frozen presets and comparisons; custom ranges validated before any request', () => {
  assert.deepEqual(RANGE_OPTIONS.map((o) => o.value), ['today', 'yesterday', 'last7', 'last30', 'last90', 'month', 'year', 'custom']);
  assert.deepEqual(COMPARE_OPTIONS.map((o) => o.value), ['previous_period', 'previous_year', 'none']);
  assert.equal(analyticsQuery({ range: 'last7', compare: 'previous_period' }).query, '?range=last7&compare=previous_period');
  assert.equal(analyticsQuery({ range: 'custom', compare: 'none', start: '2026-01-01', end: '2026-01-31' }).query, '?range=custom&compare=none&start=2026-01-01&end=2026-01-31');
  assert.match(analyticsQuery({ range: 'custom', compare: 'none', start: '', end: '' }).error, /both/);
  assert.match(analyticsQuery({ range: 'custom', compare: 'none', start: '2026-02-01', end: '2026-01-01' }).error, /not be after/);
  assert.match(analyticsQuery({ range: 'custom', compare: 'none', start: '2020-01-01', end: '2026-01-01' }).error, /730 days/);
});

test('values and changes are formatted without inventing anything', () => {
  assert.equal(formatAnalyticsValue(0.5234, 'percent'), '52.3%');
  assert.equal(formatAnalyticsValue(125, 'duration'), '2m 05s');
  assert.equal(formatAnalyticsValue(1234567, 'number'), '12,34,567');
  assert.equal(formatAnalyticsValue(null, 'number'), '—', 'missing stays missing');
  assert.deepEqual(formatChange(12.345), { text: '+12.3%', tone: 'up' });
  assert.deepEqual(formatChange(-3), { text: '−3.0%', tone: 'down' });
  assert.deepEqual(formatChange(null), { text: '—', tone: 'none' }, 'no change when there is no previous value');
  assert.equal(polylinePoints([0, 5, 10], 100, 50), '0,50 50,25 100,0');
  assert.equal(polylinePoints([], 100, 50), '');
});

test('all fifteen modules have screens backed by the analytics API', () => {
  assert.equal(ANALYTICS_IMPLEMENTED.length, 15);
  assert.deepEqual(ANALYTICS_MODULES.map((m) => m.key), [...ANALYTICS_IMPLEMENTED]);
  assert.ok(ANALYTICS_MODULES.every((m) => m.implemented));
});

test('filters mirror the server rules and travel in the report and export query', () => {
  assert.equal(analyticsQuery({ range: 'last7', compare: 'none', filters: { country: 'India', device: 'mobile', page: '' } }).query, '?range=last7&compare=none&country=India&device=mobile');
  assert.match(analyticsQuery({ range: 'last7', compare: 'none', filters: { page: '/donate?x=1' } }).error, /not valid/);
  assert.match(analyticsQuery({ range: 'last7', compare: 'none', filters: { device: 'phone' } }).error, /from the list/);
  assert.equal(filterError('campaign', '=cmd|calc'), 'The campaign value is not valid.');
  assert.equal(filterError('unknown', 'x'), 'This filter is not available.');
  assert.equal(exportPath('campaign', '?range=last7&compare=none&country=India', 'xlsx'), '/admin/analytics/exports/campaign?format=xlsx&range=last7&compare=none&country=India');
  assert.equal(exportPath('real-time', '', 'csv'), '/admin/analytics/exports/real-time?format=csv');
});

test('missing values stay missing: gaps in charts, dashes in tables, never zero', () => {
  assert.deepEqual(polylineSegments([1, null, 3, 4], 300, 100), ['0,75', '200,25 300,0'], 'the unknown value splits the line');
  assert.equal(polylineSegments([1, null, 3, 4], 300, 100).length, 2);
  assert.equal(polylineSegments([null, null], 300, 100).length, 0);
  assert.equal(formatAnalyticsValue(null, 'amount'), '—');
  assert.equal(formatAnalyticsValue(1500.5, 'amount'), '1,500.50');
  assert.equal(formatAnalyticsValue('', 'text'), '—');
  assert.equal(heatmapShade(null), null);
  assert.match(heatmapShade(0.5), /^rgba\(11, 92, 173, /);
});

test('change tone is reversed where lower is better (search position)', () => {
  assert.equal(formatChange(-10, { lowerIsBetter: true }).tone, 'up');
  assert.equal(formatChange(10, { lowerIsBetter: true }).tone, 'down');
  assert.equal(formatChange(10).tone, 'up');
});

test('schedule form: relative periods only, valid timing, 1 to 10 recipients', () => {
  assert.ok(!SCHEDULE_RANGE_OPTIONS.some((o) => ['today', 'custom'].includes(o.value)));
  const ok = { name: 'Weekly', module: 'reports-export', range: 'last7', frequency: 'weekly', dayOfWeek: 1, timeOfDay: '09:00', timeZone: 'Asia/Kolkata', recipients: ['a'] };
  assert.equal(scheduleFormError(ok), null);
  assert.match(scheduleFormError({ ...ok, module: 'real-time' }), /can be scheduled/);
  assert.match(scheduleFormError({ ...ok, timeOfDay: '9am' }), /HH:MM/);
  assert.match(scheduleFormError({ ...ok, recipients: [] }), /at least one/);
  assert.match(scheduleFormError({ ...ok, frequency: 'monthly', dayOfMonth: 31 }), /1 to 28/);
});

// --- Dashboard behaviour helpers -------------------------------------------------------------

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyticsErrorMessage, retryAfterSeconds, createAutoRefresh, REALTIME_REFRESH_MS, funnelSummary, countryTileGroups,
  moduleAvailability, connectionMessage, scheduleRequestBody, schedulePatch, scheduleToForm, validTimeZone, localToday, FILTER_FIELDS,
  UNAVAILABLE_CATEGORIES,
} from './analyticsView.js';
import { canManageAnalyticsSchedules, canExportAnalytics } from './adminAccess.js';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../Backend/src/modules/analytics');
const backend = (file) => fs.readFileSync(path.join(backendDir, file), 'utf8');
const quoted = (block) => [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('custom dates: real calendar days, never in the future, known presets only', () => {
  assert.match(analyticsQuery({ range: 'custom', compare: 'none', start: '2026-02-30', end: '2026-03-02' }).error, /YYYY-MM-DD/);
  assert.match(analyticsQuery({ range: 'custom', compare: 'none', start: '2026-12-01', end: '2026-12-31', today: '2026-12-22' }).error, /future/);
  assert.equal(analyticsQuery({ range: 'custom', compare: 'previous_year', start: '2026-12-01', end: '2026-12-22', today: '2026-12-22' }).query, '?range=custom&compare=previous_year&start=2026-12-01&end=2026-12-22');
  assert.match(analyticsQuery({ range: 'last14', compare: 'none' }).error, /period/);
  assert.match(analyticsQuery({ range: 'last7', compare: 'previous_week' }).error, /comparison/);
  assert.equal(localToday(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

// The analytics rate-limit 429 body exactly as the backend sends it
// (Backend/src/middleware/rateLimit.js makeRetryAfterRateLimiter), turned
// into an error the same way the admin fetch helpers do (adminAuthApi.js
// parseResponse: status, code and fieldErrors copied from the body).
function adminFetchError(status, body) {
  return Object.assign(new Error(body?.message || 'Request failed.'), { status, code: body?.code, fieldErrors: body?.fieldErrors });
}
const rateLimitedBody = (retryAfterSeconds) => ({ success: false, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.', fieldErrors: { retryAfterSeconds } });

test('error messages: the backend analytics 429 body gives a "try again in" wait in seconds or minutes', () => {
  const short = adminFetchError(429, rateLimitedBody(45));
  assert.equal(retryAfterSeconds(short), 45);
  assert.equal(analyticsErrorMessage(short), 'Too many analytics requests in a short time. Try again in 45 seconds.');
  assert.equal(analyticsErrorMessage(adminFetchError(429, rateLimitedBody(1))), 'Too many analytics requests in a short time. Try again in 1 second.');
  assert.equal(analyticsErrorMessage(adminFetchError(429, rateLimitedBody(119))), 'Too many analytics requests in a short time. Try again in 119 seconds.');
  assert.equal(analyticsErrorMessage(adminFetchError(429, rateLimitedBody(120))), 'Too many analytics requests in a short time. Try again in 2 minutes.');
  assert.equal(analyticsErrorMessage(adminFetchError(429, rateLimitedBody(841))), 'Too many analytics requests in a short time. Try again in 15 minutes.', 'minutes are rounded up, never too early');
  assert.equal(analyticsErrorMessage(adminFetchError(429, rateLimitedBody(900))), 'Too many analytics requests in a short time. Try again in 15 minutes.');
  // A 429 from a limiter that sends no figure (or an unusable one) never invents a wait.
  const { fieldErrors: _omit, ...plainBody } = rateLimitedBody(0);
  assert.match(analyticsErrorMessage(adminFetchError(429, plainBody)), /Wait a few minutes and try again\.$/);
  assert.match(analyticsErrorMessage(adminFetchError(429, rateLimitedBody('soon'))), /Wait a few minutes and try again\.$/);
  assert.match(analyticsErrorMessage(adminFetchError(429, rateLimitedBody(0))), /Wait a few minutes and try again\.$/);
  // A 429 whose body could not be read (no code) is still recognised by status.
  assert.match(analyticsErrorMessage(adminFetchError(429, null)), /^Too many analytics requests/);
  // Google quota uses the same wait wording.
  assert.equal(
    analyticsErrorMessage(adminFetchError(429, { success: false, code: 'ANALYTICS_QUOTA_EXHAUSTED', message: 'x', fieldErrors: { retryAfterSeconds: 600 } })),
    'The Google Analytics quota is used up for now. Try again in 10 minutes.'
  );
});

test('error messages: rate limits and quota give the wait, export of a not-connected report says so', () => {
  assert.equal(retryAfterSeconds({ fieldErrors: { retryAfterSeconds: 42.2 } }), 43);
  assert.equal(retryAfterSeconds({}), null);
  assert.match(analyticsErrorMessage({ status: 429, code: 'RATE_LIMITED', fieldErrors: { retryAfterSeconds: 30 } }), /Too many analytics requests.*30 seconds/);
  assert.match(analyticsErrorMessage({ status: 429, code: 'RATE_LIMITED' }), /few minutes/, 'no invented wait when the server gives none');
  assert.match(analyticsErrorMessage({ status: 429, code: 'ANALYTICS_QUOTA_EXHAUSTED', fieldErrors: { retryAfterSeconds: 60 } }), /quota.*60 seconds/);
  assert.match(analyticsErrorMessage({ status: 429, code: 'ANALYTICS_REFRESH_DEFERRED', fieldErrors: { retryAfterSeconds: 25 } }), /^Fresh figures are paused for a moment so the dashboards stay available\. Try again in 25 seconds\.$/);
  assert.equal(
    analyticsErrorMessage({ status: 409, code: 'ANALYTICS_NOT_CONNECTED', message: 'There is no analytics data to export. Google Analytics is not connected.' }),
    'There is no analytics data to export. Google Analytics is not connected.'
  );
  assert.match(analyticsErrorMessage({ status: 409, code: 'SCHEDULE_CONFLICT' }), /changed by someone else/);
  assert.match(analyticsErrorMessage({ status: 403, code: 'FORBIDDEN' }), /permission/);
  assert.match(analyticsErrorMessage({ networkError: true }), /could not be reached/);
  assert.equal(analyticsErrorMessage({ status: 422, code: 'VALIDATION_ERROR', message: 'x' }), null, 'falls back to the general admin message');
  assert.equal(UNAVAILABLE_CATEGORIES[7], 'Needs BigQuery export or extra infrastructure');
});

function fakeClock() {
  let t = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => t,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, at: t + ms });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
    async advance(ms) {
      t += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.at <= t && timers.has(id)) {
          timers.delete(id);
          timer.fn();
        }
      }
      await new Promise((r) => setImmediate(r));
    },
    pending: () => timers.size,
  };
}

test('real-time refresh: every 60 seconds, no overlapping requests, paused while hidden, stopped on leaving', async () => {
  assert.equal(REALTIME_REFRESH_MS, 60000, 'matches the server real-time cache');
  const clock = fakeClock();
  let hidden = false;
  let calls = 0;
  let release;
  const run = () => {
    calls += 1;
    return new Promise((r) => {
      release = r;
    });
  };
  const ctl = createAutoRefresh({ intervalMs: 60000, run, isHidden: () => hidden, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer });
  ctl.start();
  await clock.advance(59999);
  assert.equal(calls, 0);
  await clock.advance(1);
  assert.equal(calls, 1, 'first refresh after one interval');
  assert.equal(await ctl.refreshNow(), false, 'a manual refresh never overlaps a running one');
  assert.equal(calls, 1);
  release();
  await new Promise((r) => setImmediate(r));
  assert.equal(clock.pending(), 1, 'the next refresh is scheduled only after the previous one finished');

  hidden = true;
  ctl.visibilityChanged();
  assert.equal(clock.pending(), 0, 'hidden tab: nothing scheduled');
  await clock.advance(180000);
  assert.equal(calls, 1, 'no requests while hidden');
  hidden = false;
  ctl.visibilityChanged();
  assert.equal(calls, 2, 'visible again after more than an interval: refresh at once');
  release();
  await new Promise((r) => setImmediate(r));

  hidden = true;
  ctl.visibilityChanged();
  await clock.advance(10000);
  hidden = false;
  ctl.visibilityChanged();
  assert.equal(calls, 2, 'visible again within the interval: wait for the remainder');
  await clock.advance(50000);
  assert.equal(calls, 3);
  release();
  await new Promise((r) => setImmediate(r));

  ctl.stop();
  assert.equal(clock.pending(), 0, 'stop clears the timer');
  await clock.advance(600000);
  assert.equal(calls, 3, 'nothing runs after stop (page left)');
  ctl.visibilityChanged();
  assert.equal(calls, 3);
});

test('real-time refresh: a failed refresh still schedules the next one; manual refresh restarts the interval', async () => {
  const clock = fakeClock();
  let calls = 0;
  const ctl = createAutoRefresh({ intervalMs: 60000, run: async () => { calls += 1; if (calls === 1) throw new Error('upstream'); }, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer });
  ctl.start();
  await clock.advance(60000);
  assert.equal(calls, 1);
  assert.equal(clock.pending(), 1);
  await clock.advance(30000);
  assert.equal(await ctl.refreshNow(), true);
  assert.equal(calls, 2);
  await clock.advance(59000);
  assert.equal(calls, 2, 'interval restarted from the manual refresh');
  await clock.advance(1000);
  assert.equal(calls, 3);
  ctl.stop();
});

test('funnel: shares and overall completion come only from the returned step counts', () => {
  const { steps, overall } = funnelSummary([
    { name: 'Donation page', activeUsers: 200 },
    { name: 'Form started', activeUsers: 80 },
    { name: 'Payment', activeUsers: 50 },
  ]);
  assert.deepEqual(steps.map((s) => s.shareOfFirst), [1, 0.4, 0.25]);
  assert.equal(overall, 0.25);
  assert.equal(funnelSummary([{ name: 'a', activeUsers: null }, { name: 'b', activeUsers: 3 }]).overall, null, 'unknown first step: no ratio');
  assert.equal(funnelSummary([{ name: 'a', activeUsers: 0 }, { name: 'b', activeUsers: 0 }]).overall, null, 'no division by zero');
  assert.equal(funnelSummary([]).overall, null);
});

test('geography: tiles only with ISO codes; never placed from country names', () => {
  assert.equal(countryTileGroups([{ label: 'India', value: 10 }, { label: 'Nepal', value: 2 }]), null);
  const groups = countryTileGroups([
    { code: 'IN', label: 'India', value: 100 },
    { code: 'us', label: 'United States', value: 50 },
    { code: 'AQ', label: 'Antarctica', value: 1 },
    { code: 'NP', label: 'Nepal', value: null },
    { label: '(not set)', value: 5 },
  ]);
  assert.deepEqual(groups.map((g) => g.region), ['Americas', 'Asia', 'Other or unknown']);
  const asia = groups.find((g) => g.region === 'Asia');
  assert.deepEqual(asia.tiles.map((t) => [t.code, t.value, t.share]), [['IN', 100, 1], ['NP', null, null]]);
  assert.equal(groups.find((g) => g.region === 'Americas').tiles[0].share, 0.5);
});

test('module availability follows the server status; nothing is available until the connection is ready', () => {
  const modules = [
    { key: 'website-overview', label: 'Website Overview', implemented: true },
    { key: 'seo-search-console', label: 'SEO & Search Console', implemented: true },
    { key: 'campaign', label: 'Campaign Analytics', implemented: true },
  ];
  const serverModules = [
    { key: 'website-overview', implemented: true, source: 'ga4' },
    { key: 'seo-search-console', implemented: true, source: 'search-console' },
    { key: 'campaign', implemented: false, source: 'ga4' },
  ];
  assert.deepEqual(moduleAvailability(modules, null).map((m) => m.badge), ['Not connected', 'Not connected', 'Not connected']);
  assert.deepEqual(moduleAvailability(modules, { state: 'not-connected', modules: serverModules }).map((m) => m.badge), ['Not connected', 'Not connected', 'Not implemented']);
  assert.deepEqual(
    moduleAvailability(modules, { state: 'ready', modules: serverModules, configuration: { searchConsole: 'not-configured' } }).map((m) => m.badge),
    ['Available', 'Search Console not connected', 'Not implemented']
  );
  assert.equal(moduleAvailability(modules, { state: 'ready', modules: serverModules }).filter((m) => m.available).length, 2);
  assert.match(connectionMessage('misconfigured'), /incomplete/);
  assert.match(connectionMessage('something-else'), /could not be read/);
});

test('the frontend module list, filters and periods match the backend definitions exactly', () => {
  const src = backend('analyticsModules.js');
  const implemented = quoted(src.match(/IMPLEMENTED_MODULES = Object\.freeze\(\[([\s\S]*?)\]\)/)[1]);
  assert.deepEqual(ANALYTICS_MODULES.map((m) => m.key), implemented);
  const titles = src.match(/MODULE_TITLES = Object\.freeze\(\{([\s\S]*?)\}\)/)[1];
  const titlePairs = [...titles.matchAll(/'?([a-z-]+)'?: '([^']+)'/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(ANALYTICS_MODULES.map((m) => [m.key, m.label]), titlePairs, 'keys and titles are the frozen backend titles');
  const filters = src.match(/MODULE_FILTERS = Object\.freeze\(\{([\s\S]*?)\}\);/)[1];
  for (const name of new Set(quoted(filters).filter((v) => !implemented.includes(v)))) assert.ok(FILTER_FIELDS[name], `filter ${name} has a control`);
  const query = backend('analyticsQuery.js');
  assert.deepEqual(RANGE_OPTIONS.map((o) => o.value), quoted(query.match(/RANGE_PRESETS = Object\.freeze\(\[([^\]]*)\]/)[1]));
  assert.deepEqual(COMPARE_OPTIONS.map((o) => o.value), quoted(query.match(/COMPARISONS = Object\.freeze\(\[([^\]]*)\]/)[1]));
  assert.deepEqual(SCHEDULE_RANGE_OPTIONS.map((o) => o.value), quoted(backend('analyticsSchedules.js').match(/SCHEDULE_RANGES = Object\.freeze\(\[([^\]]*)\]/)[1]));
});

test('schedule editing: only accepted filters are sent, only changed fields are patched, invalid zones refused', () => {
  const form = { ...scheduleToForm({ name: ' Weekly ', module: 'campaign', range: 'last7', compare: 'none', format: 'csv', frequency: 'weekly', dayOfWeek: 2, dayOfMonth: null, timeOfDay: '08:30', timeZone: 'Asia/Kolkata', recipients: [{ id: 'a'.repeat(24) }], filters: {} }) };
  form.filters = { country: 'India', page: '/donate', device: '' };
  const body = scheduleRequestBody(form, ['country', 'device', 'channel', 'source']);
  assert.deepEqual(body.filters, { country: 'India' }, 'page is not a campaign filter; empty values are dropped');
  assert.equal(body.name, 'Weekly');
  assert.equal(body.dayOfWeek, 2);
  assert.match(scheduleFormError({ ...form, name: 'x' }, { allowedFilters: ['country'] }), /not available for the chosen report/);
  assert.match(scheduleFormError({ ...form, name: 'x', filters: {}, timeZone: 'Mars/Olympus' }), /valid time zone/);
  assert.match(scheduleFormError({ ...form, name: 'x', filters: {}, recipients: ['1', '2', '3'] }, { maxRecipients: 2 }), /at most 2/);
  assert.ok(validTimeZone('Asia/Kolkata'));

  const saved = { id: 's1', version: 3, name: 'Weekly', module: 'campaign', range: 'last7', compare: 'none', format: 'csv', frequency: 'weekly', dayOfWeek: 2, dayOfMonth: null, timeOfDay: '08:30', timeZone: 'Asia/Kolkata', recipients: [{ id: 'a' }, { id: 'b' }], filters: {} };
  const unchanged = scheduleRequestBody(scheduleToForm(saved));
  assert.deepEqual(schedulePatch(saved, unchanged), {});
  assert.deepEqual(schedulePatch(saved, { ...unchanged, recipients: ['b', 'a'] }), {}, 'recipient order is not a change');
  assert.deepEqual(schedulePatch(saved, { ...unchanged, frequency: 'monthly', dayOfMonth: 5 }), { frequency: 'monthly', dayOfWeek: 2, dayOfMonth: 5 });
  assert.deepEqual(schedulePatch(saved, { ...unchanged, module: 'audience', filters: {} }), { module: 'audience', filters: {} }, 'filters are revalidated with a module change');
});

test('schedule management needs the export permission as well (display hint; the server enforces)', () => {
  const marketing = (permissions) => ({ department: 'marketing', roleKey: 'marketing_admin', permissions });
  const schedulerWithoutExport = marketing(['marketing:dashboard', 'analytics:read', 'analytics:schedules:manage']);
  const scheduler = marketing(['marketing:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage']);
  assert.equal(canExportAnalytics(schedulerWithoutExport), false);
  assert.equal(canManageAnalyticsSchedules(schedulerWithoutExport), false);
  assert.equal(canManageAnalyticsSchedules(scheduler), true);
  assert.equal(canManageAnalyticsSchedules(marketing(['marketing:dashboard', 'analytics:schedules:manage', 'analytics:export'])), false, 'never without analytics:read');
});

test('charts: a value standing alone between gaps (or a single-day period) is drawn as a marker, never as an invisible one-point line', async () => {
  const { chartMarkers } = await import('./analyticsView.js');
  assert.deepEqual(chartMarkers([5], 300, 100), [{ index: 0, x: 150, y: 0, isolated: true }], 'a single day sits in the middle and is marked');
  const markers = chartMarkers([1, null, 3, 4], 300, 100);
  assert.deepEqual(markers.map((m) => [m.index, m.isolated]), [[0, true], [2, false], [3, false]]);
  assert.deepEqual(chartMarkers([null, null], 300, 100), [], 'unknown values are never drawn');
  assert.deepEqual(chartMarkers([0, 0], 300, 100).map((m) => m.y), [100, 100], 'a real zero sits on the baseline');
});

test('charts: the axis maximum is a rounded value at or above the largest figure', async () => {
  const { chartScale } = await import('./analyticsView.js');
  assert.equal(chartScale(87), 100);
  assert.equal(chartScale(130), 200);
  assert.equal(chartScale(2400), 2500);
  assert.equal(chartScale(5), 5);
  assert.equal(chartScale(0), 1, 'all-zero series still get a scale');
  assert.equal(chartScale(0.62, { ratio: true }), 1);
  assert.equal(chartScale(0.18, { ratio: true }), 0.2);
});

test('refresh: only a manual refresh adds refresh=1, after the unchanged report query', async () => {
  const { refreshQuery } = await import('./analyticsView.js');
  const { query } = analyticsQuery({ range: 'last7', compare: 'previous_year', filters: { channel: 'Email' } });
  assert.equal(refreshQuery(query, false), query);
  assert.equal(refreshQuery(query, true), `${query}&refresh=1`);
  assert.equal(refreshQuery('', true), '?refresh=1', 'real time has no report query');
  assert.ok(!exportPath('website-overview', query, 'csv').includes('refresh'), 'exports never bypass the cache');
});

test('approved presentation: monthly and yearly presets keep their labels; search visibility formats CTR as a percent and position as a lower-is-better decimal; unknown is a dash, never zero', () => {
  const label = (value) => RANGE_OPTIONS.find((o) => o.value === value)?.label;
  assert.equal(label('month'), 'This month');
  assert.equal(label('year'), 'This year');
  assert.ok(SCHEDULE_RANGE_OPTIONS.some((o) => o.value === 'month') && SCHEDULE_RANGE_OPTIONS.some((o) => o.value === 'year'));
  assert.equal(analyticsQuery({ range: 'month', compare: 'previous_period' }).query, '?range=month&compare=previous_period');
  assert.equal(analyticsQuery({ range: 'year', compare: 'previous_year' }).query, '?range=year&compare=previous_year');
  // Search visibility cards: impressions, clicks (number), CTR (percent), average position (decimal).
  assert.equal(formatAnalyticsValue(12345, 'number'), '12,345');
  assert.equal(formatAnalyticsValue(0.0523, 'percent'), '5.2%');
  assert.equal(formatAnalyticsValue(0, 'percent'), '0%', 'a real zero CTR stays zero');
  assert.equal(formatAnalyticsValue(7.456, 'decimal'), '7.46');
  assert.equal(formatAnalyticsValue(12, 'decimal'), '12');
  for (const format of ['number', 'percent', 'decimal', 'duration', 'amount', 'text']) {
    assert.equal(formatAnalyticsValue(null, format), '—', `${format}: null is a dash`);
    assert.equal(formatAnalyticsValue(undefined, format), '—', `${format}: missing is a dash`);
  }
  assert.equal(formatAnalyticsValue(Number.NaN, 'decimal'), '—');
  // Position improving (falling) is shown as better; rising is worse.
  assert.deepEqual(formatChange(-20, { lowerIsBetter: true }), { text: '−20.0%', tone: 'up' });
  assert.deepEqual(formatChange(5, { lowerIsBetter: true }), { text: '+5.0%', tone: 'down' });
  assert.deepEqual(formatChange(null, { lowerIsBetter: true }), { text: '—', tone: 'none' });
});

test('approved presentation: every value format the backend analytics modules emit has a display rule', () => {
  const src = backend('analyticsModules.js');
  const used = new Set([...src.matchAll(/format: '([a-z]+)'/g)].map((m) => m[1]));
  const formatsBlock = src.match(/const FORMATS = [^{]*\{([\s\S]*?)\}\)?;/);
  if (formatsBlock) for (const m of formatsBlock[1].matchAll(/: '([a-z]+)'/g)) used.add(m[1]);
  const known = ['number', 'percent', 'duration', 'decimal', 'amount', 'text'];
  for (const format of used) assert.ok(known.includes(format), `format "${format}" has no display rule in formatAnalyticsValue`);
  assert.ok(used.has('percent') && used.has('decimal'), 'CTR and position formats are present');
});

test('approved presentation: the geographic boundary map stays deferred (ISO country tiles and bars only)', () => {
  const view = fs.readFileSync(new URL('../components/admin/analytics/AnalyticsModuleView.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(view, /geojson|topojson|<path[^>]*\bd=\{?[^}]*boundar|choropleth|leaflet|mapbox/i);
  assert.match(view, /countryTileGroups\(section\.items\)/);
});
