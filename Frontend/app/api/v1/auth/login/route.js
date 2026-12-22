import { proxyAuthRequest } from '../../../../../lib/authProxy.js';

// AUTH-01 — same-origin proxy for POST /auth/login only. See
// lib/authProxy.js's own header comment for the full rationale. Mounted at
// the identical path segment the Backend itself uses after `/api/v1`
// (`/auth/login`) specifically so this route's own Set-Cookie Path
// (`/api/v1/auth`, unchanged, relayed verbatim from the Backend) actually
// covers it — the browser only resends a cookie to paths under its own
// Path attribute.
// AUTH-01 (security correction): shares the 'login-funnel' rate-limit
// bucket with login/mfa and mfa/enroll/verify, matching the Backend's own
// loginLimiter being reused across all three (Backend/src/modules/auth/
// auth.routes.js) -- same window/max as that limiter.
export async function POST(request) {
  return proxyAuthRequest(request, '/auth/login', { rateLimit: { routeKey: 'login-funnel', windowMs: 15 * 60 * 1000, max: 20 } });
}
