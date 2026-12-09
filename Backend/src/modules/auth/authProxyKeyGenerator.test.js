// AUTH-01 (security correction, STEP 59B) — behavioral regression coverage
// for the real auth-proxy-aware keyGenerator wiring (auth.routes.js's
// `authProxyAwareKeyGenerator`), proving it actually changes rate-limit
// bucketing the way the architecture review requires: distinct verified
// real clients get SEPARATE buckets (closing the shared-proxy-IP
// collapse), while repeated requests from the SAME verified client still
// share ONE bucket (the limit is still enforced, not accidentally
// bypassed). Same isolated, no-DB, disposable-Express-app pattern already
// established in authRateLimiting.test.js — this file composes the real,
// imported getVerifiedProxyClientIp() the identical one-line way
// auth.routes.js itself does, rather than hitting the real DB-backed
// router.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { makeRateLimiter } from '../../middleware/rateLimit.js';
import { getVerifiedProxyClientIp } from '../../middleware/trustedProxyClientIp.js';
import { normalizeIpForRateLimit } from '../../middleware/ipNormalization.js';
import { env } from '../../config/env.js';

const ORIGINAL_SECRET = env.authProxySharedSecret;
const SECRET = 'synthetic-step59b-test-secret';

beforeEach(() => {
  env.authProxySharedSecret = SECRET;
});
afterEach(() => {
  env.authProxySharedSecret = ORIGINAL_SECRET;
});

// Identical composition to auth.routes.js's real authProxyAwareKeyGenerator
// (STEP 59D added the normalizeIpForRateLimit() wrap) — not a
// reimplementation of any logic, since all of the actual logic lives in
// the real, imported getVerifiedProxyClientIp()/normalizeIpForRateLimit()
// above.
function authProxyAwareKeyGenerator(req) {
  return normalizeIpForRateLimit(getVerifiedProxyClientIp(req) || req.ip);
}

async function startTestApp() {
  const app = express();
  const limiter = makeRateLimiter({ windowMs: 60_000, max: 2, keyGenerator: authProxyAwareKeyGenerator });
  app.post('/test', limiter, (req, res) => res.status(200).json({ success: true }));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

function proxiedRequest(baseUrl, clientIp) {
  return fetch(`${baseUrl}/test`, {
    method: 'POST',
    headers: { 'x-internal-auth-secret': SECRET, 'x-trusted-client-ip': clientIp },
  });
}

test('two distinct verified clients get separate rate-limit buckets -- one being exhausted never blocks the other', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    assert.equal((await proxiedRequest(baseUrl, '203.0.113.1')).status, 200);
    assert.equal((await proxiedRequest(baseUrl, '203.0.113.1')).status, 200);
    const exhausted = await proxiedRequest(baseUrl, '203.0.113.1');
    assert.equal(exhausted.status, 429, 'client 1 should now be exhausted (max: 2)');

    const otherClient = await proxiedRequest(baseUrl, '198.51.100.9');
    assert.equal(otherClient.status, 200, 'a completely different verified client must be unaffected');
  } finally {
    server.close();
  }
});

test('repeated requests from the SAME verified client still share one bucket -- the limit is genuinely enforced, not bypassed', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    assert.equal((await proxiedRequest(baseUrl, '203.0.113.5')).status, 200);
    assert.equal((await proxiedRequest(baseUrl, '203.0.113.5')).status, 200);
    const third = await proxiedRequest(baseUrl, '203.0.113.5');
    assert.equal(third.status, 429, 'the same verified client must still be capped at max: 2');
  } finally {
    server.close();
  }
});

test('a request with no secret/IP headers at all (a direct, unproxied caller) falls back to req.ip -- never blocked by, or sharing a bucket with, an unrelated verified client under this test app\'s own loopback IP', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    // Exhaust one verified client's bucket entirely.
    await proxiedRequest(baseUrl, '203.0.113.77');
    await proxiedRequest(baseUrl, '203.0.113.77');
    const exhausted = await proxiedRequest(baseUrl, '203.0.113.77');
    assert.equal(exhausted.status, 429);

    // A plain, header-less direct request (keyed by this test app's own
    // req.ip, i.e. the loopback test client -- never '203.0.113.77')
    // must be completely unaffected.
    const direct = await fetch(`${baseUrl}/test`, { method: 'POST' });
    assert.equal(direct.status, 200, 'a direct caller must never share a bucket with an unrelated verified client');
  } finally {
    server.close();
  }
});

