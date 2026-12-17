import { Router } from 'express';
import {
  login,
  loginMfa,
  refresh,
  logout,
  me,
  mfaSetup,
  mfaVerify,
  mfaDisable,
  mfaEnrollSetup,
  mfaEnrollVerify,
  forgotPassword,
  resetPassword,
  changePassword,
} from './auth.controller.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { makeRateLimiter } from '../../middleware/rateLimit.js';
import { getVerifiedProxyClientIp } from '../../middleware/trustedProxyClientIp.js';
import { normalizeIpForRateLimit } from '../../middleware/ipNormalization.js';

export const authRouter = Router();

// AUTH-01 (security correction, STEP 59B/59D) — prefers the verified,
// proxy-attributed real client IP (see trustedProxyClientIp.js) over this
// app's own req.ip, ONLY when proxy identity verification actually
// succeeded for this exact request. Falls back to req.ip in every other
// case (no proxy secret configured, wrong secret, missing/malformed IP
// header, or a direct caller that never had the secret to begin with) —
// identical, unchanged behavior to before this correction existed. Used
// only by the three limiters below (login, refresh, logout) -- not
// forgotLimiter, and not globally: no other endpoint's rate limiting is
// affected by this.
//
// normalizeIpForRateLimit() (STEP 59D) is applied identically to BOTH
// branches -- the verified proxy IP and the plain req.ip fallback -- so an
// IPv4-mapped-IPv6 client or a client freely rotating within its own
// IPv6 /64 is grouped consistently either way, never only on one path.
// This is rate-limit-bucketing-only normalization: it is deliberately NOT
// applied anywhere audit logging reads a client IP (audit.service.js),
// which must keep recording the real, un-truncated address.
function authProxyAwareKeyGenerator(req) {
  return normalizeIpForRateLimit(getVerifiedProxyClientIp(req) || req.ip);
}

// LLD Section 16: rate limiting on authentication endpoints, on top of the
// per-account lockout in auth.controller.login.
const loginLimiter = makeRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, keyGenerator: authProxyAwareKeyGenerator });
const forgotLimiter = makeRateLimiter({ windowMs: 60 * 60 * 1000, max: 5 });
// Separate instances (not shared with login/forgot) so refresh's higher,
// automatic-retry-friendly quota and logout's lower, deliberate-action
// quota can't starve each other under the same IP.
const refreshLimiter = makeRateLimiter({ windowMs: 15 * 60 * 1000, max: 60, keyGenerator: authProxyAwareKeyGenerator });
const logoutLimiter = makeRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, keyGenerator: authProxyAwareKeyGenerator });

authRouter.post('/login', loginLimiter, login);
authRouter.post('/login/mfa', loginLimiter, loginMfa);
// Same bucket as login/login-mfa -- both are part of the same login funnel,
// gated by a short-lived enrollment token verified inside the controller
// (not requireAuth; see signMfaEnrollmentToken's comment for why).
authRouter.post('/mfa/enroll/setup', loginLimiter, mfaEnrollSetup);
authRouter.post('/mfa/enroll/verify', loginLimiter, mfaEnrollVerify);
authRouter.post('/refresh', refreshLimiter, refresh);
authRouter.post('/logout', logoutLimiter, logout);
authRouter.get('/me', requireAuth, me);

authRouter.post('/mfa/setup', requireAuth, mfaSetup);
authRouter.post('/mfa/verify', requireAuth, mfaVerify);
authRouter.post('/mfa/disable', requireAuth, mfaDisable);

authRouter.post('/password/forgot', forgotLimiter, forgotPassword);
authRouter.post('/password/reset', forgotLimiter, resetPassword);
authRouter.post('/password/change', requireAuth, changePassword);
