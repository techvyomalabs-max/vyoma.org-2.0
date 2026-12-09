import { proxyAuthRequest } from '../../../../../../../lib/authProxy.js';

// AUTH-01 — same-origin proxy for POST /auth/mfa/enroll/verify only. This
// is the one MFA-enrollment step that issues a real session cookie (see
// Backend/src/modules/auth/auth.controller.js's own issueSession() call
// sites) -- /auth/mfa/enroll/setup does not, and is deliberately left
// calling the Backend directly, unchanged.
// AUTH-01 (security correction): same 'login-funnel' shared bucket as
// /auth/login and /auth/login/mfa — see that route's own comment.
export async function POST(request) {
  return proxyAuthRequest(request, '/auth/mfa/enroll/verify', { rateLimit: { routeKey: 'login-funnel', windowMs: 15 * 60 * 1000, max: 20 } });
}
