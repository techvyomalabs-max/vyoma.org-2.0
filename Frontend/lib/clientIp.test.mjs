// AUTH-01 (security correction) — regression coverage for
// extractTrustedClientIp(): the single source of truth for "what is the
// real client IP" used by both the proxy's own rate limiter and the clean
// outbound X-Forwarded-For header it sets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractTrustedClientIp } from './clientIp.js';

function makeRequest(headers) {
  return { headers: new Headers(headers) };
}

// --- IPv4 / IPv6 handling --------------------------------------------------

test('a single IPv4 X-Forwarded-For entry is trusted', () => {
  const req = makeRequest({ 'x-forwarded-for': '203.0.113.7' });
  assert.equal(extractTrustedClientIp(req), '203.0.113.7');
});

test('a single IPv6 X-Forwarded-For entry is trusted', () => {
  const req = makeRequest({ 'x-forwarded-for': '2001:db8::1' });
  assert.equal(extractTrustedClientIp(req), '2001:db8::1');
});

test('a full (non-compressed) IPv6 address is trusted', () => {
  const req = makeRequest({ 'x-forwarded-for': '2001:0db8:0000:0000:0000:ff00:0042:8329' });
  assert.equal(extractTrustedClientIp(req), '2001:0db8:0000:0000:0000:ff00:0042:8329');
});

// --- Only the LAST entry is ever trusted (spoofing resistance) -----------

test('only the LAST entry of a multi-hop X-Forwarded-For is trusted -- earlier, client-supplied-looking entries are ignored entirely', () => {
  const req = makeRequest({ 'x-forwarded-for': '198.51.100.9, 203.0.113.7' });
  assert.equal(extractTrustedClientIp(req), '203.0.113.7');
});

test('spoofed forwarding headers cannot impersonate a different client: a caller injecting extra fake entries before the real one still only has the real (last, proxy-appended) entry trusted', () => {
  const attackerInjected = makeRequest({ 'x-forwarded-for': '9.9.9.9, 8.8.8.8, 1.1.1.1, 203.0.113.7' });
  const genuineSingleHop = makeRequest({ 'x-forwarded-for': '203.0.113.7' });
  // Both resolve to the SAME trusted IP regardless of how many fake entries
  // an attacker prepends -- there is no way to make this function attribute
  // a request to an IP other than the one the actual trusted hop appended.
  assert.equal(extractTrustedClientIp(attackerInjected), extractTrustedClientIp(genuineSingleHop));
});

// --- Missing / malformed handling ------------------------------------------

test('no X-Forwarded-For and no X-Real-IP: returns null rather than guessing', () => {
  assert.equal(extractTrustedClientIp(makeRequest({})), null);
});

test('a malformed (non-IP) last entry is rejected -- never falls back to an earlier entry', () => {
  const req = makeRequest({ 'x-forwarded-for': '203.0.113.7, not-an-ip-at-all' });
  assert.equal(extractTrustedClientIp(req), null);
});

test('an empty X-Forwarded-For value is rejected', () => {
  assert.equal(extractTrustedClientIp(makeRequest({ 'x-forwarded-for': '' })), null);
});

test('an absurdly long value is rejected (defensive bound, not a real IP)', () => {
  const req = makeRequest({ 'x-forwarded-for': '1'.repeat(200) });
  assert.equal(extractTrustedClientIp(req), null);
});

test('a script-injection-shaped header value is rejected, never used as-is', () => {
  const req = makeRequest({ 'x-forwarded-for': '<script>alert(1)</script>' });
  assert.equal(extractTrustedClientIp(req), null);
});

// --- X-Real-IP fallback (only when X-Forwarded-For is entirely absent) ---

test('X-Real-IP is used only when X-Forwarded-For is completely absent', () => {
  assert.equal(extractTrustedClientIp(makeRequest({ 'x-real-ip': '203.0.113.9' })), '203.0.113.9');
});

test('a malformed X-Real-IP (no X-Forwarded-For present) is rejected, returning null', () => {
  assert.equal(extractTrustedClientIp(makeRequest({ 'x-real-ip': 'garbage' })), null);
});

test('when BOTH headers are present, X-Forwarded-For\'s last entry wins -- X-Real-IP is never consulted', () => {
  const req = makeRequest({ 'x-forwarded-for': '203.0.113.7', 'x-real-ip': '198.51.100.1' });
  assert.equal(extractTrustedClientIp(req), '203.0.113.7');
});

test('out-of-range IPv4-shaped octets are rejected (e.g. 999 is not a valid octet)', () => {
  assert.equal(extractTrustedClientIp(makeRequest({ 'x-forwarded-for': '999.1.1.1' })), null);
});
