import { isIP } from 'node:net';

// AUTH-01 (security correction, STEP 59D) — deterministic IP normalization
// for rate-limit bucket keys ONLY (never for audit logging, which must keep
// recording the real, un-truncated address for forensic precision -- see
// auth.routes.js's own comment on exactly where this is applied).
//
// Two distinct problems this closes, kept intentionally separate:
//
// 1. IPv4-mapped IPv6 collision: the SAME real IPv4 client can be observed
//    as either "203.0.113.9" or "::ffff:203.0.113.9" depending on how the
//    OS/proxy's dual-stack socket represents it (RFC 4291 §2.5.5.2) -- an
//    unnormalized bucket key would treat these as two unrelated clients,
//    letting the same real client simply occupy two buckets.
//
// 2. IPv6 subnet rotation: a single real client can trivially use any
//    address within its own assigned block without any special effort --
//    RFC 4291 mandates /64 as the minimum subnet size for any interface
//    using standard address autoconfiguration, so an entire /64 is, in
//    practice, "one assignment" a single client/household already
//    controls outright. Grouping by /64 closes the trivial last-digits
//    rotation an attacker gets for free, while staying deliberately
//    CONSERVATIVE: some guidance (and express-rate-limit's own newer
//    `ipKeyGenerator` helper, not available in the version installed here)
//    defaults to /56, reasoning that an ISP may delegate /56 per customer
//    (multiple /64 subnets per household). This project chooses /64
//    specifically to avoid collapsing genuinely distinct downstream
//    subnets/customers of the same broader ISP allocation into one bucket
//    -- a real risk of over-blocking innocent, unrelated users that a
//    coarser (/56 or /48) grouping would create. /64 is the smallest
//    grouping that still meaningfully closes the free-rotation gap.
//
// Deliberately does NOT do unsafe ad hoc string splitting on the raw text
// (e.g. naively taking "the first 4 colon-separated segments", which is
// silently wrong for any address using "::" zero-compression -- the vast
// majority of real-world IPv6 addresses). expandIPv6ToGroups() below fully
// expands an address to its 8 canonical, zero-padded hextets first,
// handling "::" compression and an embedded dotted-decimal IPv4 tail
// correctly, THEN truncates -- the only safe order of operations.

const IPV6_SUBNET_PREFIX_GROUPS = 4; // /64 == first 4 of 8 sixteen-bit groups

function expandIPv6ToGroups(ip) {
  let working = ip.toLowerCase();

  // An embedded dotted-decimal IPv4 tail (e.g. the "203.0.113.9" in
  // "::ffff:203.0.113.9") is converted to two plain hex groups FIRST, so
  // everything after this point deals with uniform ':'-separated hex
  // notation only, never mixed notation.
  const v4TailMatch = working.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (v4TailMatch) {
    const octets = v4TailMatch[1].split('.').map(Number);
    if (octets.length !== 4 || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16).padStart(4, '0');
    const lo = ((octets[2] << 8) | octets[3]).toString(16).padStart(4, '0');
    working = working.slice(0, working.length - v4TailMatch[1].length) + hi + ':' + lo;
  }

  const doubleColonParts = working.split('::');
  if (doubleColonParts.length > 2) return null; // more than one "::" is never valid

  let fullGroups;
  if (doubleColonParts.length === 2) {
    const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
    const right = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 0) return null;
    fullGroups = [...left, ...Array(missing).fill('0'), ...right];
  } else {
    fullGroups = working.split(':');
  }

  if (fullGroups.length !== 8) return null;

  const padded = [];
  for (const g of fullGroups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    padded.push(g.padStart(4, '0'));
  }
  return padded;
}

function extractIPv4MappedAddress(ip) {
  const groups = expandIPv6ToGroups(ip);
  if (!groups) return null;
  const isMapped =
    groups[0] === '0000' &&
    groups[1] === '0000' &&
    groups[2] === '0000' &&
    groups[3] === '0000' &&
    groups[4] === '0000' &&
    groups[5] === 'ffff';
  if (!isMapped) return null;
  const hi = parseInt(groups[6], 16);
  const lo = parseInt(groups[7], 16);
  return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff].join('.');
}

/**
 * Normalizes an already-validated IP string for use as a rate-limit bucket
 * key: an IPv4 address (or an IPv4-mapped IPv6 address, unwrapped to its
 * plain IPv4 form) is returned unchanged/unwrapped; a native IPv6 address
 * is truncated to its /64 subnet prefix (see this file's header comment
 * for the justification). Anything that isn't a recognized IP (shouldn't
 * occur -- callers already validate shape before reaching this) is
 * returned unchanged, never thrown on.
 */
export function normalizeIpForRateLimit(rawIp) {
  if (typeof rawIp !== 'string' || rawIp.length === 0) return rawIp;
  const family = isIP(rawIp);
  if (family === 4) return rawIp;
  if (family !== 6) return rawIp;

  const mappedV4 = extractIPv4MappedAddress(rawIp);
  if (mappedV4) return mappedV4;

  const groups = expandIPv6ToGroups(rawIp);
  if (!groups) return rawIp;
  return groups.slice(0, IPV6_SUBNET_PREFIX_GROUPS).join(':');
}
