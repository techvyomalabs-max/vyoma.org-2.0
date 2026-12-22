// AUTH-01 — regression coverage for lib/authProxy.js, the same-origin
// proxy core for the five cookie-issuing/clearing auth endpoints. Every
// test here uses the real Request/Response/Headers Web APIs (built into
// Node) plus an injected mock `fetchImpl` -- no real network call, no real
// Backend, no database. This is exactly the "isolated mocks / disposable
// local fixtures only" testing this feature requires: refresh-token
// rotation and session writes are real Backend/database operations this
// suite never performs.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { proxyAuthRequest } from './authProxy.js';
import { clearRateLimitStateForTests } from './proxyRateLimiter.js';

const FRONTEND_ORIGIN = 'https://vyoma-frontend-test.example';

const ORIGINAL_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
  AUTH_PROXY_SHARED_SECRET: process.env.AUTH_PROXY_SHARED_SECRET,
};
function setEnv(overrides) {
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
beforeEach(() => {
  setEnv(ORIGINAL_ENV);
  clearRateLimitStateForTests();
});
afterEach(() => {
  setEnv(ORIGINAL_ENV);
  clearRateLimitStateForTests();
});

function makeRequest(path, { method = 'POST', headers = {}, body = null, origin } = {}) {
  const url = `${FRONTEND_ORIGIN}${path}`;
  const reqHeaders = new Headers(headers);
  if (origin !== undefined) reqHeaders.set('origin', origin);
  const request = new Request(url, { method, headers: reqHeaders, body });
  // Route Handlers receive a NextRequest with a `.nextUrl` property; a plain
  // Request doesn't have one, so it's attached here the same way Next.js's
  // own would be, scoped to exactly what authProxy.js reads from it.
  request.nextUrl = new URL(url);
  return request;
}

function fakeFetch({ status = 200, body = { success: true, data: {} }, setCookies = [], contentType = 'application/json', type } = {}) {
  return async () => {
    const headers = new Headers();
    if (contentType) headers.set('content-type', contentType);
    const response = new Response(JSON.stringify(body), { status, headers });
    for (const cookie of setCookies) headers.append('set-cookie', cookie);
    // Response built above already has `content-type`; re-wrap so the
    // multiple Set-Cookie values are preserved (Response's own headers
    // normally collapse repeated keys), by exposing getSetCookie() exactly
    // the way a real undici fetch Response would.
    const wrapped = new Response(response.body, { status, headers });
    wrapped.headers.getSetCookie = () => setCookies;
    if (type) Object.defineProperty(wrapped, 'type', { value: type });
    return wrapped;
  };
}

// --- Successful login and cookie forwarding -------------------------------

test('successful login: status, body, and a single Set-Cookie are all relayed from the Backend response', async () => {
  const cookie = 'vyoma_refresh=abc123; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax';
  const fetchImpl = fakeFetch({ status: 200, body: { success: true, data: { accessToken: 'tok', user: { id: '1' } } }, setCookies: [cookie] });

  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });

  assert.equal(res.status, 200);
  const payload = await res.json();
  assert.equal(payload.success, true);
  assert.equal(payload.data.accessToken, 'tok');
  assert.deepEqual(res.headers.getSetCookie(), [cookie]);
});

test('multiple Set-Cookie headers (e.g. a future second cookie) are every one relayed individually, never collapsed into one value', async () => {
  const cookieA = 'vyoma_refresh=abc123; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax';
  const cookieB = 'some_other_cookie=xyz; Path=/; HttpOnly';
  const fetchImpl = fakeFetch({ setCookies: [cookieA, cookieB] });

  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });

  assert.deepEqual(res.headers.getSetCookie(), [cookieA, cookieB]);
});

// --- Session restoration (cookie forwarded to the Backend) ----------------

test('refresh: the incoming request Cookie header is forwarded to the Backend unchanged', async () => {
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: { accessToken: 'new-tok' } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  await proxyAuthRequest(
    makeRequest('/api/v1/auth/refresh', { origin: FRONTEND_ORIGIN, headers: { cookie: 'vyoma_refresh=existing-token' } }),
    '/auth/refresh',
    { fetchImpl }
  );

  assert.equal(capturedHeaders.get('cookie'), 'vyoma_refresh=existing-token');
});

