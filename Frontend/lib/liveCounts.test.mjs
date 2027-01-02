// Sanskrit From Home live counts on the public pages (lib/liveCounts.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatLiveCount, withLiveCourseCount, learnersPhrase } from './liveCounts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = [
  { value: '3', label: 'Mobile Apps' },
  { value: '453', label: 'Free Courses' },
  { value: '52', label: 'Paid Courses' },
  { value: '505', label: 'Courses' },
  { value: '11', label: 'Papers Published' },
];

test('formats counts with the same 1,234,567 grouping as the Impact values', () => {
  assert.equal(formatLiveCount(512), '512');
  assert.equal(formatLiveCount(166842), '166,842');
  assert.equal(formatLiveCount(1234567.4), '1,234,567');
});

test('Impact: only the "Courses" total takes the live count; free/paid and the order are unchanged', () => {
  const out = withLiveCourseCount(OUTPUT, 1512);
  assert.deepEqual(out.map((i) => i.label), OUTPUT.map((i) => i.label));
  assert.equal(out.find((i) => i.label === 'Courses').value, '1,512');
  assert.equal(out.find((i) => i.label === 'Free Courses').value, '453');
  assert.equal(out.find((i) => i.label === 'Paid Courses').value, '52');
  assert.equal(OUTPUT[3].value, '505', 'input is not mutated');
});

test('Impact: without a usable live count, the CMS values are shown as they are', () => {
  for (const courses of [null, undefined, 0, -1, Number.NaN]) {
    assert.deepEqual(withLiveCourseCount(OUTPUT, courses), OUTPUT);
  }
  assert.equal(withLiveCourseCount(null, 500), null);
});

test('About: live learner phrase, or the original wording as the fallback', () => {
  assert.equal(learnersPhrase(166842), 'over 166,842 learners');
  assert.equal(learnersPhrase(null), 'over a lakh learners');
  assert.equal(learnersPhrase(0), 'over a lakh learners');
});

test('the Impact and About pages use the live counts with a CMS fallback', () => {
  const impact = readFileSync(path.join(__dirname, '..', 'app', '(public)', 'impact', 'page.js'), 'utf8');
  assert.match(impact, /getCommunityStats\(\)/);
  assert.match(impact, /withLiveCourseCount\(formatImpactMetricItems\(toActiveContentArray\(OUTPUT\)\), liveStats\.courses\)/);
  const about = readFileSync(path.join(__dirname, '..', 'app', '(public)', 'about', 'page.js'), 'utf8');
  assert.match(about, /serving \{learnersPhrase\(liveStats\.learners\)\} across the world/);
});
