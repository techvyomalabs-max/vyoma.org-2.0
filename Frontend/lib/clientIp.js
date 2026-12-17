// AUTH-01 (security correction) — the ONE place in this app that decides
// what, if anything, counts as "the real client IP" for the five
// same-origin auth proxy routes. Used both to key the proxy's own
// per-client rate limiting (lib/proxyRateLimiter.js) and to set a single,
// clean outbound X-Forwarded-For header on the proxy's own call to the
// Backend — never by blindly re-forwarding whatever the incoming request
// already carried.
//
// --- Trusted proxy chain, traced for both deployment topologies ----------
//
// Vercel (TEST): Browser --TLS--> Vercel's own edge (terminates the
// connection directly; no other reverse proxy sits in front of it in this
// architecture) --invokes--> this Route Handler. Vercel's platform sets
// `x-forwarded-for` itself, based on the real TCP peer it observed —
// documented platform behavior, not something the connecting client can
// override, since Vercel's edge is the actual network-level terminator.
//
// AWS Lightsail (future): Browser --TLS--> nginx (deploy/lightsail/nginx/
// vyoma.conf.template's frontend server block; also the real, direct
// network edge — confirmed by reading that file, there is no CDN or
// further proxy in front of it in this architecture) --proxy_pass-->
// this Next.js app. nginx's own `$proxy_add_x_forwarded_for` APPENDS
// nginx's own observed `$remote_addr` as the LAST entry of
// X-Forwarded-For, after whatever the client itself already sent (if
// anything) — so only that LAST entry is nginx's own direct observation;
// everything before it in the chain could be client-supplied and is NOT
// trustworthy on its own.
//
// Both topologies agree on the exact same rule, because in both cases
// there is exactly ONE real, direct, un-bypassable hop between the
// browser and this app: the LAST entry of an incoming X-Forwarded-For
// header is the only one guaranteed to have been appended by that direct,
// trusted hop (Vercel's edge, or nginx) itself, never by the client. This
// mirrors the Backend's own existing, already-deployed trust model for its
// single hop (Backend/src/config/env.js's TRUST_PROXY=1 — see that file's
// own header comment) — same principle, applied one hop earlier, for
// exactly the same reason.
//
// This function NEVER trusts any earlier entry, and NEVER trusts a bare
// X-Real-IP from an untrusted source either (X-Real-IP is used only as a
// fallback when X-Forwarded-For is entirely absent, e.g. a direct non-
// proxied local connection in development, where there is no hop at all to
// reason about). If neither header is present, this returns null rather
// than guessing — matching the project's established pattern (e.g.
// publicContentCache.js's generation-guard: skip rather than risk being
// wrong) of never fabricating a trust decision it cannot actually back up.
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
// A deliberately permissive (not exhaustively RFC-4291-complete) IPv6
// sanity check — enough to reject obvious garbage (injected script
// fragments, empty strings, non-address text) without rejecting a
// legitimate compressed/mixed address; this value is only ever used as a
// rate-limit bucket key and a forwarded header, never parsed further.
const IPV6_RE = /^[0-9a-fA-F:]+:[0-9a-fA-F:]*$/;

function looksLikeIp(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 45) return false;
  return IPV4_RE.test(trimmed) || IPV6_RE.test(trimmed);
}

/**
 * Returns the single, trusted client IP for an incoming request, or null if
 * none can be established. Never trusts anything but the LAST
 * X-Forwarded-For entry (the one hop in front of this app itself appended —
 * see the header comment above), and validates it actually looks like an
 * IP address before using it for anything.
 */
export function extractTrustedClientIp(request) {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map((p) => p.trim());
    const last = parts[parts.length - 1];
    if (looksLikeIp(last)) return last;
    return null; // malformed -- never fall through to an earlier, untrusted entry
  }
  // No X-Forwarded-For at all -- e.g. a direct, unproxied local connection.
  // X-Real-IP in that situation is this app's own direct socket peer
  // (set by nginx/Vercel themselves in the proxied topologies above, which
  // always also set X-Forwarded-For -- so this branch is really only ever
  // reached with no reverse proxy in front of this app at all).
  const realIp = request.headers.get('x-real-ip');
  if (realIp && looksLikeIp(realIp.trim())) return realIp.trim();
  return null;
}
