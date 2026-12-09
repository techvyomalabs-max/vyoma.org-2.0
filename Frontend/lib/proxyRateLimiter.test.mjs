// AUTH-01 (security correction) — regression coverage for the proxy's own
// per-client rate limiter, which restores real per-admin fairness for the
// five same-origin auth proxy routes (see proxyRateLimiter.js's own header
// comment for the full rationale).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkRateLimit, clearRateLimitStateForTests } from './proxyRateLimiter.js';

beforeEach(() => clearRateLimitStateForTests());

test('distinct clients do not unintentionally share one rate-limit bucket: two different client IPs each get their own full quota', () => {
  const opts = { windowMs: 1000, max: 2 };
  assert.equal(checkRateLimit('login-funnel', '203.0.113.1', opts).allowed, true);
  assert.equal(checkRateLimit('login-funnel', '203.0.113.1', opts).allowed, true);
  assert.equal(checkRateLimit('login-funnel', '203.0.113.1', opts).allowed, false, 'client A should now be limited');

  // Client B is completely unaffected by client A's own usage.
  assert.equal(checkRateLimit('login-funnel', '203.0.113.2', opts).allowed, true);
  assert.equal(checkRateLimit('login-funnel', '203.0.113.2', opts).allowed, true);
});

test('a null/unknown client key is bucketed separately from every real, identified client IP', () => {
  const opts = { windowMs: 1000, max: 2 };
  assert.equal(checkRateLimit('refresh', null, opts).allowed, true);
  assert.equal(checkRateLimit('refresh', null, opts).allowed, true);
  assert.equal(checkRateLimit('refresh', null, opts).allowed, false, 'the shared unknown-client bucket should now be limited');

  // A real, identified client is unaffected by however many unknown-IP
  // callers have already used up that shared bucket.
  assert.equal(checkRateLimit('refresh', '203.0.113.5', opts).allowed, true);
});

test('different routeKeys (e.g. login-funnel vs refresh) never share a bucket, even for the exact same client', () => {
  const opts = { windowMs: 1000, max: 1 };
  assert.equal(checkRateLimit('login-funnel', '203.0.113.1', opts).allowed, true);
  assert.equal(checkRateLimit('login-funnel', '203.0.113.1', opts).allowed, false);
  // The same client, same moment, different route -- still has its own quota.
  assert.equal(checkRateLimit('refresh', '203.0.113.1', opts).allowed, true);
});

test('the window resets after it elapses, allowing a fresh quota', async () => {
  const opts = { windowMs: 20, max: 1 };
  assert.equal(checkRateLimit('logout', '203.0.113.1', opts).allowed, true);
  assert.equal(checkRateLimit('logout', '203.0.113.1', opts).allowed, false);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(checkRateLimit('logout', '203.0.113.1', opts).allowed, true, 'a new window should grant a fresh quota');
});

test('a rejected call reports a sensible retryAfterMs (bounded by the window, never negative or absurdly large)', () => {
  const opts = { windowMs: 1000, max: 1 };
  checkRateLimit('login-funnel', '203.0.113.1', opts);
  const { allowed, retryAfterMs } = checkRateLimit('login-funnel', '203.0.113.1', opts);
  assert.equal(allowed, false);
  assert.ok(retryAfterMs > 0 && retryAfterMs <= 1000);
});
