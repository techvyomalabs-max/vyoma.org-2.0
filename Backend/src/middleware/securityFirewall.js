import { sendError } from '../utils/apiResponse.js';

// Lightweight request guard + security headers.
//
// Deliberately NARROW: it only rejects requests that can never be legitimate
// for this API, and it never bans an IP. Two earlier behaviours were removed
// on purpose:
//   - Free-text SQLi/XSS/command-injection regexes over query strings and
//     request bodies. They matched ordinary English ("please select a date
//     from the calendar") in contact/donation/admin forms, and the real
//     protections already live where they belong: Mongoose query casting,
//     sanitize-html on stored HTML, and output encoding in React.
//   - Strike counting + 15-minute IP bans. Server-rendered pages reach this
//     API from the FRONTEND SERVER's own IP, so a handful of crafted page
//     URLs (e.g. /media/blog?tag=...) could ban that one IP and break every
//     page for every visitor.

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// Query-string objects (?filter[$where]=...) are never a legitimate input to
// any public endpoint; admin list filters are plain strings too, but admin
// routes are already authenticated, so they are left alone.
const NOSQL_OPERATOR_KEY_RE = /^\$/;

const PROBE_PATH_RE =
  /(?:\.\.[/\\]|%2e%2e|\/\.env(?:$|\/|\.)|\/\.git(?:$|\/)|\/wp-login\.php|\/wp-admin|\/xmlrpc\.php|\/phpinfo(?:\.php)?|\/\.aws\/|\/\.ssh\/|\/etc\/passwd|\/cgi-bin\/)/i;

const stats = {
  inspected: 0,
  blocked: 0,
  byRule: {},
};

function findBadKey(value, { rejectOperators, depth = 0 }) {
  if (depth > 12 || value == null || typeof value !== 'object') return null;
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) return 'PROTOTYPE_POLLUTION';
    if (rejectOperators && NOSQL_OPERATOR_KEY_RE.test(key)) return 'NOSQL_OPERATOR';
    const hit = findBadKey(value[key], { rejectOperators, depth: depth + 1 });
    if (hit) return hit;
  }
  return null;
}

/**
 * Returns `{ ok: true }` or `{ ok: false, rule, message }`. Pure, for tests.
 */
export function inspectRequestSecurity(req) {
  const url = String(req.originalUrl || req.url || '');
  const pathOnly = url.split('?')[0];
  let decodedPath = pathOnly;
  try {
    decodedPath = decodeURIComponent(pathOnly);
  } catch {
    // Malformed escapes: test the raw path only.
  }

  if (PROBE_PATH_RE.test(pathOnly) || PROBE_PATH_RE.test(decodedPath)) {
    return { ok: false, rule: 'PATH_PROBE', message: 'Forbidden path.' };
  }

  const isAdmin = url.startsWith('/api/v1/admin/');
  const queryHit = findBadKey(req.query, { rejectOperators: !isAdmin });
  if (queryHit) {
    return { ok: false, rule: queryHit, message: 'Unsupported query parameter.' };
  }

  const bodyHit = findBadKey(req.body, { rejectOperators: false });
  if (bodyHit) {
    return { ok: false, rule: bodyHit, message: 'Unsupported request payload.' };
  }

  return { ok: true };
}

export function securityFirewallMiddleware(req, res, next) {
  stats.inspected += 1;

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const verdict = inspectRequestSecurity(req);
  if (!verdict.ok) {
    stats.blocked += 1;
    stats.byRule[verdict.rule] = (stats.byRule[verdict.rule] || 0) + 1;
    return sendError(res, { status: 400, code: `REQUEST_${verdict.rule}`, message: verdict.message });
  }
  return next();
}

export function getFirewallStats() {
  return {
    status: 'active',
    inspected: stats.inspected,
    blocked: stats.blocked,
    byRule: { ...stats.byRule },
  };
}

export function resetFirewallState() {
  stats.inspected = 0;
  stats.blocked = 0;
  stats.byRule = {};
}