test('refresh: a fresh Set-Cookie from the Backend (post-rotation) is relayed back, restoring the session', async () => {
  const rotatedCookie = 'vyoma_refresh=rotated-token; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax';
  const fetchImpl = fakeFetch({ setCookies: [rotatedCookie] });

  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/refresh', { origin: FRONTEND_ORIGIN }), '/auth/refresh', { fetchImpl });

  assert.deepEqual(res.headers.getSetCookie(), [rotatedCookie]);
});

// --- Expired access-token recovery (a 401 is relayed, not swallowed) ------

test('an expired/invalid session: a 401 from the Backend is relayed with its original status and body', async () => {
  const fetchImpl = fakeFetch({ status: 401, body: { success: false, code: 'UNAUTHENTICATED', message: 'No refresh token present.' } });

  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/refresh', { origin: FRONTEND_ORIGIN }), '/auth/refresh', { fetchImpl });

  assert.equal(res.status, 401);
  const payload = await res.json();
  assert.equal(payload.code, 'UNAUTHENTICATED');
});

// --- Logout and cookie clearing --------------------------------------------

test('logout: a Set-Cookie that clears the session (Max-Age=0) is relayed back unchanged', async () => {
  const clearingCookie = 'vyoma_refresh=; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
  const fetchImpl = fakeFetch({ body: { success: true, data: { loggedOut: true } }, setCookies: [clearingCookie] });

  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/logout', { origin: FRONTEND_ORIGIN }), '/auth/logout', { fetchImpl });

  assert.deepEqual(res.headers.getSetCookie(), [clearingCookie]);
  const payload = await res.json();
  assert.equal(payload.data.loggedOut, true);
});

// --- Invalid origin rejection (explicit CSRF defense-in-depth) ------------

test('a request with an Origin header that does not match this app\'s own origin is rejected with 403, before ever contacting the Backend', async () => {
  let backendWasCalled = false;
  const fetchImpl = async () => {
    backendWasCalled = true;
    return new Response('{}', { status: 200 });
  };

  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: 'https://evil.example' }), '/auth/login', { fetchImpl });

  assert.equal(res.status, 403);
  const payload = await res.json();
  assert.equal(payload.code, 'INVALID_ORIGIN');
  assert.equal(backendWasCalled, false);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('a request with no Origin header at all is allowed through (matches the Backend\'s own existing CORS precedent for same-origin/non-browser callers)', async () => {
  const fetchImpl = fakeFetch({});
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login'), '/auth/login', { fetchImpl });
  assert.equal(res.status, 200);
});

test('a request whose Origin exactly matches this app\'s own origin is allowed through', async () => {
  const fetchImpl = fakeFetch({});
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });
  assert.equal(res.status, 200);
});

// Lightsail topology: nginx terminates TLS and proxies to `next start -H 127.0.0.1 -p 3000`,
// so nextUrl.origin is the internal bind address, not the public site.
function makeBehindNginxRequest(path, { origin, host = 'new.vyoma.org', proto = 'https', forwardedHost } = {}) {
  const internalUrl = `http://127.0.0.1:3000${path}`;
  const headers = new Headers({ host, 'x-forwarded-proto': proto });
  if (forwardedHost) headers.set('x-forwarded-host', forwardedHost);
  if (origin !== undefined) headers.set('origin', origin);
  const request = new Request(internalUrl, { method: 'POST', headers });
  request.nextUrl = new URL(internalUrl);
  return request;
}

test('behind nginx: the public origin (Host + X-Forwarded-Proto) is accepted even though nextUrl is the internal 127.0.0.1 address', async () => {
  const res = await proxyAuthRequest(
    makeBehindNginxRequest('/api/v1/auth/login', { origin: 'https://new.vyoma.org' }),
    '/auth/login',
    { fetchImpl: fakeFetch({}) }
  );
  assert.equal(res.status, 200);
});

test('behind nginx: X-Forwarded-Host is used in preference to Host when present', async () => {
  const res = await proxyAuthRequest(
    makeBehindNginxRequest('/api/v1/auth/refresh', { origin: 'https://new.vyoma.org', host: '127.0.0.1:3000', forwardedHost: 'new.vyoma.org' }),
    '/auth/refresh',
    { fetchImpl: fakeFetch({}) }
  );
  assert.equal(res.status, 200);
});

test('behind nginx: a cross-site Origin is still rejected with 403', async () => {
  const res = await proxyAuthRequest(
    makeBehindNginxRequest('/api/v1/auth/login', { origin: 'https://evil.example' }),
    '/auth/login',
    { fetchImpl: fakeFetch({}) }
  );
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'INVALID_ORIGIN');
});

