// AUTH-01 — confirms each of the five same-origin proxy route files is
// wired to the correct, hardcoded Backend path. These are plain async
// functions (Next.js Route Handlers), not React components, so they are
// directly importable and callable in Node without any rendering harness
// -- consistent with every other test in this project, just applied to a
// kind of file that happens to be plain JS already.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { POST as loginPOST } from './login/route.js';
import { POST as loginMfaPOST } from './login/mfa/route.js';
import { POST as mfaEnrollVerifyPOST } from './mfa/enroll/verify/route.js';
import { POST as refreshPOST } from './refresh/route.js';
import { POST as logoutPOST } from './logout/route.js';
import { clearRateLimitStateForTests } from '../../../../lib/proxyRateLimiter.js';

beforeEach(() => clearRateLimitStateForTests());

const FRONTEND_ORIGIN = 'https://vyoma-frontend-test.example';

function makeRequest(path) {
  const url = `${FRONTEND_ORIGIN}${path}`;
  const request = new Request(url, { method: 'POST', headers: { origin: FRONTEND_ORIGIN } });
  request.nextUrl = new URL(url);
  return request;
}

const ORIGINAL_FETCH = global.fetch;
function withCapturedFetch(run) {
  let capturedUrl;
  global.fetch = async (url) => {
    capturedUrl = url;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return run().then((res) => {
    global.fetch = ORIGINAL_FETCH;
    return { res, capturedUrl };
  }).catch((err) => {
    global.fetch = ORIGINAL_FETCH;
    throw err;
  });
}

test('POST /api/v1/auth/login route forwards to Backend /auth/login', async () => {
  const { res, capturedUrl } = await withCapturedFetch(() => loginPOST(makeRequest('/api/v1/auth/login')));
  assert.equal(res.status, 200);
  assert.ok(capturedUrl.endsWith('/auth/login'));
});

test('POST /api/v1/auth/login/mfa route forwards to Backend /auth/login/mfa', async () => {
  const { capturedUrl } = await withCapturedFetch(() => loginMfaPOST(makeRequest('/api/v1/auth/login/mfa')));
  assert.ok(capturedUrl.endsWith('/auth/login/mfa'));
});

test('POST /api/v1/auth/mfa/enroll/verify route forwards to Backend /auth/mfa/enroll/verify', async () => {
  const { capturedUrl } = await withCapturedFetch(() => mfaEnrollVerifyPOST(makeRequest('/api/v1/auth/mfa/enroll/verify')));
  assert.ok(capturedUrl.endsWith('/auth/mfa/enroll/verify'));
});

test('POST /api/v1/auth/refresh route forwards to Backend /auth/refresh', async () => {
  const { capturedUrl } = await withCapturedFetch(() => refreshPOST(makeRequest('/api/v1/auth/refresh')));
  assert.ok(capturedUrl.endsWith('/auth/refresh'));
});

test('POST /api/v1/auth/logout route forwards to Backend /auth/logout', async () => {
  const { capturedUrl } = await withCapturedFetch(() => logoutPOST(makeRequest('/api/v1/auth/logout')));
  assert.ok(capturedUrl.endsWith('/auth/logout'));
});

// AUTH-01 (security correction) — login, login/mfa and mfa/enroll/verify
// must share one rate-limit bucket per client, matching the Backend's own
// loginLimiter being reused across all three.
test('login, login/mfa and mfa/enroll/verify share one rate-limit bucket per client (matching the Backend\'s own shared loginLimiter)', async () => {
  function makeRequestWithIp(path, ip) {
    const url = `${FRONTEND_ORIGIN}${path}`;
    const request = new Request(url, { method: 'POST', headers: { origin: FRONTEND_ORIGIN, 'x-forwarded-for': ip } });
    request.nextUrl = new URL(url);
    return request;
  }
  global.fetch = async () => new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    const results = [];
    for (let i = 0; i < 20; i++) results.push(await loginPOST(makeRequestWithIp('/api/v1/auth/login', '203.0.113.50')));
    // The 20th call used up the shared quota (max 20) -- the 21st, even
    // through a DIFFERENT one of the three shared-bucket routes, must now
    // be rejected.
    const mfaResult = await loginMfaPOST(makeRequestWithIp('/api/v1/auth/login/mfa', '203.0.113.50'));
    assert.ok(results.every((r) => r.status === 200));
    assert.equal(mfaResult.status, 429);
  } finally {
    global.fetch = ORIGINAL_FETCH;
  }
});
