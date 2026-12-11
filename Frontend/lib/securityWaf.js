// Edge Web Application Firewall (WAF) helpers for Next.js middleware.
// Blocks scanner probes, path traversal, SQL/NoSQL injection, and XSS vectors
// at the edge before page routing or backend redirect lookups run.

const EDGE_PROBE_RE =
  /(?:\.\.[/\\]|%2e%2e|\/\.env(?:$|\/|\.)|\/\.git(?:$|\/)|\/wp-login\.php|\/wp-admin|\/xmlrpc\.php|\/phpinfo(?:\.php)?|\/\.aws\/|\/\.ssh\/|\/etc\/passwd|\/cgi-bin\/)/i;

const EDGE_INJECTION_RE =
  /(?:<script\b|javascript:|onerror\s*=|onload\s*=|<iframe\b|document\.cookie|\bunion\s+(?:all\s+)?select\b|;\s*drop\s+(?:table|database)\b|\$where\b|\$ne\b|\$regex\b|\$gt\b)/i;

export function inspectEdgeRequest(pathname = '', search = '') {
  const combined = `${pathname}${search}`;
  let decoded = combined;
  try {
    decoded = decodeURIComponent(combined);
  } catch {
    // Keep raw string when malformed percent-encoding is sent by a scanner
  }

  if (EDGE_PROBE_RE.test(combined) || EDGE_PROBE_RE.test(decoded)) {
    return { blocked: true, reason: 'EDGE_WAF_PROBE' };
  }

  if (EDGE_INJECTION_RE.test(combined) || EDGE_INJECTION_RE.test(decoded)) {
    return { blocked: true, reason: 'EDGE_WAF_INJECTION' };
  }

  return { blocked: false, reason: null };
}

export function applySecurityHeaders(response) {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set('X-DNS-Prefetch-Control', 'on');
  return response;
}
