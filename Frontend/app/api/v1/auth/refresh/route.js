import { proxyAuthRequest } from '../../../../../lib/authProxy.js';

// AUTH-01 — same-origin proxy for POST /auth/refresh only. This is the
// specific call that was failing silently on a browser refresh before this
// fix: the Backend's refresh cookie (SameSite=Lax) was never attached to
// this call when the Frontend and Backend were on different registrable
// domains. Routed through this app's own origin, it now is.
// AUTH-01 (security correction): matches the Backend's own refreshLimiter
// window/max exactly (Backend/src/modules/auth/auth.routes.js).
export async function POST(request) {
  return proxyAuthRequest(request, '/auth/refresh', { rateLimit: { routeKey: 'refresh', windowMs: 15 * 60 * 1000, max: 60 } });
}
