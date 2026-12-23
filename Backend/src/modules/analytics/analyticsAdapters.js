import { GOOGLE_SCOPES, AnalyticsError } from './googleClient.js';
import {
  buildRunReportBody, buildRealtimeBody, buildCohortBody, buildFunnelBody, normalizeReport, normalizeFunnel, normalizeSearchConsole,
  searchConsoleFilterGroups, SEARCH_CONSOLE_DIMENSIONS, MAX_ROWS,
} from './analyticsQuery.js';

// Thin adapters over the three Google APIs, plus the shared bounded cache
// and quota guard. `client` is createGoogleClient(); every test injects a
// mock transport behind it.

const DATA_API = 'https://analyticsdata.googleapis.com/v1beta';
// Funnel reports exist only in the Data API v1alpha (pending live verification).
const DATA_API_ALPHA = 'https://analyticsdata.googleapis.com/v1alpha';
const SEARCH_CONSOLE_API = 'https://www.googleapis.com/webmasters/v3';

export function createGa4DataAdapter({ client, propertyId }) {
  const property = `properties/${propertyId}`;
  return {
    async runReport(spec) {
      return normalizeReport(await client(`${DATA_API}/${property}:runReport`, buildRunReportBody(spec), GOOGLE_SCOPES.analytics));
    },
    async runCohortReport(spec) {
      return normalizeReport(await client(`${DATA_API}/${property}:runReport`, buildCohortBody(spec), GOOGLE_SCOPES.analytics));
    },
    async runFunnelReport(spec) {
      return normalizeFunnel(await client(`${DATA_API_ALPHA}/${property}:runFunnelReport`, buildFunnelBody(spec), GOOGLE_SCOPES.analytics));
    },
    // Confirms which metrics/dimensions the property actually offers
    // (including any custom definitions) before reports are trusted.
    async getMetadata() {
      const meta = await client(`${DATA_API}/${property}/metadata`, undefined, GOOGLE_SCOPES.analytics);
      return { metrics: (meta.metrics || []).map((m) => m.apiName), dimensions: (meta.dimensions || []).map((d) => d.apiName) };
    },
    // Validates a metric/dimension combination with Google before use.
    async checkCompatibility({ metrics, dimensions = [] }) {
      const res = await client(
        `${DATA_API}/${property}:checkCompatibility`,
        { metrics: metrics.map((name) => ({ name })), dimensions: dimensions.map((name) => ({ name })) },
        GOOGLE_SCOPES.analytics
      );
      const incompatible = [...(res.dimensionCompatibilities || []), ...(res.metricCompatibilities || [])]
        .filter((c) => c.compatibility === 'INCOMPATIBLE')
        .map((c) => c.dimensionMetadata?.apiName || c.metricMetadata?.apiName);
      return { compatible: incompatible.length === 0, incompatible };
    },
  };
}

export function createGa4RealtimeAdapter({ client, propertyId }) {
  return {
    async runRealtimeReport(spec) {
      return normalizeReport(await client(`${DATA_API}/properties/${propertyId}:runRealtimeReport`, buildRealtimeBody(spec), GOOGLE_SCOPES.analytics));
    },
  };
}