test('behind nginx: the right host over the wrong scheme (http Origin while the proxy reports https) is rejected', async () => {
  const res = await proxyAuthRequest(
    makeBehindNginxRequest('/api/v1/auth/login', { origin: 'http://new.vyoma.org' }),
    '/auth/login',
    { fetchImpl: fakeFetch({}) }
  );
  assert.equal(res.status, 403);
});

// --- Unapproved proxy destination rejection (redirect-following safety) ---

test('a redirect response from the Backend is never followed -- it is rejected as a 502, not relayed or silently followed', async () => {
  const fetchImpl = fakeFetch({ status: 302, type: 'opaqueredirect' });
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });

  assert.equal(res.status, 502);
  const payload = await res.json();
  assert.equal(payload.code, 'AUTH_BACKEND_REDIRECT_REJECTED');
});

test('a 3xx status without the opaqueredirect type is also rejected the same way', async () => {
  const fetchImpl = fakeFetch({ status: 301 });
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });
  assert.equal(res.status, 502);
});

test('the backend path is always the hardcoded value the caller supplied -- the incoming request URL/method never influences the destination path', async () => {
  let capturedUrl;
  const fetchImpl = async (url) => {
    capturedUrl = url;
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  // Even a request whose own URL looks like it's trying to reach somewhere
  // else entirely must still only ever hit the hardcoded backendPath.
  await proxyAuthRequest(makeRequest('/api/v1/auth/login?redirect=https://evil.example', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });
  assert.ok(capturedUrl.endsWith('/auth/login'));
  assert.ok(!capturedUrl.includes('evil.example'));
});

// --- Proxy not configured (reuses the existing, shared resolveApiBase()
// production-config-error guarantee -- see lib/apiConfig.js) --------------

test('a missing NEXT_PUBLIC_API_BASE_URL in production is reported as a clear 500 config error, before any backend fetch is attempted', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: undefined });
  let backendWasCalled = false;
  const fetchImpl = async () => {
    backendWasCalled = true;
    return new Response('{}', { status: 200 });
  };

  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });

  assert.equal(res.status, 500);
  const payload = await res.json();
  assert.equal(payload.code, 'AUTH_PROXY_NOT_CONFIGURED');
  assert.match(payload.message, /NEXT_PUBLIC_API_BASE_URL/);
  assert.equal(backendWasCalled, false);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

// --- Backend failure and timeout handling ----------------------------------

test('a network-level failure reaching the Backend is reported as a clean 502, never an unhandled rejection', async () => {
  const fetchImpl = async () => {
    throw new Error('fetch failed');
  };
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });

  assert.equal(res.status, 502);
  const payload = await res.json();
  assert.equal(payload.code, 'AUTH_BACKEND_UNREACHABLE');
});

test('a Backend call that never settles (simulating a stalled connection) is left to the caller\'s own fetchImpl timeout contract -- a fetchImpl that itself rejects on abort is still reported as the same clean 502', async () => {
  const fetchImpl = async () => {
    const controller = new AbortController();
    controller.abort();
    throw new Error('The operation was aborted.');
  };
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/refresh', { origin: FRONTEND_ORIGIN }), '/auth/refresh', { fetchImpl });
  assert.equal(res.status, 502);
});

// --- Authentication response cache prevention ------------------------------

test('every successful response carries Cache-Control: no-store', async () => {
  const fetchImpl = fakeFetch({});
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('every error response (origin rejection, backend failure, redirect rejection) also carries Cache-Control: no-store', async () => {
  const invalidOrigin = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: 'https://evil.example' }), '/auth/login', {
    fetchImpl: fakeFetch({}),
  });
  assert.equal(invalidOrigin.headers.get('cache-control'), 'no-store');

  const unreachable = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', {
    fetchImpl: async () => {
      throw new Error('down');
    },
  });
  assert.equal(unreachable.headers.get('cache-control'), 'no-store');
});

// --- No sensitive data is ever logged ---------------------------------------

