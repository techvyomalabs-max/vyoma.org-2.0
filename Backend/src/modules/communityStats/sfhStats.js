// Live learner and course counts from Sanskrit From Home (SFH), shown on the
// public Impact and About pages.
//
// Source: SFH's own public counter feed -- the numbers sanskritfromhome.org
// displays on its home page. No key or account is needed:
//   GET https://www.sanskritfromhome.org/api/counter_hero_section.php
//   -> { institution: { num_students, num_courses, ... } }
// SFH_STATS_URL in the backend .env can point elsewhere (https only), or be
// "off" to switch this off; the pages then show their CMS / built-in values.
//
// Only the two counts are kept. The last good answer is held in memory and
// refreshed every 6 hours; after a failure it waits 10 minutes before trying
// again, and keeps serving the last good counts meanwhile. Nothing is logged
// except what went wrong. This is Vyoma.org's own implementation: it shares
// no code, settings or credentials with any other project.

const DEFAULT_URL = 'https://www.sanskritfromhome.org/api/counter_hero_section.php';
const REFRESH_MS = 6 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_REASONABLE_COUNT = 100_000_000;

let lastGood = null; // { learners, courses, fetchedAt }
let nextAttemptAt = 0;
let inFlight = null;

export function sfhStatsUrl(env = process.env) {
  const raw = String(env.SFH_STATS_URL || '').trim();
  if (raw.toLowerCase() === 'off') return null;
  if (!raw) return DEFAULT_URL;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function toCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n < MAX_REASONABLE_COUNT ? Math.round(n) : null;
}

// Only the two counts are read from the feed.
export function parseSfhCounts(body) {
  const learners = toCount(body?.institution?.num_students);
  const courses = toCount(body?.institution?.num_courses);
  return learners && courses ? { learners, courses } : null;
}

async function fetchCounts(url, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'VyomaOrg/2.0' },
      signal: controller.signal,
      redirect: 'error',
    });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    const text = await res.text();
    if (text.length > MAX_BODY_BYTES) throw new Error('answer too large');
    // SFH's feed starts with blank lines before the JSON.
    const counts = parseSfhCounts(JSON.parse(text.trim()));
    if (!counts) throw new Error('had no usable counts');
    return counts;
  } catch (err) {
    throw new Error(err?.name === 'AbortError' ? 'timed out' : err?.message || String(err));
  } finally {
    clearTimeout(timer);
  }
}

function refresh(url, fetchImpl) {
  if (inFlight) return inFlight;
  inFlight = fetchCounts(url, fetchImpl)
    .then((counts) => {
      lastGood = { ...counts, fetchedAt: new Date().toISOString() };
      nextAttemptAt = Date.now() + REFRESH_MS;
      return lastGood;
    })
    .catch((err) => {
      nextAttemptAt = Date.now() + RETRY_AFTER_FAILURE_MS;
      console.warn(`[sfhStats] Could not refresh Sanskrit From Home counts: ${err?.message || err}`);
      return lastGood;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

// The latest counts, or null when SFH has not answered yet (or the feature
// is off). Only the very first call waits; later refreshes run in the
// background while the last good counts are served.
export async function getSfhStats({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const url = sfhStatsUrl(env);
  if (!url) return null;
  if (Date.now() >= nextAttemptAt) {
    const pending = refresh(url, fetchImpl);
    if (!lastGood) return pending;
  }
  return lastGood;
}

export function resetSfhStatsForTests() {
  lastGood = null;
  nextAttemptAt = 0;
  inFlight = null;
}