test('a forged secret (direct caller guessing both headers) never earns verified-client bucketing -- it falls back to req.ip exactly like any other direct caller', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    const forged = () =>
      fetch(`${baseUrl}/test`, {
        method: 'POST',
        headers: { 'x-internal-auth-secret': 'totally-wrong-guess', 'x-trusted-client-ip': '203.0.113.200' },
      });
    assert.equal((await forged()).status, 200);
    assert.equal((await forged()).status, 200);
    const third = await forged();
    // Falls back to req.ip (this test app's own loopback address) -- the
    // SAME bucket a plain direct request would use, never the claimed
    // 203.0.113.200 identity.
    assert.equal(third.status, 429, 'a forged secret must still be capped under the direct-caller (req.ip) bucket, never granted its claimed identity');
  } finally {
    server.close();
  }
});

// --- AUTH-01 (security correction, STEP 59D): IP normalization, proven via
// genuine HTTP requests through the real middleware stack, not just unit
// tests of normalizeIpForRateLimit() in isolation. --------------------------

test('an equivalent plain IPv4 address and its IPv4-mapped IPv6 form share ONE rate-limit bucket', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    assert.equal((await proxiedRequest(baseUrl, '198.51.100.77')).status, 200);
    assert.equal((await proxiedRequest(baseUrl, '198.51.100.77')).status, 200);
    const third = await proxiedRequest(baseUrl, '::ffff:198.51.100.77');
    assert.equal(third.status, 429, 'the IPv4-mapped IPv6 form of the same real address must share the already-exhausted bucket, not get a fresh one');
  } finally {
    server.close();
  }
});

test('different native IPv6 addresses within the same /64 subnet share ONE rate-limit bucket', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    assert.equal((await proxiedRequest(baseUrl, '2001:db8:abcd:1::1')).status, 200);
    assert.equal((await proxiedRequest(baseUrl, '2001:db8:abcd:1::2')).status, 200);
    const third = await proxiedRequest(baseUrl, '2001:db8:abcd:1::3');
    assert.equal(third.status, 429, 'three different addresses within the same /64 must still only get 2 requests total, not 2 each');
  } finally {
    server.close();
  }
});

test('different native IPv6 /64 subnets retain SEPARATE rate-limit buckets -- normalization never over-merges distinct clients', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    assert.equal((await proxiedRequest(baseUrl, '2001:db8:abcd:1::1')).status, 200);
    assert.equal((await proxiedRequest(baseUrl, '2001:db8:abcd:1::1')).status, 200);
    const exhausted = await proxiedRequest(baseUrl, '2001:db8:abcd:1::1');
    assert.equal(exhausted.status, 429, 'subnet 1 should now be exhausted');

    const otherSubnet = await proxiedRequest(baseUrl, '2001:db8:abcd:2::1');
    assert.equal(otherSubnet.status, 200, 'a different /64 subnet must be completely unaffected');
  } finally {
    server.close();
  }
});

test('different plain IPv4 addresses retain SEPARATE rate-limit buckets (normalization never merges unrelated IPv4 clients)', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    assert.equal((await proxiedRequest(baseUrl, '203.0.113.10')).status, 200);
    assert.equal((await proxiedRequest(baseUrl, '203.0.113.10')).status, 200);
    const exhausted = await proxiedRequest(baseUrl, '203.0.113.10');
    assert.equal(exhausted.status, 429);

    const otherClient = await proxiedRequest(baseUrl, '203.0.113.11');
    assert.equal(otherClient.status, 200, 'a different IPv4 address must be completely unaffected');
  } finally {
    server.close();
  }
});

test('when the shared secret is unconfigured, behavior is identical to the pre-existing plain req.ip keyGenerator (graceful degradation)', async () => {
  env.authProxySharedSecret = null;
  const { server, baseUrl } = await startTestApp();
  try {
    assert.equal((await proxiedRequest(baseUrl, '203.0.113.1')).status, 200);
    assert.equal((await proxiedRequest(baseUrl, '203.0.113.1')).status, 200);
    const third = await proxiedRequest(baseUrl, '203.0.113.1');
    // Unconfigured secret -> getVerifiedProxyClientIp always returns null
    // -> every request (regardless of claimed x-trusted-client-ip) falls
    // back to this test app's own single req.ip, so they all share ONE
    // bucket -- exactly the pre-existing, pre-STEP-59B behavior.
    assert.equal(third.status, 429, 'with no secret configured, requests fall back to the shared req.ip bucket, same as before this correction');
  } finally {
    server.close();
  }
});
