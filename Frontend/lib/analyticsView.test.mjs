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
