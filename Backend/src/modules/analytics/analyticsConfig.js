// Server-side analytics configuration (Google Analytics 4 + Search Console).
//
// Credentials live ONLY in the server environment and are never returned by
// any API: status reports list configuration NAMES that are missing or
// invalid, never values. Live Google calls are impossible unless
// ANALYTICS_LIVE is exactly "enabled" AND the configuration is complete, so
// development and test environments stay "not connected" by default and can
// never pollute or read the production property by accident.

export const ANALYTICS_ENV = Object.freeze({
  live: 'ANALYTICS_LIVE',
  propertyId: 'GA4_PROPERTY_ID',
  serviceAccountEmail: 'GOOGLE_SERVICE_ACCOUNT_EMAIL',
  serviceAccountKey: 'GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY',
  searchConsoleSite: 'SEARCH_CONSOLE_SITE_URL',
  timeoutMs: 'ANALYTICS_TIMEOUT_MS',
  cacheTtlSeconds: 'ANALYTICS_CACHE_TTL_SECONDS',
  timeZone: 'ANALYTICS_TIMEZONE',
});

// Report dates (today, donation day boundaries) are computed in this zone
// unless ANALYTICS_TIMEZONE names another valid IANA zone.
export const DEFAULT_ANALYTICS_TIME_ZONE = 'Asia/Kolkata';

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

// An invalid zone never reaches Intl at request time (where it would throw a
// RangeError on every request): it is reported by NAME as invalid
// configuration and the default zone is used for date arithmetic instead.
export function resolveAnalyticsTimeZone(source = process.env) {
  const raw = typeof source?.[ANALYTICS_ENV.timeZone] === 'string' ? source[ANALYTICS_ENV.timeZone].trim() : '';
  if (!raw) return { timeZone: DEFAULT_ANALYTICS_TIME_ZONE, valid: true, configured: false };
  if (isValidTimeZone(raw)) return { timeZone: raw, valid: true, configured: true };
  return { timeZone: DEFAULT_ANALYTICS_TIME_ZONE, valid: false, configured: true };
}

const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_CACHE_TTL_SECONDS = 600;

function boundedInt(raw, fallback, min, max) {
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function validSearchConsoleSite(value) {
  // URL-prefix property ("https://vyoma.org/") or domain property ("sc-domain:vyoma.org").
  return /^sc-domain:[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) || /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/$/i.test(value);
}

// Returns the validated configuration plus a credential-free status.
export function readAnalyticsConfig(source = process.env) {
  const get = (key) => (typeof source[key] === 'string' ? source[key].trim() : '');
  const missing = [];
  const invalid = [];

  const propertyId = get(ANALYTICS_ENV.propertyId);
  if (!propertyId) missing.push(ANALYTICS_ENV.propertyId);
  else if (!/^\d{6,12}$/.test(propertyId)) invalid.push(ANALYTICS_ENV.propertyId);

  const clientEmail = get(ANALYTICS_ENV.serviceAccountEmail);
  if (!clientEmail) missing.push(ANALYTICS_ENV.serviceAccountEmail);
  else if (!/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/i.test(clientEmail)) invalid.push(ANALYTICS_ENV.serviceAccountEmail);

  // Environment values commonly carry the PEM with literal "\n" escapes.
  const privateKey = get(ANALYTICS_ENV.serviceAccountKey).replace(/\\n/g, '\n');
  if (!privateKey) missing.push(ANALYTICS_ENV.serviceAccountKey);
  else if (!/-----BEGIN (RSA )?PRIVATE KEY-----[\s\S]+-----END (RSA )?PRIVATE KEY-----/.test(privateKey)) invalid.push(ANALYTICS_ENV.serviceAccountKey);

  const searchConsoleSite = get(ANALYTICS_ENV.searchConsoleSite);
  const searchConsole = searchConsoleSite
    ? validSearchConsoleSite(searchConsoleSite)
      ? 'configured'
      : (invalid.push(ANALYTICS_ENV.searchConsoleSite), 'invalid')
    : 'not-configured';

  // An invalid report time zone is a misconfiguration like any other: live
  // reports stay off until it is corrected, so report periods are never
  // silently computed in a zone the operator did not intend.
  const zone = resolveAnalyticsTimeZone(source);
  if (!zone.valid) invalid.push(ANALYTICS_ENV.timeZone);

  const live = get(ANALYTICS_ENV.live) === 'enabled';
  let state;
  if (!live) state = 'not-connected';
  else if (missing.length || invalid.length) state = 'misconfigured';
  else state = 'ready';

  return {
    state,
    // Safe to return to authorised administrators: names only.
    status: { state, live, missing, invalid, searchConsole },
    // Server-only; never serialised into a response.
    secrets: state === 'ready' ? { propertyId, clientEmail, privateKey, searchConsoleSite: searchConsole === 'configured' ? searchConsoleSite : null } : null,
    timeZone: zone.timeZone,
    timeoutMs: boundedInt(source[ANALYTICS_ENV.timeoutMs], DEFAULT_TIMEOUT_MS, 1000, 30000),
    cacheTtlMs: boundedInt(source[ANALYTICS_ENV.cacheTtlSeconds], DEFAULT_CACHE_TTL_SECONDS, 30, 3600) * 1000,
  };
}
