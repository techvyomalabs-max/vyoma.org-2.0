import { isIP } from 'node:net';

// AUTH-01 (security correction, STEP 59D) — deterministic IP normalization
// for this proxy's own courtesy rate-limit bucket keys ONLY (see
// authProxy.js for exactly where this is applied — never to the
// X-Forwarded-For/X-Trusted-Client-Ip headers actually sent to the
// Backend, which must keep carrying the real, un-truncated address; the
// Backend performs its own, independent normalization for its own
// bucketing -- see Backend/src/middleware/ipNormalization.js, an
// INDEPENDENT copy of this exact same logic, following this project's
// established convention for small cross-runtime helpers that can't be
// shared via a single import (Frontend and Backend are separate
// deployable apps with no shared lib directory — see
// CSRProjectsBoard.jsx's isValidMobileNumber for the same independent-copy
// pattern, with its own cross-file drift-check test).
//
// Two distinct problems this closes, kept intentionally separate:
//
// 1. IPv4-mapped IPv6 collision: the SAME real IPv4 client can be observed
//    as either "203.0.113.9" or "::ffff:203.0.113.9" depending on how the
//    platform's dual-stack socket represents it (RFC 4291 §2.5.5.2) -- an
//    unnormalized bucket key would treat these as two unrelated clients.
//
// 2. IPv6 subnet rotation: a single real client can trivially use any
//    address within its own assigned block without any special effort --
//    RFC 4291 mandates /64 as the minimum subnet size for any interface
//    using standard address autoconfiguration, so an entire /64 is, in
//    practice, "one assignment" a single client/household already
//    controls outright. Grouping by /64 closes the trivial last-digits
//    rotation an attacker gets for free, while staying deliberately
//    CONSERVATIVE (a coarser /56 or /48 grouping risks collapsing
//    genuinely distinct downstream subnets/customers of the same broader
//    ISP allocation into one bucket -- over-blocking innocent, unrelated
//    users). /64 is the smallest grouping that still meaningfully closes
//    the free-rotation gap.
//
// Deliberately does NOT do unsafe ad hoc string splitting on the raw text
// (e.g. naively taking "the first 4 colon-separated segments", silently
// wrong for any address using "::" zero-compression). expandIPv6ToGroups()
// below fully expands an address to its 8 canonical, zero-padded hextets
// first, handling "::" compression and an embedded dotted-decimal IPv4
// tail correctly, THEN truncates -- the only safe order of operations.

const IPV6_SUBNET_PREFIX_GROUPS = 4; // /64 == first 4 of 8 sixteen-bit groups

function expandIPv6ToGroups(ip) {
  let working = ip.toLowerCase();

  const v4TailMatch = working.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (v4TailMatch) {
    const octets = v4TailMatch[1].split('.').map(Number);
    if (octets.length !== 4 || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16).padStart(4, '0');
    const lo = ((octets[2] << 8) | octets[3]).toString(16).padStart(4, '0');
    working = working.slice(0, working.length - v4TailMatch[1].length) + hi + ':' + lo;
  }

  const doubleColonParts = working.split('::');
  if (doubleColonParts.length > 2) return null;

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
 * Normalizes an already-validated IP string for use as this proxy's own
 * courtesy rate-limit bucket key -- see this file's header comment.
 * Anything that isn't a recognized IP is returned unchanged, never thrown
 * on.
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
