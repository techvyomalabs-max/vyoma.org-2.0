// Geographic Analytics: ISO country codes for the dashboard tile map.
// Pure unit tests against the module builder with an in-memory data
// adapter: no database, no network, no Google API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODULE_BUILDERS } from './analyticsModules.js';
import { resolveDateRanges, validateFields } from './analyticsQuery.js';

const ranges = resolveDateRanges({ range: 'last7', compare: 'none' }, { today: '2026-12-20' });

function fakeData(countryRows) {
  const calls = [];
  return {
    calls,
    runReport: async (spec) => {
      calls.push(spec);
      const isCountry = spec.dimensions?.[0] === 'country' && spec.dimensions?.[1] === 'countryId';
      return { rows: isCountry ? countryRows : [], notices: [] };
    },
  };
}

const row = (country, countryId, activeUsers) => ({ dimensions: { country, countryId }, metrics: { activeUsers, sessions: activeUsers, engagementRate: 0.5, keyEvents: 0, sessionKeyEventRate: 0 }, range: 'current' });

test('the country report requests countryId alongside country, within the allowlist', async () => {
  const data = fakeData([]);
  await MODULE_BUILDERS.geographic({ data, ranges, filters: {} });
  const spec = data.calls.find((c) => c.dimensions?.[0] === 'country');
  assert.deepEqual(spec.dimensions, ['country', 'countryId']);
  assert.doesNotThrow(() => validateFields('data', { metrics: spec.metrics, dimensions: spec.dimensions }));
});

test('genuine ISO alpha-2 codes are passed to the bar items; anything else is left out', async () => {
  const data = fakeData([row('India', 'IN', 50), row('United States', 'US', 30), row('Unknown place', '(not set)', 5)]);
  const payload = await MODULE_BUILDERS.geographic({ data, ranges, filters: {} });
  const bars = payload.sections.find((s) => s.key === 'top-countries');
  assert.deepEqual(bars.items.map((i) => [i.label, i.code ?? null]), [['India', 'IN'], ['United States', 'US'], ['Unknown place', null]]);
  assert.ok(payload.unavailable.some((u) => u.feature === 'Geographic boundary map'));
});

test('without any codes the tile map is reported unavailable and no code is invented', async () => {
  const data = fakeData([row('India', '(not set)', 50)]);
  const payload = await MODULE_BUILDERS.geographic({ data, ranges, filters: {} });
  const bars = payload.sections.find((s) => s.key === 'top-countries');
  assert.equal(bars.items[0].code, undefined);
  assert.ok(payload.unavailable.some((u) => u.feature === 'Country tile map'));
});
