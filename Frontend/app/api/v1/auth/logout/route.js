import { proxyAuthRequest } from '../../../../../lib/authProxy.js';

// AUTH-01 — same-origin proxy for POST /auth/logout only. See
// lib/authProxy.js's own header comment for the full rationale.
// AUTH-01 (security correction): matches the Backend's own logoutLimiter
// window/max exactly (Backend/src/modules/auth/auth.routes.js).
export async function POST(request) {
  return proxyAuthRequest(request, '/auth/logout', { rateLimit: { routeKey: 'logout', windowMs: 15 * 60 * 1000, max: 30 } });
}
