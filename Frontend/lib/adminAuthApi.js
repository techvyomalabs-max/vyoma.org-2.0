// Raw fetch wrappers for the existing Phase 2 Week 1 auth endpoints — no
// token storage here, that's AdminAuthContext's job. `credentials: 'include'`
// on every call is required because the refresh token travels as an
// HTTP-only cookie set by the Backend (a different origin from this
// Frontend); the browser only attaches it when the request explicitly opts
// in like this, and the Backend's CORS config already allows it
// (Backend/src/app.js: `cors({ origin: env.corsOrigin, credentials: true })`).
//
// AUTH-01 — the five calls that issue or clear that cookie (login,
// login/mfa, mfa/enroll/verify, refresh, logout) go through this app's own
// same-origin proxy (app/api/v1/auth/*/route.js, see lib/authProxy.js) at a
// relative path instead of the Backend's absolute cross-origin URL. The
// Backend's cookie is SameSite=Lax (deliberately — see
// Backend/src/modules/auth/auth.controller.js's own refreshCookieAttributes()
// comment), which a real browser never attaches to a genuinely cross-site
// fetch — exactly what every one of these five calls was before this fix,
// since the Frontend (Vercel) and Backend (Render) are different
// registrable domains in the current TEST topology. Routed through this
// app's own origin instead, the browser's view of these specific requests
// becomes same-site, so SameSite=Lax works as designed. No cookie
// attribute is changed by this — HttpOnly/Secure/SameSite/Path are relayed
// byte-for-byte from the Backend's own Set-Cookie header. Every OTHER
// endpoint below (enrollMfaSetup, changePassword, forgotPassword,
// resetPassword, authedFetch, authedFetchWithMeta) is completely
// unaffected and still calls the Backend directly, unchanged.
//
// Task 7L: this file never had a mock-data branch (every admin action
// always made a real network call) -- but resolving a missing
// NEXT_PUBLIC_API_BASE_URL to a hardcoded localhost:4000 URL would, in a
// misconfigured production deployment, send a real visitor's browser
// trying to reach ITS OWN localhost, failing in a confusing way rather than
// with a clear configuration error. resolveApiBase() (lib/apiConfig.js)
// throws a clear, non-sensitive error in that case instead; the
// localhost:4000 fallback is preserved for local development only.
import { resolveApiBase } from './apiConfig.js';

// Task 7V.2: was a module-level `const API_BASE = resolveApiBase(...)`.
// Next.js evaluates a module's top-level code during `next build`'s
// page-data-collection/prerendering pass for ANY page that imports it,
// including a `'use client'` page (which still gets one server-side render
// pass to produce its initial HTML) -- confirmed directly: with
// NEXT_PUBLIC_API_BASE_URL genuinely unset, `/admin/dashboard` and
// `/admin/audit-logs` (both import this file, via useAdminAuth/
// AdminAuthContext) crashed the entire build with resolveApiBase()'s
// intentional production-config-error throw, the identical bug this task
// fixed in app/api/draft/route.js. Calling it fresh inside each exported
// function instead means that same clear error is thrown only when a real
// request actually needs the backend, never at build/import time, and never
// silently falling back to localhost or mock data.
function getApiBase() {
  // Task 7D.11 fix: no longer passes `process.env` explicitly -- see
  // lib/apiConfig.js's own header comment for why that broke client-side
  // (the real root cause this task's browser testing found: every admin
  // login/session/API call was silently targeting this hardcoded fallback
  // in a real browser, regardless of NEXT_PUBLIC_API_BASE_URL). Omitting
  // the argument lets resolveApiBase()'s own default parameter -- now
  // correctly inlined for the client bundle -- take over.
  return resolveApiBase(undefined, 'http://localhost:4000/api/v1');
}

// AUTH-01/SET-01: a request with no timeout at all could leave a caller's
// own `loading` state stuck indefinitely if the network connection stalls
// (never resolving and never rejecting) -- most plausible against a cold
// Render backend instance. 15s comfortably covers a real cold-start delay
// without masking a genuinely stalled connection forever.
const REQUEST_TIMEOUT_MS = 15000;

// Wraps the raw `fetch` so a network-level failure (backend unreachable —
// connection refused, DNS failure, etc.) surfaces as a clear, consistent
// message instead of the browser's raw "Failed to fetch"/"fetch failed"
// string leaking straight into the UI. `err.networkError` lets a caller
// distinguish this from a normal API error response if it ever needs to.
// A request that never settles at all (not even a connection-refused
// style failure) is treated the same way, via an AbortController timeout
// -- same error shape, so every existing .catch()/.finally() call site
// keeps working unchanged; none of them can be left in a permanent
// "loading" state by a stalled connection.
async function safeFetch(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch {
    const err = new Error('Unable to reach the server. Please try again.');
    err.networkError = true;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function parseResponse(res) {
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    const err = new Error(payload?.message || 'Request failed.');
    err.status = res.status;
    err.code = payload?.code;
    err.fieldErrors = payload?.fieldErrors;
    throw err;
  }
  return payload.data;
}

export async function login(email, password) {
  const res = await safeFetch(`/api/v1/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return parseResponse(res);
}

export async function verifyMfa(mfaToken, code) {
  const res = await safeFetch(`/api/v1/auth/login/mfa`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mfaToken, code }),
  });
  return parseResponse(res);
}

// Mandatory-MFA enrollment (e.g. a Super Admin logging in before ever
// enabling MFA) — a separate pair of endpoints from mfa/setup|verify above,
// authorized by the short-lived enrollmentToken login() returns instead of a
// real session (see Backend/.../auth.service.js: signMfaEnrollmentToken).
export async function enrollMfaSetup(enrollmentToken) {
  const API_BASE = getApiBase();
  const res = await safeFetch(`${API_BASE}/auth/mfa/enroll/setup`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enrollmentToken }),
  });
  return parseResponse(res);
}

export async function enrollMfaVerify(enrollmentToken, code) {
  const res = await safeFetch(`/api/v1/auth/mfa/enroll/verify`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enrollmentToken, code }),
  });
  return parseResponse(res);
}

export async function refreshSession() {
  const res = await safeFetch(`/api/v1/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  });
  return parseResponse(res);
}

