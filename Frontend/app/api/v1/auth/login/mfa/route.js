import { proxyAuthRequest } from '../../../../../../lib/authProxy.js';

// AUTH-01 — same-origin proxy for POST /auth/login/mfa only. See
// lib/authProxy.js's own header comment for the full rationale.
// AUTH-01 (security correction): same 'login-funnel' shared bucket as
// /auth/login and /auth/mfa/enroll/verify — see that route's own comment.
export async function POST(request) {
  return proxyAuthRequest(request, '/auth/login/mfa', { rateLimit: { routeKey: 'login-funnel', windowMs: 15 * 60 * 1000, max: 20 } });
}
