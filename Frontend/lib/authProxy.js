// AUTH-01 fix — a narrowly-scoped, same-origin proxy for ONLY the five
// Backend endpoints that issue or clear the `vyoma_refresh` cookie (login,
// login/mfa, mfa/enroll/verify, refresh, logout). Every other endpoint
// (public content, CMS, media, donations, password reset/change, non-cookie
// MFA steps) is completely unaffected and continues to call the Backend
// directly cross-origin, exactly as before.
//
// Why this exists: the Backend's refresh cookie is `SameSite: 'lax'`
// (Backend/src/modules/auth/auth.controller.js's own refreshCookieAttributes()
// and its header comment). That is correct and secure when the Frontend and
// Backend share a registrable domain, but in the current TEST topology
// (a Vercel-assigned domain calling a Render-assigned domain) they do not —
// browsers never attach a Lax cookie to a genuinely cross-site fetch/XHR, so
// a page refresh loses the session with no visible error. Routing exactly
// these five calls through a same-origin Route Handler on THIS app's own
// origin makes the browser's view of every subsequent request to these
// paths same-origin, so SameSite=Lax works exactly as designed — nothing
// about the cookie's own HttpOnly/Secure/SameSite/Path attributes is
// changed; they are relayed byte-for-byte from the Backend's own
// Set-Cookie header, never re-authored here.
import { resolveApiBase } from './apiConfig.js';
import { extractTrustedClientIp } from './clientIp.js';
import { checkRateLimit } from './proxyRateLimiter.js';
import { normalizeIpForRateLimit } from './ipNormalization.js';

// Deliberately never logs request/response bodies, headers, cookies, or the
// resolved backend URL anywhere in this file -- only non-sensitive control
// flow (which branch was taken) would ever be safe to log here, and even
// that is omitted to keep this file's behavior fully silent regardless of
// environment.

// AUTH-01 (security correction) — enforces HTTPS for the resolved Backend
// base URL in every deployed environment (anything other than
// `development`), consistent with every other transport-security guarantee
// this file already relies on (the refresh cookie's own Secure attribute).
// `http://localhost`/`http://127.0.0.1` remain allowed specifically in
// development, matching resolveApiBase()'s own existing dev-fallback
// default (`http://localhost:4000/api/v1`) — never any other plain-HTTP
// host, in any environment.
function isAllowedBackendBase(urlString) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    return false;
  }
  if (url.protocol === 'https:') return true;
  const isDev = (process.env.NODE_ENV || 'development') === 'development';
  const isLocalHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  return url.protocol === 'http:' && isDev && isLocalHost;
}

// AUTH-01 (security correction, STEP 59B) — a server-only shared secret
// this proxy attaches to its OWN outbound call to the Backend, alongside a
// single, explicit trusted-client-IP value, so the Backend can verify a
// request genuinely came through this real proxy (identity-based) rather
// than merely arriving in the right TRUST_PROXY-counted position (which a
// direct caller could fabricate just as easily) — see
// Backend/src/middleware/trustedProxyClientIp.js's own header comment for
// the full rationale. Read directly from process.env here (never through
// resolveApiBase()'s NEXT_PUBLIC_ machinery): this file is only ever
// imported by a Route Handler (confirmed: no 'use client' file in this
// repo imports authProxy.js), so there is no client-bundle-inlining
// concern to work around — the same reasoning contentService.js's own
// DRAFT_MODE_SECRET already relies on. Never logged, never put in any
// response, never read from any part of the incoming request (the two
// headers below are always freshly constructed here, never copied from
// whatever the browser happened to send).
const INTERNAL_AUTH_SECRET_HEADER = 'x-internal-auth-secret';
const TRUSTED_CLIENT_IP_HEADER = 'x-trusted-client-ip';

