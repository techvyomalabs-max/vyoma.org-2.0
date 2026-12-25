import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { env } from '../config/env.js';

// AUTH-01 (security correction, STEP 59B) — identity-based verification
// that an inbound request to one of the five auth-proxy-fronted endpoints
// genuinely came through this app's own trusted Next.js same-origin proxy
// (Frontend/lib/authProxy.js), rather than directly from an arbitrary
// internet caller merely claiming to be it.
//
// Why a hop-count TRUST_PROXY setting alone cannot make this distinction:
// when the proxy calls this Backend, the real, physically-observed TCP
// peer IS the proxy itself (a fresh outbound connection from the proxy's
// own server-side runtime, not the end user's browser). Any
// X-Forwarded-For value the proxy sets on that call is, from this app's
// point of view, just an ordinary client-supplied header on that
// connection — no more inherently trustworthy, by its position in the
// header, than one a direct attacker could fabricate on their own
// connection. Counting hops cannot tell "this hop was genuinely our proxy"
// from "this hop was faked by whoever is connecting right now."
//
// Trust here is therefore based on POSSESSION of a shared secret
// (env.authProxySharedSecret, i.e. AUTH_PROXY_SHARED_SECRET — configured
// identically on both the Frontend's and this Backend's server
// environments, never exposed to a browser), checked in constant time,
// NEVER on the shape or position of any forwarded-IP header. A caller
// without the secret can never cause its own X-Trusted-Client-Ip value to
// be trusted, no matter what it contains — it simply falls through to this
// app's own standard, TRUST_PROXY-governed req.ip, exactly as every direct
// caller (an intentionally-supported path for every other endpoint
// already) already resolves today. This file changes nothing about that
// existing fallback, and is never the sole source of req.ip itself —
// callers (rate limiters, audit logging) must explicitly prefer this
// function's result and fall back to req.ip themselves.
//
// Graceful degradation when unconfigured: if AUTH_PROXY_SHARED_SECRET is
// not set in a given environment, this function always returns null,
// unconditionally — every caller already falls back to req.ip in that
// case, so login/refresh/logout keep working exactly as before; only the
// per-real-client rate-limit/audit attribution enhancement this enables is
// unavailable until the secret is configured on both sides. Authenticated
// proxy protection is NOT active until that deployment configuration is
// verified.
const SECRET_HEADER = 'x-internal-auth-secret';
const TRUSTED_IP_HEADER = 'x-trusted-client-ip';

// AUTH-01 (security correction, STEP 59D) — bounded, sanitized runtime
// observability. Logs only booleans/counts/a fixed, hardcoded message --
// NEVER a secret value or hash, an Authorization/cookie/token header, any
// raw request header, or any other request data.
//
// A CONFIGURED secret alone does not prove the Frontend and Backend hold
// MATCHING values -- logAuthProxyConfigurationStatus() (called once, at
// boot, from server.js) reports configuration PRESENCE only; an actual
// mismatch is a separate, runtime signal (maybeLogSecretMismatch below),
// logged the first time it is observed and then suppressed for
// MISMATCH_LOG_COOLDOWN_MS -- specifically so an attacker who simply keeps
// guessing wrong secrets can never turn this into an unbounded log-flood
// vector. A header that is simply ABSENT (an ordinary, intentionally-
// supported direct caller) never triggers this warning at all -- only a
// header that IS present but does not match is treated as worth a bounded
// signal.
//
// Deliberately fail-SAFE, never fail-closed: a missing or mismatched
// secret degrades to this app's pre-existing, already-required
// direct-caller behavior (standard req.ip-based rate limiting/audit)
// rather than rejecting the request outright. Failing closed here would
// break every legitimate direct caller to these five endpoints -- an
// explicitly supported path, not a hypothetical edge case (STEP 59B's own
// "preserve existing direct authentication compatibility when the secret
// is unconfigured" requirement makes fail-closed a non-option, not an
// oversight left undecided).
const MISMATCH_LOG_COOLDOWN_MS = 5 * 60 * 1000;
let lastMismatchLogAt = 0;

