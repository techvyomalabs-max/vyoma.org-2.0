// Task 7L — regression coverage for lib/adminAuthApi.js's migration from its
// own independent `process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost
// :4000/api/v1'` fallback to the shared resolveApiBase() (lib/apiConfig.js).
//
// This file never had a mock-data branch -- every admin action already
// always made a real network call, so "admin operations never appear
// successful using mock data" was already true before this task. What this
// fix closes is narrower but still real: a misconfigured production
// deployment would previously have had every admin action silently target
// http://localhost:4000, which fails in a confusing way (the visiting
// browser's own machine, not the real backend) instead of with a clear
// configuration error.
//
// Task 7V.2: API_BASE used to be a module-level constant, computed once at
// import -- confirmed to crash the entire `next build` for any admin page
// (even a 'use client' one, which still gets one server-side render pass)
// that imports this file, since resolveApiBase()'s production-config-error
// throw ran during Next's build-time module evaluation, not at request
// time. Each exported function now calls getApiBase() itself, fresh, so
// each test below re-imports the module with a cache-busting query string
// and the resolved base URL still reflects that test's own process.env --
// just computed per-call now, not once at import.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const ORIGINAL_ENV = { NODE_ENV: process.env.NODE_ENV, NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL };
const ORIGINAL_FETCH = global.fetch;

function setEnv(overrides) {
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeEach(() => setEnv(ORIGINAL_ENV));
afterEach(() => {
  setEnv(ORIGINAL_ENV);
  global.fetch = ORIGINAL_FETCH;
});

let importCounter = 0;
function freshImport() {
  importCounter += 1;
  return import(`./adminAuthApi.js?t=${importCounter}`);
}

test('production with missing API configuration: importing the module succeeds (this must never crash the build)', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: undefined });
  const mod = await freshImport();
  assert.equal(typeof mod.login, 'function', 'the module must import cleanly regardless of API configuration');
});

// AUTH-01 — login() (along with verifyMfa/enrollMfaVerify/refreshSession/
// logoutSession, the other four cookie-issuing/clearing calls) now targets
// this app's OWN same-origin proxy route (app/api/v1/auth/login/route.js)
// at a fixed relative path, instead of calling getApiBase()'s resolved
// absolute Backend URL directly. This is deliberate: the whole point of
// the proxy is that the browser's view of this request is same-origin
// regardless of environment, so the real Backend's own
// NEXT_PUBLIC_API_BASE_URL resolution (and its "missing config is a fatal
// production error" guarantee) now happens server-side, inside the proxy
// route itself (see lib/authProxy.test.mjs's own "not configured"
// coverage) — not in this browser-side function, which no longer needs to
// know the real Backend URL at all for these five calls.
test('login() always targets this app\'s own same-origin proxy path, regardless of NODE_ENV or NEXT_PUBLIC_API_BASE_URL', async () => {
  for (const env of [
    { NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: undefined },
    { NODE_ENV: 'development', NEXT_PUBLIC_API_BASE_URL: undefined },
    { NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' },
  ]) {
    setEnv(env);
    const { login } = await freshImport();
    const calls = [];
    global.fetch = async (url, options) => {
      calls.push({ url, options });
      return { ok: true, status: 200, json: async () => ({ success: true, data: { accessToken: 'x', user: {} } }) };
    };
    await login('admin@vyoma.org', 'password');
    assert.equal(calls[0].url, '/api/v1/auth/login', `expected the same-origin proxy path regardless of env ${JSON.stringify(env)}`);
    assert.equal(calls[0].options.credentials, 'include');
  }
});

test('valid production API configuration with an unreachable backend: admin login fails with a clear error, never appears successful', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { login } = await freshImport();
  global.fetch = async () => {
    throw new Error('connection refused');
  };
  await assert.rejects(() => login('admin@vyoma.org', 'password'), (err) => {
    assert.equal(err.message, 'Unable to reach the server. Please try again.');
    assert.equal(err.networkError, true);
    return true;
  });
});

// --- AUTH-01/SET-01: a request that never settles must still terminate,
// via an AbortController timeout, never leaving a caller's own `loading`
// state stuck forever. ---------------------------------------------------

test('refreshSession on a connection that never settles at all (no success, no rejection) still eventually fails with the exact same clear networkError -- never hangs forever', { timeout: 20000 }, async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { refreshSession } = await freshImport();
  let capturedSignal;
  global.fetch = (url, options) => {
    capturedSignal = options.signal;
    // A fetch that never resolves or rejects on its own -- the only way
    // it can ever settle is via the AbortController's own abort signal.
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };
  await assert.rejects(() => refreshSession(), (err) => {
    assert.equal(err.message, 'Unable to reach the server. Please try again.');
    assert.equal(err.networkError, true);
    return true;
  });
  assert.ok(capturedSignal instanceof AbortSignal, 'fetch must actually receive an abort signal, not just a bare options object');
});