// Task 7D.6 — POST /api/v1/auth/password/change (requireAuth). Deliberately
// a standalone raw endpoint wrapper (same shape as login()/verifyMfa() etc.
// above), NOT routed through authedFetch()/apiFetch's shared 401-handling
// below: that machinery treats EVERY 401 response as "the access token is
// stale, silently refresh and retry" (see AdminAuthContext.apiFetch) -- but
// this endpoint's own legitimate business-logic response for a WRONG
// CURRENT PASSWORD is also a 401 (code: INVALID_CREDENTIALS), confirmed
// directly in auth.controller.js. Routing this call through authedFetch
// would discard that real error entirely (authedFetch collapses any 401 to
// a bare "Unauthenticated" with no `code`), trigger a pointless
// refresh-and-retry, and -- on the retry's second 401 -- end up clearing the
// admin's entire session over a single password typo. parseResponse()
// preserves the real `code`/`message`/`fieldErrors` straight from the
// Backend so the caller (AdminAuthContext.changePassword) can tell a wrong
// current password (INVALID_CREDENTIALS) apart from a genuinely expired
// access token (UNAUTHENTICATED, from requireAuth itself) and handle each
// correctly.
export async function changePassword(accessToken, currentPassword, newPassword) {
  const API_BASE = getApiBase();
  const res = await safeFetch(`${API_BASE}/auth/password/change`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return parseResponse(res);
}

// FP-01 — POST /api/v1/auth/password/forgot. Always resolves with the same
// generic { message } shape whether or not the email matches a real
// account (the Backend's own anti-enumeration design, see
// auth.controller.js) -- the caller must never try to infer account
// existence from this call's outcome.
export async function forgotPassword(email) {
  const API_BASE = getApiBase();
  const res = await safeFetch(`${API_BASE}/auth/password/forgot`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return parseResponse(res);
}

// FP-01 — POST /api/v1/auth/password/reset. A rejected call's `.code` is
// 'RESET_TOKEN_INVALID' for an invalid/expired/already-used token, or
// 'VALIDATION_ERROR' for a too-short password -- the reset page branches on
// this to show the right message.
export async function resetPassword(token, newPassword) {
  const API_BASE = getApiBase();
  const res = await safeFetch(`${API_BASE}/auth/password/reset`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword }),
  });
  return parseResponse(res);
}

export async function logoutSession() {
  try {
    const res = await safeFetch(`/api/v1/auth/logout`, { method: 'POST', credentials: 'include' });
    return await parseResponse(res);
  } catch {
    return null; // logout clears local state regardless of network outcome
  }
}

// Generic authenticated call for anything under /api/v1 that needs the
// bearer access token (currently just /auth/me; the same helper will back
// the admin/* resource pages in Week 4).
//
// A FormData body (media upload) is passed through as-is — the browser sets
// its own multipart Content-Type with boundary, which JSON.stringify-ing it
// (or forcing application/json) would break.
export async function authedFetch(path, accessToken, options = {}) {
  const API_BASE = getApiBase();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const res = await safeFetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers,
    },
    body: options.body && !isFormData ? JSON.stringify(options.body) : options.body,
  });
  if (res.status === 401) {
    const err = new Error('Unauthenticated');
    err.status = 401;
    throw err;
  }
  return parseResponse(res);
}

// Same contract as authedFetch, but also returns `meta` ({page, limit,
// total}) — added for the Blog admin list's pagination (Phase E), the first
// admin page that needs it. authedFetch itself is left untouched so every
// existing caller is unaffected.
export async function authedFetchWithMeta(path, accessToken, options = {}) {
  const API_BASE = getApiBase();
  const res = await safeFetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 401) {
    const err = new Error('Unauthenticated');
    err.status = 401;
    throw err;
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    const err = new Error(payload?.message || 'Request failed.');
    err.status = res.status;
    err.code = payload?.code;
    err.fieldErrors = payload?.fieldErrors;
    throw err;
  }
  return { data: payload.data, meta: payload.meta };
}

// Authenticated download (CSV exports, PDF documents). Returns the response
// body as a Blob plus the server-provided filename; API error responses
// (JSON) are raised exactly like authedFetch errors, so callers can show
// the server's own message and code (e.g. EXPORT_TOO_LARGE). The access
// token is sent only in the Authorization header -- never in a URL -- so
// downloads never place it in browser history or server logs.
export async function authedFetchBlob(path, accessToken) {
  const API_BASE = getApiBase();
  const res = await safeFetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (res.status === 401) {
    const err = new Error('Unauthenticated');
    err.status = 401;
    throw err;
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok || type.includes('application/json')) return parseResponse(res);
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  return { blob: await res.blob(), filename: match ? match[1] : 'download', contentType: type };
}