test('no console method is ever called by the proxy, for any outcome (success, origin rejection, backend failure, redirect) -- nothing sensitive can leak into logs', async () => {
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  let calls = 0;
  console.log = console.warn = console.error = () => {
    calls++;
  };
  try {
    await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { cookie: 'vyoma_refresh=secret' } }), '/auth/login', {
      fetchImpl: fakeFetch({ setCookies: ['vyoma_refresh=secret2'] }),
    });
    await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: 'https://evil.example' }), '/auth/login', { fetchImpl: fakeFetch({}) });
    await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', {
      fetchImpl: async () => {
        throw new Error('down');
      },
    });
  } finally {
    console.log = originalLog;
    console.warn = originalWarn;
    console.error = originalError;
  }
  assert.equal(calls, 0);
});

// --- AUTH-01 (security correction): per-client rate limiting -------------

test('distinct clients (different trusted X-Forwarded-For values) do not unintentionally share one rate-limit bucket', async () => {
  const fetchImpl = fakeFetch({});
  const rateLimit = { routeKey: 'login-funnel', windowMs: 60_000, max: 1 };

  const clientA1 = await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '203.0.113.1' } }),
    '/auth/login',
    { fetchImpl, rateLimit }
  );
  const clientA2 = await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '203.0.113.1' } }),
    '/auth/login',
    { fetchImpl, rateLimit }
  );
  const clientB1 = await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '203.0.113.2' } }),
    '/auth/login',
    { fetchImpl, rateLimit }
  );

  assert.equal(clientA1.status, 200);
  assert.equal(clientA2.status, 429, 'client A exceeded its own quota');
  assert.equal(clientB1.status, 200, 'client B is a distinct client and must not be affected by client A\'s usage');
});

test('a 429 response from the proxy\'s own rate limiter still carries Cache-Control: no-store and a Retry-After header', async () => {
  const fetchImpl = fakeFetch({});
  const rateLimit = { routeKey: 'login-funnel', windowMs: 60_000, max: 1 };
  const req = () =>
    proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '203.0.113.1' } }), '/auth/login', {
      fetchImpl,
      rateLimit,
    });
  await req();
  const res = await req();
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.ok(Number(res.headers.get('retry-after')) > 0);
});

test('spoofed forwarding headers cannot bypass the proxy\'s own rate limit: prepending fake extra hops still resolves to the same trusted (last) IP, so it still shares that IP\'s real bucket, not a fresh one', async () => {
  const fetchImpl = fakeFetch({});
  const rateLimit = { routeKey: 'login-funnel', windowMs: 60_000, max: 1 };
  const req = (xff) =>
    proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': xff } }), '/auth/login', {
      fetchImpl,
      rateLimit,
    });

  const first = await req('203.0.113.1');
  assert.equal(first.status, 200);
  // Attacker prepends many fake "earlier hop" entries, hoping to look like
  // a fresh, different client -- the real (last) entry is unchanged, so
  // this is still attributed to the exact same bucket and still rejected.
  const second = await req('9.9.9.9, 8.8.8.8, 203.0.113.1');
  assert.equal(second.status, 429);
});

test('without a trusted client IP at all, repeated callers share one strict "unknown client" bucket (rate limiting degrades safely rather than being bypassed)', async () => {
  const fetchImpl = fakeFetch({});
  const rateLimit = { routeKey: 'refresh', windowMs: 60_000, max: 1 };
  const req = () => proxyAuthRequest(makeRequest('/api/v1/auth/refresh', { origin: FRONTEND_ORIGIN }), '/auth/refresh', { fetchImpl, rateLimit });

  assert.equal((await req()).status, 200);
  assert.equal((await req()).status, 429);
});

test('an outbound request to the Backend carries a single, clean X-Forwarded-For containing only the one trusted (last) entry -- never the incoming request\'s full, potentially attacker-extended chain', async () => {
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '9.9.9.9, 203.0.113.1' } }),
    '/auth/login',
    { fetchImpl }
  );

  assert.equal(capturedHeaders.get('x-forwarded-for'), '203.0.113.1');
});

test('an outbound request omits X-Forwarded-For entirely when no trusted client IP could be established, rather than forwarding a guess', async () => {
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });

  assert.equal(capturedHeaders.get('x-forwarded-for'), null);
});

// --- AUTH-01 (security correction, STEP 59D): rate-limit IP normalization,
// proven via genuine proxyAuthRequest() calls, not just unit tests of
// normalizeIpForRateLimit() in isolation. The outbound X-Forwarded-For
// header must keep carrying the REAL, un-normalized address even while
// the rate-limit bucket itself is normalized -- both are asserted
// together in each test below. --------------------------------------------