export function createSearchConsoleAdapter({ client, siteUrl }) {
  return {
    async query({ startDate, endDate, dimensions = [], rowLimit = 100, filters = {} }) {
      if (!siteUrl) throw new AnalyticsError('ANALYTICS_NOT_CONNECTED', 'Search Console is not configured.', { status: 200 });
      if (dimensions.some((d) => !SEARCH_CONSOLE_DIMENSIONS.includes(d))) throw new AnalyticsError('ANALYTICS_FIELD_NOT_ALLOWED', 'The requested Search Console fields are not allowed.', { status: 400 });
      const dimensionFilterGroups = searchConsoleFilterGroups(filters);
      const res = await client(
        `${SEARCH_CONSOLE_API}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
        { startDate, endDate, dimensions, rowLimit: Math.min(MAX_ROWS, Math.max(1, rowLimit)), dataState: 'final', ...(dimensionFilterGroups.length ? { dimensionFilterGroups } : {}) },
        GOOGLE_SCOPES.searchConsole
      );
      return normalizeSearchConsole(res, dimensions);
    },
    // Submitted sitemaps (Search Console Sitemaps API, same read-only scope).
    async listSitemaps() {
      if (!siteUrl) throw new AnalyticsError('ANALYTICS_NOT_CONNECTED', 'Search Console is not configured.', { status: 200 });
      const res = await client(`${SEARCH_CONSOLE_API}/sites/${encodeURIComponent(siteUrl)}/sitemaps`, undefined, GOOGLE_SCOPES.searchConsole);
      const num = (v) => (v === undefined || v === null || Number.isNaN(Number(v)) ? null : Number(v));
      return (res.sitemap || []).slice(0, 50).map((s) => ({
        path: s.path ?? null,
        lastSubmitted: s.lastSubmitted ?? null,
        lastDownloaded: s.lastDownloaded ?? null,
        isPending: Boolean(s.isPending),
        warnings: num(s.warnings),
        errors: num(s.errors),
        // Web pages only (image and other content types are counted separately by Google).
        submittedPages: num((s.contents || []).find((c) => c.type === 'web')?.submitted),
      }));
    },
  };
}

// --- Bounded cache --------------------------------------------------------------------

export function createAnalyticsCache({ maxEntries = 200, ttlMs = 600000, now = () => Date.now() } = {}) {
  const store = new Map();
  return {
    get(key) {
      const hit = store.get(key);
      if (!hit) return undefined;
      if (hit.expiresAt <= now()) {
        store.delete(key);
        return undefined;
      }
      store.delete(key);
      store.set(key, hit); // most recently used last
      return hit.value;
    },
    set(key, value, ttl = ttlMs) {
      store.delete(key);
      store.set(key, { value, expiresAt: now() + ttl });
      while (store.size > maxEntries) store.delete(store.keys().next().value);
    },
    clear() {
      store.clear();
    },
    get size() {
      return store.size;
    },
  };
}

// --- Quota guard ----------------------------------------------------------------------
//
// Protects the property's Google quota: at most `maxConcurrent` upstream
// reports at once (GA4 allows 10 concurrent requests per property), at most
// `maxPerMinute` per minute, and a cool-down after Google reports
// exhaustion (429) or the remaining hourly tokens fall below a reserve. A
// request waits (in order) up to `waitMs` for a free slot; beyond that, or
// over the per-minute cap or during a cool-down, it fails fast with
// ANALYTICS_QUOTA_EXHAUSTED.
//
// Fresh figures on request (the dashboard's Refresh) may start only while less
// than `refreshShare` of the minute's requests are used, so ordinary report
// loading always keeps the rest of the minute: refreshes never lock other
// administrators out of the dashboards.
export function createQuotaGuard({ maxConcurrent = 8, maxPerMinute = 120, reserveTokens = 500, waitMs = 5000, refreshShare = 0.5, now = () => Date.now() } = {}) {
  let active = 0;
  const waiters = [];
  const acquire = () =>
    new Promise((resolve, reject) => {
      const waiter = { resolve, timer: setTimeout(() => { waiters.splice(waiters.indexOf(waiter), 1); reject(refuse(1000)); }, waitMs) };
      waiters.push(waiter);
    });
  const release = () => {
    const next = waiters.shift();
    if (next) {
      clearTimeout(next.timer);
      next.resolve();
    } else active -= 1;
  };
  let coolDownUntil = 0;
  let windowStart = now();
  let inWindow = 0;
  const refuse = (ms) => new AnalyticsError('ANALYTICS_QUOTA_EXHAUSTED', 'The analytics quota is used up for now. Try again later.', { status: 429, retryAfterMs: ms });
  const rollWindow = (t) => {
    if (t - windowStart >= 60000) {
      windowStart = t;
      inWindow = 0;
    }
  };
  // Time until the current one-minute window ends (at least one second).
  const untilWindowEnds = (t) => Math.max(1000, windowStart + 60000 - t);
  return {
    // Called once before a refresh report is built.
    admitRefresh() {
      const t = now();
      if (t < coolDownUntil) throw refuse(coolDownUntil - t);
      rollWindow(t);
      if (inWindow >= Math.floor(maxPerMinute * refreshShare)) {
        throw new AnalyticsError('ANALYTICS_REFRESH_DEFERRED', 'Fresh figures are paused for a moment so the dashboards stay available.', { status: 429, retryAfterMs: untilWindowEnds(t) });
      }
    },
    async run(task) {
      const t = now();
      if (t < coolDownUntil) throw refuse(coolDownUntil - t);
      rollWindow(t);
      if (inWindow >= maxPerMinute) throw refuse(untilWindowEnds(t));
      inWindow += 1;
      if (active >= maxConcurrent) await acquire(); // slot handed over by release()
      else active += 1;
      try {
        const result = await task();
        const remaining = result?.quota?.tokensPerHour?.remaining;
        if (typeof remaining === 'number' && remaining < reserveTokens) coolDownUntil = now() + 5 * 60000;
        return result;
      } catch (err) {
        if (err?.code === 'ANALYTICS_QUOTA_EXHAUSTED') coolDownUntil = now() + (err.retryAfterMs || 60000);
        throw err;
      } finally {
        release();
      }
    },
    get state() {
      return { active, coolingDown: now() < coolDownUntil };
    },
  };
}
