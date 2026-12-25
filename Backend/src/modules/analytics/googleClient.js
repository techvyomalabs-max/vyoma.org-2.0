import crypto from 'node:crypto';

// Google API access for analytics: service-account authentication and a
// bounded HTTP client. No Google SDK dependency is used; the OAuth 2.0
// service-account (JWT bearer) flow is implemented with node:crypto.
//
// Safety:
// - Every request has a timeout (AbortController).
// - Retries only for transient upstream failures (HTTP 500/502/503/504 or a
//   network error), at most `maxRetries` times with backoff. Quota (429),
//   permission (401/403) and invalid-query (400) errors are never retried.
// - Errors are mapped to safe codes; no Google response body, token,
//   private key or service-account address is ever included in an error.
// - `transport` (a fetch-compatible function) is injectable; tests always
//   inject a mock, so no test ever reaches Google.

export const GOOGLE_SCOPES = Object.freeze({
  analytics: 'https://www.googleapis.com/auth/analytics.readonly',
  searchConsole: 'https://www.googleapis.com/auth/webmasters.readonly',
});
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export class AnalyticsError extends Error {
  constructor(code, message, { status = 503, retryAfterMs } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    if (retryAfterMs) this.retryAfterMs = retryAfterMs;
  }
}

const base64url = (input) => Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

export function signServiceAccountJwt({ clientEmail, privateKey, scope, now = Date.now() }) {
  const iat = Math.floor(now / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({ iss: clientEmail, scope, aud: TOKEN_URL, iat, exp: iat + 3600 }));
  const signature = crypto.createSign('RSA-SHA256').update(`${header}.${claims}`).sign(privateKey);
  return `${header}.${claims}.${base64url(signature)}`;
}

// Authentication abstraction: returns `getAccessToken(scope)`. Tokens are
// cached in memory until shortly before expiry; nothing is persisted.
export function createServiceAccountTokenProvider({ clientEmail, privateKey, transport, timeoutMs = 10000, now = () => Date.now() }) {
  const cache = new Map();
  return async function getAccessToken(scope) {
    const cached = cache.get(scope);
    if (cached && cached.expiresAt - 60000 > now()) return cached.token;
    let assertion;
    try {
      assertion = signServiceAccountJwt({ clientEmail, privateKey, scope, now: now() });
    } catch {
      throw new AnalyticsError('ANALYTICS_MISCONFIGURED', 'The analytics service account key could not be used.');
    }
    const res = await timedFetch(transport, TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    }, timeoutMs);
    if (!res.ok) throw new AnalyticsError('ANALYTICS_AUTH_FAILED', 'Analytics authentication failed.');
    const body = await res.json().catch(() => null);
    if (!body?.access_token) throw new AnalyticsError('ANALYTICS_AUTH_FAILED', 'Analytics authentication failed.');
    cache.set(scope, { token: body.access_token, expiresAt: now() + (Number(body.expires_in) || 3600) * 1000 });
    return body.access_token;
  };
}

async function timedFetch(transport, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await transport(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) throw new AnalyticsError('ANALYTICS_TIMEOUT', 'The analytics service did not respond in time.', { status: 504 });
    throw Object.assign(new AnalyticsError('ANALYTICS_UNAVAILABLE', 'The analytics service could not be reached.'), { transient: true, cause: err?.name });
  } finally {
    clearTimeout(timer);
  }
}

const TRANSIENT = new Set([500, 502, 503, 504]);

function mapHttpError(status) {
  if (status === 429) return new AnalyticsError('ANALYTICS_QUOTA_EXHAUSTED', 'The analytics quota is used up for now. Try again later.', { status: 429, retryAfterMs: 60000 });
  if (status === 401 || status === 403) return new AnalyticsError('ANALYTICS_PERMISSION_DENIED', 'The analytics service account does not have access to this property.', { status: 502 });
  if (status === 400) return new AnalyticsError('ANALYTICS_INVALID_QUERY', 'The analytics query was not accepted.', { status: 502 });
  if (status === 404) return new AnalyticsError('ANALYTICS_NOT_FOUND', 'The analytics property or site was not found.', { status: 502 });
  return Object.assign(new AnalyticsError('ANALYTICS_UPSTREAM_ERROR', 'The analytics service returned an error.', { status: 502 }), { transient: TRANSIENT.has(status) });
}

// Calls a Google API (POST with a JSON body, or GET when body is undefined)
// with auth, timeout and controlled retries.
export function createGoogleClient({ transport, getAccessToken, timeoutMs = 10000, maxRetries = 2, backoffMs = 250, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  return async function postJson(url, body, scope) {
    let attempt = 0;
    for (;;) {
      try {
        const token = await getAccessToken(scope);
        const res = await timedFetch(transport, url, body === undefined
          ? { method: 'GET', headers: { Authorization: `Bearer ${token}` } }
          : { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs);
        if (!res.ok) throw mapHttpError(res.status);
        const json = await res.json().catch(() => null);
        if (!json || typeof json !== 'object') throw new AnalyticsError('ANALYTICS_UPSTREAM_ERROR', 'The analytics service returned an unreadable response.', { status: 502 });
        return json;
      } catch (err) {
        const error = err instanceof AnalyticsError ? err : new AnalyticsError('ANALYTICS_UPSTREAM_ERROR', 'The analytics service returned an error.', { status: 502 });
        if (!error.transient || attempt >= maxRetries) throw error;
        attempt += 1;
        // eslint-disable-next-line no-await-in-loop
        await sleep(backoffMs * 2 ** (attempt - 1));
      }
    }
  };
}
