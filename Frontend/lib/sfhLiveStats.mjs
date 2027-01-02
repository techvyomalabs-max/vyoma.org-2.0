// Live learner and course totals from Sanskrit From Home (SFH), shown on the
// Home and Impact pages in place of the figures typed into the CMS.
//
// Source: the public endpoint behind the counters on sanskritfromhome.org.
// Only two of its fields are used:
//   num_students -> "Transformed Individuals"
//   num_courses  -> "Courses"
//
// Server-side only, read-only, and never written back to the CMS. The CMS
// figure is the fallback: if SFH is slow, down or returns something
// unexpected, the page renders exactly as it would without this module.
import { normalizeMetricLabel } from './impactOverview.mjs';

export const SFH_STATS_URL = 'https://www.sanskritfromhome.org/api/counter_hero_section.php';
export const REFRESH_MS = 60 * 60 * 1000;
export const RETRY_MS = 5 * 60 * 1000;
export const TIMEOUT_MS = 3000;

const FIELD_BY_LABEL = new Map([
  ['transformed individuals', 'learners'],
  ['courses', 'courses'],
]);

const isCount = (n) => Number.isSafeInteger(n) && n > 0;

// { learners, courses } or null when the response is not usable.
export function parseSfhStats(payload) {
  const learners = payload?.institution?.num_students;
  const courses = payload?.institution?.num_courses;
  return payload?.code === 200 && isCount(learners) && isCount(courses) ? { learners, courses } : null;
}

// Keeps the last good result. The first call waits for SFH (at most
// TIMEOUT_MS); later calls return the last good result at once and refresh it
// in the background when it is older than REFRESH_MS. After a failure, SFH is
// not called again for RETRY_MS, so an outage cannot slow every page view.
export function createSfhStatsReader({ fetchImpl = (...args) => fetch(...args), now = Date.now } = {}) {
  let stats = null;
  let nextAttemptAt = -Infinity;
  let inflight = null;

  async function refresh() {
    try {
      const res = await fetchImpl(SFH_STATS_URL, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseSfhStats(await res.json());
      if (!parsed) throw new Error('unexpected response');
      stats = parsed;
      nextAttemptAt = now() + REFRESH_MS;
    } catch (err) {
      nextAttemptAt = now() + RETRY_MS;
      console.warn(`[sfhLiveStats] Sanskrit From Home totals unavailable (${err?.message}); using the last known figures.`);
    }
  }

  return async function getSfhStats() {
    if (!inflight && now() >= nextAttemptAt) {
      inflight = refresh().finally(() => {
        inflight = null;
      });
    }
    if (!stats && inflight) await inflight;
    return stats;
  };
}

export const getSfhStats = createSfhStatsReader();

// Copy of `content` with the matching metrics in `sections` updated. Labels,
// order, visibility and every other metric are left alone.
export function applySfhStats(content, stats, sections) {
  if (!content || !stats) return content;
  const next = { ...content };
  for (const key of sections) {
    if (!Array.isArray(content[key])) continue;
    next[key] = content[key].map((item) => {
      const field = FIELD_BY_LABEL.get(normalizeMetricLabel(item?.label));
      return field ? { ...item, value: stats[field].toLocaleString('en-US') } : item;
    });
  }
  return next;
}