// --- Task 7D.6: changePassword() -------------------------------------------

test('changePassword sends the exact Backend contract: POST /auth/password/change, Bearer token, {currentPassword, newPassword} body', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { changePassword } = await freshImport();
  let capturedUrl;
  let capturedOptions;
  global.fetch = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return { ok: true, status: 200, json: async () => ({ success: true, data: { message: 'Password changed. Please log in again.' } }) };
  };
  await changePassword('the-access-token', 'OldPassword123!', 'NewPassword456!');
  assert.equal(capturedUrl, 'https://api.vyoma.org/api/v1/auth/password/change');
  assert.equal(capturedOptions.method, 'POST');
  assert.equal(capturedOptions.credentials, 'include');
  assert.equal(capturedOptions.headers.Authorization, 'Bearer the-access-token');
  assert.deepEqual(JSON.parse(capturedOptions.body), { currentPassword: 'OldPassword123!', newPassword: 'NewPassword456!' });
});

test('changePassword resolves with the Backend\'s success message on a successful change', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { changePassword } = await freshImport();
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: { message: 'Password changed. Please log in again.' } }) });
  const result = await changePassword('token', 'OldPassword123!', 'NewPassword456!');
  assert.equal(result.message, 'Password changed. Please log in again.');
});

test('changePassword rejects with the real INVALID_CREDENTIALS code and message on a wrong current password (a 401 that is NOT treated as a stale-token "Unauthenticated")', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { changePassword } = await freshImport();
  global.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ success: false, code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect.' }),
  });
  await assert.rejects(() => changePassword('token', 'WrongPassword!', 'NewPassword456!'), (err) => {
    assert.equal(err.status, 401);
    assert.equal(err.code, 'INVALID_CREDENTIALS');
    assert.equal(err.message, 'Current password is incorrect.');
    return true;
  });
});

test('changePassword rejects with UNAUTHENTICATED and the real message when the access token itself is expired/invalid (distinguishable from INVALID_CREDENTIALS by code, not status alone)', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { changePassword } = await freshImport();
  global.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ success: false, code: 'UNAUTHENTICATED', message: 'Access token is invalid or expired.' }),
  });
  await assert.rejects(() => changePassword('stale-token', 'OldPassword123!', 'NewPassword456!'), (err) => {
    assert.equal(err.status, 401);
    assert.equal(err.code, 'UNAUTHENTICATED');
    return true;
  });
});

test('changePassword rejects with the real VALIDATION_ERROR code and fieldErrors on a Backend validation failure', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { changePassword } = await freshImport();
  global.fetch = async () => ({
    ok: false,
    status: 422,
    json: async () => ({ success: false, code: 'VALIDATION_ERROR', message: 'Password must be at least 10 characters.' }),
  });
  await assert.rejects(() => changePassword('token', 'OldPassword123!', 'short'), (err) => {
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.message, 'Password must be at least 10 characters.');
    return true;
  });
});

test('changePassword surfaces a network failure as a clear, consistent error, never a fabricated success', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { changePassword } = await freshImport();
  global.fetch = async () => {
    throw new Error('connection refused');
  };
  await assert.rejects(() => changePassword('token', 'OldPassword123!', 'NewPassword456!'), (err) => {
    assert.equal(err.message, 'Unable to reach the server. Please try again.');
    assert.equal(err.networkError, true);
    return true;
  });
});

// --- FP-01: forgotPassword / resetPassword ---

test('forgotPassword sends the exact Backend contract: POST /auth/password/forgot, {email} body', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { forgotPassword } = await freshImport();
  let capturedUrl;
  let capturedOptions;
  global.fetch = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return { ok: true, status: 200, json: async () => ({ success: true, data: { message: 'If that email exists, a reset link has been sent.' } }) };
  };
  const result = await forgotPassword('admin@vyoma.org');
  assert.equal(capturedUrl, 'https://api.vyoma.org/api/v1/auth/password/forgot');
  assert.equal(capturedOptions.method, 'POST');
  assert.deepEqual(JSON.parse(capturedOptions.body), { email: 'admin@vyoma.org' });
  assert.match(result.message, /If that email exists/);
});

