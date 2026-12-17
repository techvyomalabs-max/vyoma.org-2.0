import { AuditLogModel } from './auditLog.model.js';
import { getVerifiedProxyClientIp } from '../../middleware/trustedProxyClientIp.js';

// AUTH-01 (security correction, STEP 59D) — the exact Express route paths
// (relative to authRouter, i.e. req.route.path -- never the full mounted
// URL, so this stays correct regardless of where authRouter itself is
// mounted) fronted by the Frontend's same-origin auth proxy
// (Frontend/lib/authProxy.js). Deliberately an explicit allowlist, not
// "any request whose headers happen to verify": restricts the verified-IP
// override to exactly the intended authentication request context, so an
// unrelated audit action can never inherit it merely because internal
// headers are present on the request (see auth.routes.js for the
// identical five-path list this mirrors).
const AUTH_PROXY_FRONTED_ROUTE_PATHS = new Set(['/login', '/login/mfa', '/mfa/enroll/verify', '/refresh', '/logout']);

function isAuthProxyFrontedRequest(req) {
  return !!req && typeof req.route?.path === 'string' && AUTH_PROXY_FRONTED_ROUTE_PATHS.has(req.route.path);
}

// Fire-and-forget: an audit-log write failure must never block the operation
// it's recording (same principle Phase 1 applied to best-effort notification
// emails). Callers await this for ordering, but a failure here only logs.
export async function recordAudit({ actor, action, targetType = null, targetId = null, details = null, req = null }) {
  try {
    await AuditLogModel.create({
      actorId: actor?._id || null,
      actorEmail: actor?.email || null,
      action,
      targetType,
      targetId: targetId != null ? String(targetId) : null,
      details,
      // AUTH-01 (security correction, STEP 59B/59D): prefers the verified,
      // proxy-attributed real client IP ONLY when BOTH (a) proxy identity
      // verification actually succeeded for this exact request AND (b) the
      // request's own route is one of the five auth-proxy-fronted paths
      // above -- explicitly restricted to the intended authentication
      // request context, never applied merely because the right headers
      // happen to be present. Every other audit-logged action across this
      // app is completely unaffected and still records req.ip exactly as
      // before.
      ip: (isAuthProxyFrontedRequest(req) && getVerifiedProxyClientIp(req)) || req?.ip || null,
    });
  } catch (err) {
    console.error('[audit] failed to record entry:', action, err.message);
  }
}