test('an IPv4-mapped IPv6 value in X-Forwarded-For is rejected by this proxy\'s own upstream shape validation (clientIp.js), before normalization ever runs -- it is treated as "no trusted IP" (the strict shared unknown-client bucket), never as a distinct or colliding client', async () => {
  // Unlike the Backend's own x-trusted-client-ip header (validated with
  // node:net's robust isIP(), which does accept this shape --
  // ipNormalization.test.mjs's unit tests cover that path directly), this
  // proxy's pre-existing clientIp.js only recognizes a bare IPv4 dotted
  // form or a pure hex-and-colons IPv6 form (IPV6_RE has no "." in its
  // character class) -- an IPv4-mapped value like "::ffff:198.51.100.77"
  // matches neither and is therefore never treated as a trusted client IP
  // at all here, regardless of STEP 59D's normalization fix. This is a
  // safe outcome (it can never collide with, or be mistaken for, a
  // different real client), just not one STEP 59D's normalization code
  // itself is ever reached for on this specific path -- documented here
  // rather than silently assumed.
  const rateLimit = { routeKey: 'ipv4-mapped-frontend-check', windowMs: 60_000, max: 1 };
  const fetchImpl = fakeFetch({});
  const req = () =>
    proxyAuthRequest(
      makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '::ffff:198.51.100.77' } }),
      '/auth/login',
      { fetchImpl, rateLimit }
    );

  assert.equal((await req()).status, 200);
  // Both calls fall to the single shared "unknown client" bucket (same as
  // the pre-existing "without a trusted client IP at all..." test above),
  // not a per-IPv4-mapped-value bucket -- confirming no bypass exists
  // here, even though the mechanism is upstream rejection rather than
  // normalization.
  assert.equal((await req()).status, 429, 'repeated calls with an unrecognized IP shape share the strict shared unknown-client bucket');
});

test('different native IPv6 addresses within the same /64 subnet share ONE courtesy rate-limit bucket', async () => {
  const rateLimit = { routeKey: 'ipv6-subnet-check', windowMs: 60_000, max: 1 };
  const fetchImpl = fakeFetch({});
  const req = (addr) =>
    proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': addr } }), '/auth/login', {
      fetchImpl,
      rateLimit,
    });

  assert.equal((await req('2001:db8:abcd:1::1')).status, 200);
  assert.equal((await req('2001:db8:abcd:1::2')).status, 429, 'a different address within the same /64 must share the already-exhausted bucket');
});

test('different native IPv6 /64 subnets retain SEPARATE courtesy rate-limit buckets', async () => {
  const rateLimit = { routeKey: 'ipv6-separate-subnets-check', windowMs: 60_000, max: 1 };
  const fetchImpl = fakeFetch({});
  const req = (addr) =>
    proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': addr } }), '/auth/login', {
      fetchImpl,
      rateLimit,
    });

  assert.equal((await req('2001:db8:abcd:1::1')).status, 200);
  const exhausted = await req('2001:db8:abcd:1::1');
  assert.equal(exhausted.status, 429, 'subnet 1 should now be exhausted');

  const otherSubnet = await req('2001:db8:abcd:2::1');
  assert.equal(otherSubnet.status, 200, 'a different /64 subnet must be completely unaffected');
});

test('IPv6 client IPs are correctly extracted and forwarded as the rate-limit key and the outbound header', async () => {
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const res = await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '2001:db8::1' } }),
    '/auth/login',
    { fetchImpl, rateLimit: { routeKey: 'login-funnel', windowMs: 60_000, max: 1 } }
  );

  assert.equal(res.status, 200);
  assert.equal(capturedHeaders.get('x-forwarded-for'), '2001:db8::1');
});

// --- AUTH-01 (security correction): insecure backend URL rejection -------

test('a deployed (non-development) environment configured with a plain-HTTP Backend URL is rejected, before any backend fetch is attempted', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'http://api.example.com/api/v1' });
  let backendWasCalled = false;
  const fetchImpl = async () => {
    backendWasCalled = true;
    return new Response('{}', { status: 200 });
  };

  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });

  assert.equal(res.status, 500);
  const payload = await res.json();
  assert.equal(payload.code, 'AUTH_BACKEND_INSECURE');
  assert.equal(backendWasCalled, false);
});

