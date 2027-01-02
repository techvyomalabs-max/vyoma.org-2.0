// Sanskrit From Home live counts (sfhStats.js): parsing, caching, failure
// handling and the on/off setting. Never calls the network (fake fetch).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { getSfhStats, parseSfhCounts, sfhStatsUrl, resetSfhStatsForTests } from './sfhStats.js';

beforeEach(() => resetSfhStatsForTests());

const FEED = '\n\n{"institution":{"num_courses":"512","num_students":"166842","num_tutors":"40"}}';

function fakeFetch(responses) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    const next = responses.length > 1 ? responses.shift() : responses[0];
    if (next instanceof Error) throw next;
    return new Response(next.body, { status: next.status ?? 200 });
  };
  impl.calls = calls;
  return impl;
}

test('parses only the two counts from the SFH feed (which starts with blank lines)', async () => {
  const fetchImpl = fakeFetch([{ body: FEED }]);
  const stats = await getSfhStats({ env: {}, fetchImpl });
  assert.equal(stats.learners, 166842);
  assert.equal(stats.courses, 512);
  assert.ok(stats.fetchedAt);
  assert.deepEqual(Object.keys(stats).sort(), ['courses', 'fetchedAt', 'learners']);
  assert.equal(fetchImpl.calls[0].url, 'https://www.sanskritfromhome.org/api/counter_hero_section.php');
  assert.equal(fetchImpl.calls[0].init.redirect, 'error');
});

test('rejects missing, zero, negative, non-numeric and absurd counts', () => {
  assert.equal(parseSfhCounts(null), null);
  assert.equal(parseSfhCounts({ institution: { num_courses: 5 } }), null);
  assert.equal(parseSfhCounts({ institution: { num_courses: 0, num_students: 10 } }), null);
  assert.equal(parseSfhCounts({ institution: { num_courses: -3, num_students: 10 } }), null);
  assert.equal(parseSfhCounts({ institution: { num_courses: 'many', num_students: 10 } }), null);
  assert.equal(parseSfhCounts({ institution: { num_courses: 5, num_students: 1e12 } }), null);
  assert.deepEqual(parseSfhCounts({ institution: { num_courses: '5', num_students: 10.4 } }), { learners: 10, courses: 5 });
});

test('counts are cached: a second request within 6 hours does not call SFH again', async () => {
  const fetchImpl = fakeFetch([{ body: FEED }]);
  await getSfhStats({ env: {}, fetchImpl });
  await getSfhStats({ env: {}, fetchImpl });
  assert.equal(fetchImpl.calls.length, 1);
});

test('concurrent first requests share one SFH call', async () => {
  const fetchImpl = fakeFetch([{ body: FEED }]);
  const results = await Promise.all([1, 2, 3, 4].map(() => getSfhStats({ env: {}, fetchImpl })));
  assert.equal(fetchImpl.calls.length, 1);
  assert.ok(results.every((r) => r.courses === 512));
});

test('when SFH fails with nothing cached, the result is null (pages show their CMS values)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const response of [{ body: 'oops', status: 500 }, { body: '<html>not json</html>' }, { body: '{"institution":{}}' }, new Error('ECONNRESET')]) {
    resetSfhStatsForTests();
    assert.equal(await getSfhStats({ env: {}, fetchImpl: fakeFetch([response]) }), null);
  }
});

test('a failed refresh keeps serving the last good counts', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const realNow = Date.now;
  let now = realNow();
  t.mock.method(Date, 'now', () => now);
  const fetchImpl = fakeFetch([{ body: FEED }, { body: 'down', status: 503 }]);
  const first = await getSfhStats({ env: {}, fetchImpl });
  now += 7 * 60 * 60 * 1000; // past the 6-hour refresh
  const second = await getSfhStats({ env: {}, fetchImpl });
  await new Promise((r) => setImmediate(r));
  assert.equal(second.courses, first.courses);
  assert.equal((await getSfhStats({ env: {}, fetchImpl })).courses, 512);
});

test('SFH_STATS_URL: "off" switches it off, only https overrides are accepted', async () => {
  assert.equal(sfhStatsUrl({ SFH_STATS_URL: 'off' }), null);
  assert.equal(sfhStatsUrl({ SFH_STATS_URL: 'OFF' }), null);
  assert.equal(sfhStatsUrl({ SFH_STATS_URL: 'http://example.org/feed' }), null);
  assert.equal(sfhStatsUrl({ SFH_STATS_URL: 'not a url' }), null);
  assert.equal(sfhStatsUrl({ SFH_STATS_URL: 'https://example.org/feed' }), 'https://example.org/feed');
  const fetchImpl = fakeFetch([{ body: FEED }]);
  assert.equal(await getSfhStats({ env: { SFH_STATS_URL: 'off' }, fetchImpl }), null);
  assert.equal(fetchImpl.calls.length, 0);
});
