// AUTH-01 (security correction) — a minimal, dependency-free, in-memory
// fixed-window rate limiter, keyed by a caller-supplied string (the
// extracted trusted client IP, see lib/clientIp.js). Exists specifically
// because the Backend's own per-route rate limiters (loginLimiter,
// refreshLimiter, logoutLimiter — Backend/src/modules/auth/auth.routes.js)
// key on req.ip, which — for requests arriving through the same-origin
// proxy — would otherwise resolve to this proxy's own single outbound
// address for every distinct admin, collapsing everyone into one shared
// bucket (exactly the failure mode Backend/src/config/env.js's own
// TRUST_PROXY comment already documents and warns against). Enforcing a
// second, independent, per-real-client-IP limit HERE — before the Backend
// is ever called — restores real per-client fairness for the proxied path
// without touching the Backend's own trust-proxy configuration at all
// (never globally increased, never route-specific trust invented there).
//
// This is a courtesy/fairness layer, not the sole line of defense: the
// Backend's own rate limiter still runs for every request (proxied or
// direct) and is still the authoritative one for anyone bypassing this
// proxy entirely. A caller with no identifiable client IP (no trusted
// X-Forwarded-For/X-Real-IP at all — see clientIp.js) is bucketed together
// under one shared, strict key rather than exempted, since fairness can't
// honestly be offered to a caller this code cannot actually distinguish.
const UNKNOWN_CLIENT_BUCKET_KEY = '__unknown_client__';

const buckets = new Map(); // `${routeKey}:${clientKey}` -> { count, windowStartedAt }

function now() {
  return Date.now();
}

/**
 * Returns { allowed, retryAfterMs }. `clientKey` should be the result of
 * extractTrustedClientIp(request), or null — a null/empty key is mapped to
 * the single shared "unknown client" bucket, deliberately much stricter
 * than any real per-IP bucket (see `max` usage at each call site).
 */
export function checkRateLimit(routeKey, clientKey, { windowMs, max }) {
  const effectiveKey = clientKey || UNKNOWN_CLIENT_BUCKET_KEY;
  const bucketKey = `${routeKey}:${effectiveKey}`;
  const current = buckets.get(bucketKey);
  const t = now();

  if (!current || t - current.windowStartedAt >= windowMs) {
    buckets.set(bucketKey, { count: 1, windowStartedAt: t });
    return { allowed: true, retryAfterMs: 0 };
  }

  if (current.count < max) {
    current.count += 1;
    return { allowed: true, retryAfterMs: 0 };
  }

  return { allowed: false, retryAfterMs: windowMs - (t - current.windowStartedAt) };
}

// Test-only: full reset between test cases, so one test's buckets can
// never leak into another's.
export function clearRateLimitStateForTests() {
  buckets.clear();
}