test('a deployed environment configured with HTTPS is allowed', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.example.com/api/v1' });
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl: fakeFetch({}) });
  assert.equal(res.status, 200);
});

test('development with the local HTTP fallback is still allowed (matches resolveApiBase()\'s own existing dev-fallback default)', async () => {
  setEnv({ NODE_ENV: 'development', NEXT_PUBLIC_API_BASE_URL: undefined });
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl: fakeFetch({}) });
  assert.equal(res.status, 200);
});

test('a plain-HTTP URL pointed at a non-localhost host is rejected even in development -- the allowance is for the local dev fallback specifically, not HTTP in general', async () => {
  setEnv({ NODE_ENV: 'development', NEXT_PUBLIC_API_BASE_URL: 'http://staging-backend.example.com/api/v1' });
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl: fakeFetch({}) });
  assert.equal(res.status, 500);
  const payload = await res.json();
  assert.equal(payload.code, 'AUTH_BACKEND_INSECURE');
});

// --- AUTH-01 (security correction): Origin edge cases ----------------------

test('a literal "null" Origin header (e.g. a sandboxed iframe) is rejected, never treated as "no Origin"', async () => {
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: 'null' }), '/auth/login', { fetchImpl: fakeFetch({}) });
  assert.equal(res.status, 403);
});

test('an Origin that differs only by scheme (http vs https) is rejected', async () => {
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN.replace('https://', 'http://') }), '/auth/login', {
    fetchImpl: fakeFetch({}),
  });
  assert.equal(res.status, 403);
});

test('an Origin that differs only by port is rejected', async () => {
  const res = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: `${FRONTEND_ORIGIN}:8443` }), '/auth/login', {
    fetchImpl: fakeFetch({}),
  });
  assert.equal(res.status, 403);
});

// --- AUTH-01 (security correction, STEP 59B): authenticated proxy identity
// headers -- a shared secret + an explicit trusted-client-IP value, so the
// Backend can verify a request genuinely came through this real proxy
// (identity-based), closing the gap the earlier documentation test below
// used to record as unresolved. See
// Backend/src/middleware/trustedProxyClientIp.js for the Backend-side
// verification this is paired with. -------------------------------------

test('when the shared secret is configured and a trusted client IP was established, both internal proxy-identity headers are attached to the outbound Backend request', async () => {
  setEnv({ AUTH_PROXY_SHARED_SECRET: 'synthetic-test-secret-value' });
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '203.0.113.1' } }),
    '/auth/login',
    { fetchImpl }
  );

  assert.equal(capturedHeaders.get('x-internal-auth-secret'), 'synthetic-test-secret-value');
  assert.equal(capturedHeaders.get('x-trusted-client-ip'), '203.0.113.1');
});

test('when the shared secret is unconfigured, neither internal proxy-identity header is attached -- graceful degradation to the pre-existing behavior', async () => {
  setEnv({ AUTH_PROXY_SHARED_SECRET: undefined });
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const res = await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '203.0.113.1' } }),
    '/auth/login',
    { fetchImpl }
  );

  assert.equal(res.status, 200, 'login must still work exactly as before when the secret is not configured');
  assert.equal(capturedHeaders.get('x-internal-auth-secret'), null);
  assert.equal(capturedHeaders.get('x-trusted-client-ip'), null);
});

test('when the secret IS configured but no trusted client IP could be established, neither internal header is sent (a half-complete pair is never attached)', async () => {
  setEnv({ AUTH_PROXY_SHARED_SECRET: 'synthetic-test-secret-value' });
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  // No X-Forwarded-For / X-Real-IP at all on the incoming request -- clientIp is null.
  await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl });

  assert.equal(capturedHeaders.get('x-internal-auth-secret'), null);
  assert.equal(capturedHeaders.get('x-trusted-client-ip'), null);
});

test('browser-supplied internal header injection: an incoming request that itself carries x-internal-auth-secret/x-trusted-client-ip is never forwarded verbatim -- only the server-computed values (or nothing, if unconfigured) are ever sent', async () => {
  setEnv({ AUTH_PROXY_SHARED_SECRET: undefined }); // unconfigured in this scenario
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', {
      origin: FRONTEND_ORIGIN,
      headers: {
        'x-internal-auth-secret': 'attacker-supplied-fake-secret',
        'x-trusted-client-ip': '198.51.100.250',
      },
    }),
    '/auth/login',
    { fetchImpl }
  );

  assert.equal(capturedHeaders.get('x-internal-auth-secret'), null, 'a browser-supplied secret header must never reach the Backend');
  assert.equal(capturedHeaders.get('x-trusted-client-ip'), null, 'a browser-supplied trusted-IP header must never reach the Backend unverified');
});

