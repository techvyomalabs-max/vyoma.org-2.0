// Finance daily donation activity chart layout. The server returns only days
// with verified donations; the chart must draw one fixed slot per calendar
// day of the window so that a single active day is one narrow bar, not a bar
// stretched across the whole chart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dailyActivitySlots, barHeightPercent, indiaDay, seriesByCurrency } from './departmentFormat.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('a single USD data point occupies one of the window\'s day slots', () => {
  const [usd] = seriesByCurrency([{ day: '2026-12-18', currency: 'USD', amount: 50, donations: 1 }]);
  const slots = dailyActivitySlots(usd.points, { days: 14, endDay: '2026-12-21' });
  assert.equal(slots.length, 15, '14 x 24h rolling window touches 15 calendar days');
  assert.equal(slots[0].day, '2026-12-07');
  assert.equal(slots[14].day, '2026-12-21');
  const active = slots.filter((s) => s.hasData);
  assert.deepEqual(active.map((s) => [s.day, s.amount, s.donations]), [['2026-12-18', 50, 1]]);
  const heights = slots.map((s) => barHeightPercent(s.amount, usd.max));
  assert.equal(heights.filter((h) => h > 0).length, 1, 'only one bar is drawn');
  assert.equal(heights.filter((h) => h === 0).length, 14, 'the other days are empty slots');
});

test('slot count does not depend on how many days had activity', () => {
  const one = dailyActivitySlots([{ day: '2026-12-20', amount: 1, donations: 1 }], { days: 14, endDay: '2026-12-21' });
  const many = dailyActivitySlots(
    Array.from({ length: 10 }, (_, i) => ({ day: `2026-12-${String(10 + i).padStart(2, '0')}`, amount: i + 1, donations: 1 })),
    { days: 14, endDay: '2026-12-21' }
  );
  assert.equal(one.length, many.length);
});

test('returned points outside the expected window are never dropped', () => {
  const slots = dailyActivitySlots([{ day: '2026-12-01', amount: 5, donations: 1 }, { day: '2026-12-22', amount: 7, donations: 2 }], { days: 14, endDay: '2026-12-21' });
  assert.equal(slots[0].day, '2026-12-01');
  assert.equal(slots[slots.length - 1].day, '2026-12-22');
  assert.equal(slots.filter((s) => s.hasData).length, 2);
});

test('without an as-of day the latest returned day ends the window; invalid input is ignored', () => {
  const slots = dailyActivitySlots([{ day: '2026-12-10', amount: 5, donations: 1 }, { day: 'not-a-day', amount: 9 }, { day: '2026-02-30', amount: 9 }], { days: 14 });
  assert.equal(slots.length, 15);
  assert.equal(slots[14].day, '2026-12-10');
  assert.deepEqual(dailyActivitySlots([], {}), []);
  assert.deepEqual(dailyActivitySlots(null, { endDay: 'x' }), []);
  assert.equal(dailyActivitySlots([], { days: 14, endDay: '2026-12-21' }).length, 15);
  assert.equal(dailyActivitySlots([], { days: -3, endDay: '2026-12-21' }).length, 15, 'invalid days falls back to 14');
});

test('bar heights scale to the series maximum, with zero for empty days and a visible minimum', () => {
  assert.equal(barHeightPercent(100, 100), 100);
  assert.equal(barHeightPercent(50, 100), 50);
  assert.equal(barHeightPercent(1, 1000), 4);
  assert.equal(barHeightPercent(0, 100), 0);
  assert.equal(barHeightPercent(5, 0), 0);
  assert.equal(barHeightPercent(undefined, 10), 0);
});

test('the as-of day is the India calendar day of the server timestamp', () => {
  assert.equal(indiaDay('2026-12-20T18:29:59.000Z'), '2026-12-20');
  assert.equal(indiaDay('2026-12-20T18:30:00.000Z'), '2026-12-21');
  assert.equal(indiaDay(undefined), null);
  assert.equal(indiaDay('garbage'), null);
});

test('the chart renders fixed day slots, not one flex bar per returned point', () => {
  const src = fs.readFileSync(path.join(root, 'components/admin/departments/MetricBlocks.jsx'), 'utf8');
  assert.match(src, /const slots = dailyActivitySlots\(points, \{ days, endDay \}\);/);
  assert.match(src, /slots\.map\(\(s\) =>/);
  assert.match(src, /barHeightPercent\(s\.amount, max\)/);
  assert.doesNotMatch(src, /\{points\.map\(\(p\) => \(\s*<div\s+key=\{p\.day\}/, 'bars are no longer one per returned point');
  const page = fs.readFileSync(path.join(root, 'app/admin/departments/[department]/page.js'), 'utf8');
  assert.match(page, /asOf=\{data\.generatedAt\}/);
});