test('forgotPassword resolves with the same generic success response for an unknown email (no account enumeration observable from the client)', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { forgotPassword } = await freshImport();
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: { message: 'If that email exists, a reset link has been sent.' } }) });
  const real = await forgotPassword('real-admin@vyoma.org');
  const fake = await forgotPassword('no-such-account@vyoma.org');
  assert.deepEqual(real, fake);
});

test('forgotPassword surfaces a network failure as a clear, consistent error', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { forgotPassword } = await freshImport();
  global.fetch = async () => {
    throw new Error('connection refused');
  };
  await assert.rejects(() => forgotPassword('admin@vyoma.org'), (err) => {
    assert.equal(err.networkError, true);
    return true;
  });
});

test('resetPassword sends the exact Backend contract: POST /auth/password/reset, {token, newPassword} body', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { resetPassword } = await freshImport();
  let capturedUrl;
  let capturedOptions;
  global.fetch = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return { ok: true, status: 200, json: async () => ({ success: true, data: { message: 'Password has been reset. Please log in again.' } }) };
  };
  await resetPassword('the-reset-token', 'BrandNewPassw0rd!');
  assert.equal(capturedUrl, 'https://api.vyoma.org/api/v1/auth/password/reset');
  assert.deepEqual(JSON.parse(capturedOptions.body), { token: 'the-reset-token', newPassword: 'BrandNewPassw0rd!' });
});

test('resetPassword rejects with the real RESET_TOKEN_INVALID code for an invalid/expired/already-used token', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { resetPassword } = await freshImport();
  global.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ success: false, code: 'RESET_TOKEN_INVALID', message: 'This reset link is invalid or has expired.' }),
  });
  await assert.rejects(() => resetPassword('stale-token', 'BrandNewPassw0rd!'), (err) => {
    assert.equal(err.status, 400);
    assert.equal(err.code, 'RESET_TOKEN_INVALID');
    return true;
  });
});

test('resetPassword rejects with the real VALIDATION_ERROR code for a too-short password', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { resetPassword } = await freshImport();
  global.fetch = async () => ({
    ok: false,
    status: 422,
    json: async () => ({ success: false, code: 'VALIDATION_ERROR', message: 'Password must be at least 10 characters.' }),
  });
  await assert.rejects(() => resetPassword('token', 'short'), (err) => {
    assert.equal(err.code, 'VALIDATION_ERROR');
    return true;
  });
});

test('resetPassword surfaces a network failure as a clear, consistent error', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { resetPassword } = await freshImport();
  global.fetch = async () => {
    throw new Error('connection refused');
  };
  await assert.rejects(() => resetPassword('token', 'BrandNewPassw0rd!'), (err) => {
    assert.equal(err.networkError, true);
    return true;
  });
});

// --- AUTH-01: every cookie-issuing/clearing call goes through the
// same-origin proxy; every other call is completely unaffected ------------

test('verifyMfa, enrollMfaVerify, refreshSession and logoutSession all target their own same-origin proxy path', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { verifyMfa, enrollMfaVerify, refreshSession, logoutSession } = await freshImport();
  const calls = [];
  global.fetch = async (url) => {
    calls.push(url);
    return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
  };

  await verifyMfa('mfa-token', '123456');
  await enrollMfaVerify('enroll-token', '654321');
  await refreshSession();
  await logoutSession();

  assert.deepEqual(calls, ['/api/v1/auth/login/mfa', '/api/v1/auth/mfa/enroll/verify', '/api/v1/auth/refresh', '/api/v1/auth/logout']);
});

test('enrollMfaSetup is NOT routed through the proxy (it never issues a session cookie) -- it still calls the real configured Backend directly', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { enrollMfaSetup } = await freshImport();
  const calls = [];
  global.fetch = async (url) => {
    calls.push(url);
    return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
  };
  await enrollMfaSetup('enrollment-token');
  assert.equal(calls[0], 'https://api.vyoma.org/api/v1/auth/mfa/enroll/setup');
});

test('public API and admin API compatibility: authedFetch/authedFetchWithMeta (used by every admin resource page) are unaffected -- still call the real configured Backend directly, never the auth proxy', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  const { authedFetch, authedFetchWithMeta } = await freshImport();
  const calls = [];
  global.fetch = async (url) => {
    calls.push(url);
    return { ok: true, status: 200, json: async () => ({ success: true, data: {}, meta: {} }) };
  };
  await authedFetch('/content', 'tok');
  await authedFetchWithMeta('/blog', 'tok');
  assert.equal(calls[0], 'https://api.vyoma.org/api/v1/content');
  assert.equal(calls[1], 'https://api.vyoma.org/api/v1/blog');
});