function readAuthProxySharedSecret() {
  const value = process.env.AUTH_PROXY_SHARED_SECRET;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function noStoreJson(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

// Same-origin check: if the browser sent an Origin header at all, it MUST
// match this app's own origin exactly. A request with no Origin header
// (same-origin navigation in some browsers, or a non-browser caller) is
// allowed through, mirroring the Backend's own existing CORS precedent
// (Backend/src/app.js's `if (!origin || ...)` branch) rather than inventing
// a stricter-than-existing-practice rule. This exists specifically because
// the task's own requirement says not to rely on SameSite=Lax alone for
// CSRF protection on these state-changing endpoints.
//
// Behind a reverse proxy (AWS Lightsail: nginx -> `next start -H 127.0.0.1`),
// request.nextUrl.origin is the internal bind address (http://127.0.0.1:3000),
// never the public one the browser sends as Origin. The public origin is
// therefore also accepted, rebuilt from the Host / X-Forwarded-Host and
// X-Forwarded-Proto headers the proxy sets -- the same comparison Next.js
// itself uses for Server Actions' CSRF check. A cross-site attacker cannot
// make a victim's browser send an Origin equal to the site's own host, so
// this keeps the check's CSRF guarantee intact.
function firstHeaderValue(request, name) {
  const value = request.headers.get(name);
  if (!value) return null;
  const first = value.split(',')[0].trim();
  return first.length > 0 ? first : null;
}

function allowedOrigins(request) {
  const allowed = new Set([request.nextUrl.origin]);
  const host = firstHeaderValue(request, 'x-forwarded-host') || firstHeaderValue(request, 'host');
  if (host) {
    const forwardedProto = (firstHeaderValue(request, 'x-forwarded-proto') || '').toLowerCase();
    const proto = forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : request.nextUrl.protocol.replace(/:$/, '');
    try {
      allowed.add(new URL(`${proto}://${host}`).origin);
    } catch {
      // Malformed Host header: ignore it and fall back to nextUrl.origin only.
    }
  }
  return allowed;
}

function hasValidOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  return allowedOrigins(request).has(origin);
}

/**
 * Proxies one incoming same-origin auth request to the one configured,
 * trusted Backend origin (resolved via the existing resolveApiBase() —
 * never from any part of the incoming request), at a fixed, hardcoded
 * `backendPath` the caller supplies — never derived from user input, so
 * this can never be pointed at an arbitrary destination (no open-proxy /
 * SSRF surface). `fetchImpl` is injectable (default: global fetch) purely
 * so tests can supply a disposable mock Backend response without any real
 * network or database access.
 *
 * `rateLimit` (AUTH-01 security correction): `{ routeKey, windowMs, max }`
 * — every one of the five call sites passes its own, matching the
 * Backend's own existing per-route limits exactly (Backend/src/modules/
 * auth/auth.routes.js's loginLimiter/refreshLimiter/logoutLimiter). This is
 * enforced HERE, keyed by the real client IP this proxy can directly and
 * correctly observe (lib/clientIp.js) — never by the Backend's own req.ip,
 * which would otherwise collapse every distinct admin into this proxy's
 * own single outbound address for these five routes specifically. See
 * lib/proxyRateLimiter.js's own header comment for the full rationale and
 * clientIp.js's for the trusted-proxy-chain analysis this relies on.
 */
export async function proxyAuthRequest(request, backendPath, { fetchImpl = fetch, rateLimit } = {}) {
  if (!hasValidOrigin(request)) {
    return noStoreJson({ success: false, code: 'INVALID_ORIGIN', message: 'Request origin is not allowed.' }, 403);
  }

  let backendBase;
  try {
    backendBase = resolveApiBase(undefined, 'http://localhost:4000/api/v1');
  } catch (err) {
    return noStoreJson({ success: false, code: 'AUTH_PROXY_NOT_CONFIGURED', message: err.message }, 500);
  }

  if (!isAllowedBackendBase(backendBase)) {
    return noStoreJson(
      { success: false, code: 'AUTH_BACKEND_INSECURE', message: 'The configured authentication server address is not permitted in this environment.' },
      500
    );
  }

  const clientIp = extractTrustedClientIp(request);
  if (rateLimit) {
    // AUTH-01 (security correction, STEP 59D): normalized for THIS
    // bucket-key purpose only -- clientIp itself (used below for the
    // outbound X-Forwarded-For/X-Trusted-Client-Ip headers) stays the
    // real, un-truncated address; only the rate-limit key is normalized,
    // so an IPv4-mapped-IPv6 client or one rotating within its own IPv6
    // /64 can't trivially get a fresh bucket (see ipNormalization.js's own
    // header comment for the full rationale).
    const { allowed, retryAfterMs } = checkRateLimit(rateLimit.routeKey, normalizeIpForRateLimit(clientIp), rateLimit);
    if (!allowed) {
      const res = noStoreJson(
        { success: false, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
        429
      );
      res.headers.set('retry-after', String(Math.ceil(retryAfterMs / 1000)));
      return res;
    }
  }

  // Only ever a fixed path string a caller hardcodes (see the five route
  // files that call this) appended to the one trusted, server-resolved
  // base — the incoming request's own path/method/body never influence
  // which backend path is reached.
  const forwardHeaders = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) forwardHeaders.set('content-type', contentType);
  const cookie = request.headers.get('cookie');
  if (cookie) forwardHeaders.set('cookie', cookie);
  // A single, freshly-set X-Forwarded-For containing ONLY the one value
  // this proxy itself independently verified (never the incoming request's
  // own X-Forwarded-For chain, which could contain earlier, client-supplied
  // entries this proxy must never blindly re-emit as if they were trusted).
  // Omitted entirely when no trusted client IP could be established, rather
  // than forwarding a guess.
  if (clientIp) forwardHeaders.set('x-forwarded-for', clientIp);
  // AUTH-01 (security correction, STEP 59B): only ever attached when BOTH
  // a real secret is configured AND a trusted client IP was actually
  // established here — a half-complete pair (secret but no IP, or IP but
  // no secret) is useless to the Backend's own verification anyway (see
  // trustedProxyClientIp.js), so it's never sent in the first place.
  // Gracefully degrades to the pre-existing behavior (the Backend falls
  // back to its own req.ip) when AUTH_PROXY_SHARED_SECRET is unconfigured
  // in this environment -- login/refresh/logout keep working exactly as
  // before; only the per-real-client rate-limit/audit attribution
  // enhancement is unavailable until this is configured on both sides.
  const sharedSecret = readAuthProxySharedSecret();
  if (sharedSecret && clientIp) {
    forwardHeaders.set(INTERNAL_AUTH_SECRET_HEADER, sharedSecret);
    forwardHeaders.set(TRUSTED_CLIENT_IP_HEADER, clientIp);
  }

  const method = request.method;
  const body = method === 'GET' || method === 'HEAD' ? undefined : await request.arrayBuffer();

  let backendRes;
  try {
    backendRes = await fetchImpl(`${backendBase}${backendPath}`, {
      method,
      headers: forwardHeaders,
      body,
      // Never silently follow a redirect the Backend might return — an
      // open-proxy / SSRF-style risk if the destination were ever anything
      // other than our own trusted, hardcoded Backend.
      redirect: 'manual',
    });
  } catch {
    return noStoreJson(
      { success: false, code: 'AUTH_BACKEND_UNREACHABLE', message: 'Unable to reach the authentication server. Please try again.' },
      502
    );
  }

  if (backendRes.type === 'opaqueredirect' || (backendRes.status >= 300 && backendRes.status < 400)) {
    return noStoreJson(
      { success: false, code: 'AUTH_BACKEND_REDIRECT_REJECTED', message: 'Unexpected response from the authentication server.' },
      502
    );
  }

  const responseBody = await backendRes.arrayBuffer();
  const outHeaders = new Headers();
  const resContentType = backendRes.headers.get('content-type');
  if (resContentType) outHeaders.set('content-type', resContentType);
  // Never cache an authentication response, at any layer.
  outHeaders.set('cache-control', 'no-store');

  // Relay EVERY Set-Cookie header individually. `Headers#get('set-cookie')`
  // (and `Headers#set`) would silently collapse multiple Set-Cookie values
  // into one comma-joined string, corrupting them — `getSetCookie()` is the
  // dedicated API for reading them all, and `.append()` (never `.set()`) is
  // required to emit more than one back out.
  const setCookies = typeof backendRes.headers.getSetCookie === 'function' ? backendRes.headers.getSetCookie() : [];
  for (const value of setCookies) outHeaders.append('set-cookie', value);

  return new Response(responseBody, { status: backendRes.status, headers: outHeaders });
}