export function logAuthProxyConfigurationStatus() {
  const configured = !!env.authProxySharedSecret;
  console.log(
    `[trustedProxyClientIp] AUTH_PROXY_SHARED_SECRET configured: ${configured}` +
      (configured
        ? ' (presence only -- this does not confirm the Frontend and Backend hold matching values; a mismatch is reported separately, at runtime, the first time one is observed)'
        : ' -- proxied requests will be rate-limited/audited under the standard direct-caller fallback until this is set identically on both deployments')
  );
}

function maybeLogSecretMismatch() {
  const now = Date.now();
  if (now - lastMismatchLogAt < MISMATCH_LOG_COOLDOWN_MS) return;
  lastMismatchLogAt = now;
  console.warn(
    '[trustedProxyClientIp] a request presented an internal proxy-identity secret that did not match the configured value -- falling back to standard direct-caller attribution for this request. No secret value, header content, or other request data is ever logged. Further occurrences are suppressed for 5 minutes to prevent log flooding.'
  );
}

// Test-only: resets the mismatch-log cooldown between test cases. Never
// called from application code.
export function _resetMismatchLogCooldownForTests() {
  lastMismatchLogAt = 0;
}

function timingSafeEqualString(suppliedValue, configuredSecret) {
  if (typeof suppliedValue !== 'string' || typeof configuredSecret !== 'string') return false;
  const suppliedBuf = Buffer.from(suppliedValue, 'utf8');
  const configuredBuf = Buffer.from(configuredSecret, 'utf8');
  // Different lengths would make Node's own timingSafeEqual throw; treated
  // as an immediate, unambiguous mismatch instead (standard, safe pattern —
  // matches the Backend's existing Razorpay signature-comparison
  // precedent, donations/razorpay.adapter.js's timingSafeEqualHex, kept as
  // its own independent copy here rather than imported from there, since
  // the donations module is entirely out of scope for this correction).
  if (suppliedBuf.length !== configuredBuf.length) return false;
  return timingSafeEqual(suppliedBuf, configuredBuf);
}

// Accepts exactly ONE well-formed IPv4 or IPv6 address and nothing else —
// a comma (whether from multiple distinct values, or from Node's own
// automatic comma-joining of a duplicated header), surrounding whitespace,
// an empty string, or anything Node's own built-in net.isIP() doesn't
// recognize is rejected outright, never partially parsed, trimmed, or
// otherwise coerced into something that happens to validate. Ambiguity
// here would reproduce exactly the class of problem a hop-count-based
// trust model already has — this must not repeat it.
function isSingleValidIp(value) {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > 45) return false;
  if (value !== value.trim()) return false;
  if (value.includes(',')) return false;
  return isIP(value) !== 0;
}

/**
 * Returns the verified, proxy-attributed client IP for this request, or
 * null if proxy identity verification did not succeed (secret unconfigured,
 * missing, or wrong; or the supplied IP value is not exactly one
 * well-formed address). Every caller must treat null as "fall back to your
 * own existing req.ip-based behavior, completely unchanged" — this
 * function never weakens or replaces that fallback, only supplements it.
 */
export function getVerifiedProxyClientIp(req) {
  const configuredSecret = env.authProxySharedSecret;
  if (!configuredSecret) return null; // never configured — nothing to verify against, ever
  const suppliedSecret = req.headers[SECRET_HEADER];
  if (suppliedSecret === undefined) return null; // ordinary direct caller -- not worth a log
  if (!timingSafeEqualString(suppliedSecret, configuredSecret)) {
    maybeLogSecretMismatch();
    return null;
  }
  const suppliedIp = req.headers[TRUSTED_IP_HEADER];
  if (!isSingleValidIp(suppliedIp)) return null;
  return suppliedIp;
}
