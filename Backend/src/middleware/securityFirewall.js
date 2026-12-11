import { sendError } from '../utils/apiResponse.js';

const STRIKE_WINDOW_MS = 10 * 60 * 1000;
const BAN_DURATION_MS = 15 * 60 * 1000;
const MAX_STRIKES = 5;
const MAX_TRACKED_IPS = 2000;
const MAX_INCIDENTS = 100;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const NOSQL_OPERATOR_RE = /^\$(?:where|ne|gt|gte|lt|lte|regex|expr|function|accumulator|in|nin|or|and|not|nor|exists|type|elemMatch)$/i;

const PROBE_PATH_RE =
  /(?:\.\.[/\\]|%2e%2e|\/\.env(?:$|\/|\.)|\/\.git(?:$|\/)|\/wp-login\.php|\/wp-admin|\/xmlrpc\.php|\/phpinfo(?:\.php)?|\/\.aws\/|\/\.ssh\/|\/etc\/passwd|\/cgi-bin\/)/i;

const SQLI_RE =
  /(?:\bunion\s+(?:all\s+)?select\b|\bselect\s+.+\s+from\s+|\binsert\s+into\b|\bdrop\s+(?:table|database)\b|;\s*shutdown\b|\bwaitfor\s+delay\b|\bbenchmark\s*\(|\bsleep\s*\(\s*\d+\s*\)|'\s+or\s+'?1'?\s*=\s*'?1)/i;

const CMDI_RE = /(?:;\s*(?:cat|ls|id|whoami|curl|wget|bash|sh|nc)\b|\|\s*(?:sh|bash|nc|cat)\b|\$\(\s*(?:curl|wget|cat|id|whoami|bash|sh)\b)/i;

const XSS_URI_RE = /(?:<script\b|javascript:|onerror\s*=|onload\s*=|<iframe\b|document\.cookie)/i;

const strikesByIp = new Map();
const bannedUntilByIp = new Map();
const recentIncidents = [];
const stats = {
  inspected: 0,
  blocked: 0,
  bansIssued: 0,
  byRule: {},
};

function pruneOldEntries(map, maxSize) {
  if (map.size < maxSize) return;
  const oldestKey = map.keys().next().value;
  if (oldestKey !== undefined) map.delete(oldestKey);
}

function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function recordIncident(ip, rule, path) {
  stats.blocked += 1;
  stats.byRule[rule] = (stats.byRule[rule] || 0) + 1;

  if (recentIncidents.length >= MAX_INCIDENTS) recentIncidents.shift();
  recentIncidents.push({
    at: new Date().toISOString(),
    ip,
    rule,
    path: String(path || '').slice(0, 120),
  });

  const now = Date.now();
  const prev = strikesByIp.get(ip);
  const active = prev && now - prev.firstAt < STRIKE_WINDOW_MS ? prev : { count: 0, firstAt: now };
  active.count += 1;
  pruneOldEntries(strikesByIp, MAX_TRACKED_IPS);
  strikesByIp.set(ip, active);

  if (active.count >= MAX_STRIKES) {
    pruneOldEntries(bannedUntilByIp, MAX_TRACKED_IPS);
    bannedUntilByIp.set(ip, now + BAN_DURATION_MS);
    strikesByIp.delete(ip);
    stats.bansIssued += 1;
  }
}

function scanObject(value, { allowHtmlText = false, allowNoSqlKeys = false, depth = 0 } = {}) {
  if (depth > 12 || value == null) return null;

  if (typeof value === 'string') {
    if (SQLI_RE.test(value)) return 'SQL_INJECTION';
    if (CMDI_RE.test(value)) return 'COMMAND_INJECTION';
    if (!allowHtmlText && XSS_URI_RE.test(value)) return 'XSS_PAYLOAD';
    return null;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = scanObject(value[i], { allowHtmlText, allowNoSqlKeys, depth: depth + 1 });
      if (hit) return hit;
    }
    return null;
  }

  if (typeof value === 'object') {
    for (const key of Object.getOwnPropertyNames(value)) {
      if (FORBIDDEN_KEYS.has(key)) return 'PROTOTYPE_POLLUTION';
      if (!allowNoSqlKeys && NOSQL_OPERATOR_RE.test(key)) return 'NOSQL_INJECTION';
      const hit = scanObject(value[key], { allowHtmlText, allowNoSqlKeys, depth: depth + 1 });
      if (hit) return hit;
    }
  }

  return null;
}

/**
 * Inspects an Express-like request object and returns either `{ ok: true }`
 * or `{ ok: false, rule, message }`. Purely reusable for unit tests.
 */
export function inspectRequestSecurity(req) {
  const url = String(req.originalUrl || req.url || '');
  let decodedUrl = url;
  try {
    decodedUrl = decodeURIComponent(url);
  } catch {
    // Malformed percent-encoding is scanned raw and flagged if suspicious.
  }

  if (PROBE_PATH_RE.test(url) || PROBE_PATH_RE.test(decodedUrl)) {
    return { ok: false, rule: 'PATH_TRAVERSAL_OR_PROBE', message: 'Forbidden path or scanner probe detected.' };
  }

  if (XSS_URI_RE.test(decodedUrl) || SQLI_RE.test(decodedUrl) || CMDI_RE.test(decodedUrl)) {
    return { ok: false, rule: 'MALICIOUS_URL_PAYLOAD', message: 'Malicious query or URL payload blocked by firewall.' };
  }

  // Authenticated /admin/* routes enforce expectScalarQueryParam() and return
  // structured 422 VALIDATION_ERROR for operator-shaped query keys (verified by
  // blog.admin.controller.test.js). Public/auth/forms/donations queries are
  // strictly blocked at 403 by WAF.
  const isAdminQuery = url.startsWith('/api/v1/admin/');
  const queryHit = scanObject(req.query, { allowHtmlText: false, allowNoSqlKeys: isAdminQuery });
  if (queryHit) {
    return { ok: false, rule: queryHit, message: 'Unsafe query parameter blocked by firewall.' };
  }

  // Admin CMS endpoints intentionally accept sanitized rich HTML, and public
  // contact forms intentionally escape any user-supplied text on notification
  // output (verified by forms.notificationEscaping.test.js). Still strictly
  // block NoSQL operators, prototype pollution, SQLi, and shell injection.
  const isRichOrFreeformBody =
    url.startsWith('/api/v1/admin/content') ||
    url.startsWith('/api/v1/admin/blog') ||
    url.startsWith('/api/v1/forms/');

  const bodyHit = scanObject(req.body, { allowHtmlText: isRichOrFreeformBody });
  if (bodyHit) {
    return { ok: false, rule: bodyHit, message: 'Unsafe request payload blocked by firewall.' };
  }

  return { ok: true };
}

export function securityFirewallMiddleware(req, res, next) {
  stats.inspected += 1;

  // Baseline hardening headers on all responses
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const ip = getClientIp(req);
  const now = Date.now();
  const bannedUntil = bannedUntilByIp.get(ip);
  if (bannedUntil) {
    if (now < bannedUntil) {
      const retryAfterSec = Math.max(1, Math.ceil((bannedUntil - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return sendError(res, {
        status: 403,
        code: 'WAF_IP_BLOCKED',
        message: 'Access temporarily blocked due to repeated security violations.',
      });
    }
    bannedUntilByIp.delete(ip);
  }

  const verdict = inspectRequestSecurity(req);
  if (!verdict.ok) {
    recordIncident(ip, verdict.rule, req.originalUrl || req.url);
    return sendError(res, {
      status: 403,
      code: `WAF_${verdict.rule}`,
      message: verdict.message,
    });
  }

  return next();
}

export function getFirewallStats() {
  const now = Date.now();
  let activeBans = 0;
  for (const [ip, until] of bannedUntilByIp.entries()) {
    if (until > now) activeBans += 1;
    else bannedUntilByIp.delete(ip);
  }
  return {
    status: 'active',
    inspected: stats.inspected,
    blocked: stats.blocked,
    activeBans,
    bansIssued: stats.bansIssued,
    byRule: { ...stats.byRule },
    recentIncidentsCount: recentIncidents.length,
  };
}

export function resetFirewallState() {
  strikesByIp.clear();
  bannedUntilByIp.clear();
  recentIncidents.length = 0;
  stats.inspected = 0;
  stats.blocked = 0;
  stats.bansIssued = 0;
  stats.byRule = {};
}
