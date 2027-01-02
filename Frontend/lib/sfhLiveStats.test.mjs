import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySfhStats, createSfhStatsReader, parseSfhStats, REFRESH_MS, RETRY_MS, SFH_STATS_URL } from './sfhLiveStats.mjs';

const payload = (courses = 513, learners = 137864) => ({
  code: 200,
  message: 'Success',
  institution: { num_courses: courses, num_students: learners, num_teachers: 133, touchprints_achieved: 17047.5, elearning_hours: 2647859 },
});
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('parseSfhStats reads learners and courses, and rejects anything unusable', () => {
  assert.deepEqual(parseSfhStats(payload()), { learners: 137864, courses: 513 });
  for (const bad of [null, {}, { code: 200 }, { ...payload(), code: 500 }, payload(0), payload(513, -1), payload('513'), payload(513, 1.5)]) {
    assert.equal(parseSfhStats(bad), null);
  }
});

test('applySfhStats updates only the two matching metrics and does not mutate the CMS content', () => {
  const content = {
    IMPACT: [{ value: '136,075', label: 'Transformed  individuals', active: false }, { value: '22', label: 'Touch-Prints' }],
    OUTPUT: [{ value: '453', label: 'Free Courses' }, { value: '52', label: 'Paid Courses' }, { value: '505', label: 'Courses' }],
    SEO: { title: 'x' },
  };
  const before = structuredClone(content);
  const out = applySfhStats(content, { learners: 137864, courses: 513 }, ['IMPACT', 'OUTPUT', 'MISSING']);
  assert.deepEqual(out.IMPACT[0], { value: '137,864', label: 'Transformed  individuals', active: false });
  assert.deepEqual(out.IMPACT[1], before.IMPACT[1]);
  assert.deepEqual(out.OUTPUT.map((m) => m.value), ['453', '52', '513']);
  assert.ok(!('MISSING' in out));
  assert.deepEqual(content, before);
});

test('applySfhStats returns the CMS content unchanged when there are no live figures', () => {
  const content = { STATS: [{ value: '136,075', label: 'Transformed Individuals' }] };
  assert.equal(applySfhStats(content, null, ['STATS']), content);
});

test('concurrent first requests share one call, and the result is reused until it is due for refresh', async () => {
  const calls = [];
  let t = 0;
  const read = createSfhStatsReader({ now: () => t, fetchImpl: async (url) => { calls.push(url); return ok(payload()); } });
  const results = await Promise.all([read(), read(), read()]);
  for (const r of results) assert.deepEqual(r, { learners: 137864, courses: 513 });
  t = REFRESH_MS - 1;
  await read();
  assert.deepEqual(calls, [SFH_STATS_URL]);
});

test('a due refresh never delays the page: the last figures are returned while it runs', async () => {
  let t = 0;
  let release;
  const responses = [Promise.resolve(ok(payload())), new Promise((resolve) => { release = resolve; })];
  const read = createSfhStatsReader({ now: () => t, fetchImpl: () => responses.shift() });
  await read();
  t = REFRESH_MS;
  assert.equal((await read()).courses, 513);
  release(ok(payload(520, 140000)));
  await settle();
  assert.deepEqual(await read(), { learners: 140000, courses: 520 });
});

test('failures give null at first, keep the last good figures later, and are not retried on every page view', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let clock = 0;
  let calls = 0;
  let mode = 'down';
  const read = createSfhStatsReader({
    now: () => clock,
    fetchImpl: async () => {
      calls += 1;
      if (mode === 'down') throw new Error('network');
      if (mode === '503') return { ok: false, status: 503 };
      if (mode === 'html') return { ok: true, status: 200, json: async () => { throw new SyntaxError('not JSON'); } };
      return ok(payload());
    },
  });
  assert.equal(await read(), null);
  assert.equal(await read(), null);
  assert.equal(calls, 1);

  mode = 'up';
  clock += RETRY_MS;
  assert.equal((await read()).learners, 137864);

  for (mode of ['503', 'html']) {
    clock += REFRESH_MS;
    await read();
    await settle();
    assert.equal((await read()).learners, 137864);
  }
  assert.equal(calls, 4);
});