test('browser-supplied internal header injection, with the secret genuinely configured: the attacker-supplied values are still discarded -- only this proxy\'s own freshly-computed secret/IP are ever sent', async () => {
  setEnv({ AUTH_PROXY_SHARED_SECRET: 'synthetic-test-secret-value' });
  let capturedHeaders;
  const fetchImpl = async (url, options) => {
    capturedHeaders = options.headers;
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  await proxyAuthRequest(
    makeRequest('/api/v1/auth/login', {
      origin: FRONTEND_ORIGIN,
      headers: {
        'x-forwarded-for': '203.0.113.9',
        'x-internal-auth-secret': 'attacker-supplied-fake-secret',
        'x-trusted-client-ip': '198.51.100.250',
      },
    }),
    '/auth/login',
    { fetchImpl }
  );

  assert.equal(capturedHeaders.get('x-internal-auth-secret'), 'synthetic-test-secret-value', 'only the real, configured secret is ever sent, never the browser-supplied one');
  assert.equal(capturedHeaders.get('x-trusted-client-ip'), '203.0.113.9', 'only the proxy\'s own independently-verified client IP is ever sent, never the browser-supplied claim');
});

test('secret leakage prevention: the configured secret value never appears in any response body, for any outcome (success, rate-limited, invalid origin, backend failure)', async () => {
  setEnv({ AUTH_PROXY_SHARED_SECRET: 'synthetic-test-secret-value' });
  clearRateLimitStateForTests();
  const secretAppearsIn = async (res) => {
    const text = await res.clone().text();
    return text.includes('synthetic-test-secret-value');
  };

  const success = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl: fakeFetch({}) });
  assert.equal(await secretAppearsIn(success), false);

  const invalidOrigin = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: 'https://evil.example' }), '/auth/login', {
    fetchImpl: fakeFetch({}),
  });
  assert.equal(await secretAppearsIn(invalidOrigin), false);

  const unreachable = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', {
    fetchImpl: async () => {
      throw new Error('down');
    },
  });
  assert.equal(await secretAppearsIn(unreachable), false);

  const rateLimit = { routeKey: 'secret-leak-check', windowMs: 60_000, max: 1 };
  await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', { fetchImpl: fakeFetch({}), rateLimit });
  const limited = await proxyAuthRequest(makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN }), '/auth/login', {
    fetchImpl: fakeFetch({}),
    rateLimit,
  });
  assert.equal(limited.status, 429);
  assert.equal(await secretAppearsIn(limited), false);
  clearRateLimitStateForTests();
});

test('secret leakage prevention: no console method is ever called, with the secret configured, across every outcome (reconfirms the pre-existing no-logging guarantee still holds with the new header logic present)', async () => {
  setEnv({ AUTH_PROXY_SHARED_SECRET: 'synthetic-test-secret-value' });
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  let calls = 0;
  console.log = console.warn = console.error = () => {
    calls++;
  };
  try {
    await proxyAuthRequest(
      makeRequest('/api/v1/auth/login', { origin: FRONTEND_ORIGIN, headers: { 'x-forwarded-for': '203.0.113.1' } }),
      '/auth/login',
      { fetchImpl: fakeFetch({}) }
    );
  } finally {
    console.log = originalLog;
    console.warn = originalWarn;
    console.error = originalError;
  }
  assert.equal(calls, 0);
});

// --- AUTH-01 (security correction): documented, honest limitation --------

test('documented limitation (STEP 59B update): an authenticated-identity mechanism now exists (the shared secret above), but it only takes effect once AUTH_PROXY_SHARED_SECRET is configured identically on both this app\'s and the Backend\'s live server environments -- until then, a direct caller to the Backend is still governed entirely by the Backend\'s own existing, unchanged rate limiter and audit logging. Distributed (multi-instance) rate limiting on either side remains a separate, unresolved limitation this step does not address.', () => {
  // This is a documentation test, not a behavioral one: it exists so a
  // future reader finds this limitation recorded as a deliberate, reviewed
  // decision (see the final report's own "remaining configuration and
  // topology blockers" section) rather than an oversight.
  assert.ok(true);
});
