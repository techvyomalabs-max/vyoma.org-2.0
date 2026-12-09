// AUTH-01 (security correction, STEP 59B) — regression coverage for
// getVerifiedProxyClientIp(), the identity-based (shared-secret) proxy
// trust check. No live network, no database, no real secret value: `env`
// (src/config/env.js) is a plain, mutable object, so each scenario here
// directly sets/restores env.authProxySharedSecret rather than needing to
// control process.env before module import order.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../config/env.js';
import {
  getVerifiedProxyClientIp,
  logAuthProxyConfigurationStatus,
  _resetMismatchLogCooldownForTests,
} from './trustedProxyClientIp.js';

const ORIGINAL_SECRET = env.authProxySharedSecret;
const SYNTHETIC_SECRET = 'synthetic-test-secret-value-never-a-real-credential';

beforeEach(() => {
  env.authProxySharedSecret = SYNTHETIC_SECRET;
  _resetMismatchLogCooldownForTests();
});
afterEach(() => {
  env.authProxySharedSecret = ORIGINAL_SECRET;
  _resetMismatchLogCooldownForTests();
});

function captureConsole(fn) {
  const originalLog = console.log;
  const originalWarn = console.warn;
  const logs = [];
  const warns = [];
  console.log = (...args) => logs.push(args.join(' '));
  console.warn = (...args) => warns.push(args.join(' '));
  try {
    fn();
  } finally {
    console.log = originalLog;
    console.warn = originalWarn;
  }
  return { logs, warns };
}

function makeReq(headers) {
  return { headers };
}

test('valid secret + valid IPv4 trusted-client-ip header is accepted', () => {
  const req = makeReq({ 'x-internal-auth-secret': SYNTHETIC_SECRET, 'x-trusted-client-ip': '203.0.113.42' });
  assert.equal(getVerifiedProxyClientIp(req), '203.0.113.42');
});

test('valid secret + valid IPv6 trusted-client-ip header is accepted', () => {
  const req = makeReq({ 'x-internal-auth-secret': SYNTHETIC_SECRET, 'x-trusted-client-ip': '2001:db8::1' });
  assert.equal(getVerifiedProxyClientIp(req), '2001:db8::1');
});

test('missing secret header is rejected (falls back to null, never trusts the IP header)', () => {
  const req = makeReq({ 'x-trusted-client-ip': '203.0.113.42' });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('an incorrect secret is rejected, even if it is the correct length', () => {
  const wrongSecret = 'x'.repeat(SYNTHETIC_SECRET.length);
  const req = makeReq({ 'x-internal-auth-secret': wrongSecret, 'x-trusted-client-ip': '203.0.113.42' });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('a secret of a different length is rejected without throwing (constant-time compare guards the length mismatch itself)', () => {
  const req = makeReq({ 'x-internal-auth-secret': 'short', 'x-trusted-client-ip': '203.0.113.42' });
  assert.doesNotThrow(() => getVerifiedProxyClientIp(req));
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('an empty-string secret is rejected without throwing', () => {
  const req = makeReq({ 'x-internal-auth-secret': '', 'x-trusted-client-ip': '203.0.113.42' });
  assert.doesNotThrow(() => getVerifiedProxyClientIp(req));
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('a non-string secret (e.g. an array, from a duplicated header some clients might send) is rejected without throwing', () => {
  const req = makeReq({ 'x-internal-auth-secret': ['a', 'b'], 'x-trusted-client-ip': '203.0.113.42' });
  assert.doesNotThrow(() => getVerifiedProxyClientIp(req));
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('unconfigured secret (env.authProxySharedSecret unset) always rejects, regardless of what headers are supplied', () => {
  env.authProxySharedSecret = null;
  const req = makeReq({ 'x-internal-auth-secret': SYNTHETIC_SECRET, 'x-trusted-client-ip': '203.0.113.42' });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('missing trusted-client-ip header (valid secret alone) is rejected', () => {
  const req = makeReq({ 'x-internal-auth-secret': SYNTHETIC_SECRET });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('a comma-separated / duplicate trusted-client-ip value is rejected outright, never partially parsed', () => {
  const req = makeReq({
    'x-internal-auth-secret': SYNTHETIC_SECRET,
    'x-trusted-client-ip': '203.0.113.42, 198.51.100.7',
  });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('a trusted-client-ip value with surrounding whitespace is rejected, never trimmed', () => {
  const req = makeReq({ 'x-internal-auth-secret': SYNTHETIC_SECRET, 'x-trusted-client-ip': ' 203.0.113.42 ' });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('an empty-string trusted-client-ip value is rejected', () => {
  const req = makeReq({ 'x-internal-auth-secret': SYNTHETIC_SECRET, 'x-trusted-client-ip': '' });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

test('a malformed / non-IP trusted-client-ip value is rejected (robust parsing via node:net isIP, not a hand-rolled regex)', () => {
  for (const bad of ['not-an-ip', '999.999.999.999', '1.2.3', 'localhost', '<script>alert(1)</script>', '203.0.113.42; DROP TABLE users']) {
    const req = makeReq({ 'x-internal-auth-secret': SYNTHETIC_SECRET, 'x-trusted-client-ip': bad });
    assert.equal(getVerifiedProxyClientIp(req), null, `expected "${bad}" to be rejected`);
  }
});

test('an array-valued trusted-client-ip header (ambiguous) is rejected', () => {
  const req = makeReq({ 'x-internal-auth-secret': SYNTHETIC_SECRET, 'x-trusted-client-ip': ['203.0.113.42', '198.51.100.7'] });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

// --- Browser-supplied internal header injection (direct-caller simulation) ---

test('a direct caller supplying both internal headers themselves, without knowing the real secret, is never trusted', () => {
  const req = makeReq({
    'x-internal-auth-secret': 'a-guessed-or-forged-secret-of-the-same-length',
    'x-trusted-client-ip': '198.51.100.99',
  });
  assert.equal(getVerifiedProxyClientIp(req), null);
});

// --- AUTH-01 (security correction, STEP 59D): bounded, sanitized observability ---

test('logAuthProxyConfigurationStatus() reports "configured: true" when a secret is set, and never includes the secret value itself', () => {
  const { logs, warns } = captureConsole(() => logAuthProxyConfigurationStatus());
  assert.equal(logs.length, 1);
  assert.equal(warns.length, 0);
  assert.match(logs[0], /configured: true/);
  assert.doesNotMatch(logs[0], new RegExp(SYNTHETIC_SECRET));
});

test('logAuthProxyConfigurationStatus() reports "configured: false" when unconfigured, with no secret value to leak', () => {
  env.authProxySharedSecret = null;
  const { logs } = captureConsole(() => logAuthProxyConfigurationStatus());
  assert.equal(logs.length, 1);
  assert.match(logs[0], /configured: false/);
});

test('an ordinary direct caller (no internal secret header at all) never triggers the mismatch warning', () => {
  const req = makeReq({});
  const { warns } = captureConsole(() => getVerifiedProxyClientIp(req));
  assert.equal(warns.length, 0);
});

test('a request presenting a WRONG secret triggers exactly one bounded mismatch warning, with no secret value, header content, or other request data in it', () => {
  const req = makeReq({ 'x-internal-auth-secret': 'totally-wrong-guess', 'x-trusted-client-ip': '203.0.113.5' });
  const { warns } = captureConsole(() => getVerifiedProxyClientIp(req));
  assert.equal(warns.length, 1);
  assert.doesNotMatch(warns[0], new RegExp(SYNTHETIC_SECRET));
  assert.doesNotMatch(warns[0], /totally-wrong-guess/);
  assert.doesNotMatch(warns[0], /203\.0\.113\.5/);
});

test('repeated secret-mismatch requests within the cooldown window are suppressed after the first -- never an unbounded, attacker-triggerable log flood', () => {
  const req = makeReq({ 'x-internal-auth-secret': 'wrong-again', 'x-trusted-client-ip': '203.0.113.6' });
  const { warns } = captureConsole(() => {
    for (let i = 0; i < 50; i += 1) getVerifiedProxyClientIp(req);
  });
  assert.equal(warns.length, 1, '50 repeated mismatches must still only produce one warning inside the cooldown window');
});

test('fail-safe confirmed: even while a mismatch is actively occurring and being logged, the function still returns null (never grants trust) and the caller still falls back to req.ip -- never fail-closed, never a thrown error', () => {
  const req = makeReq({ 'x-internal-auth-secret': 'wrong', 'x-trusted-client-ip': '203.0.113.7' });
  let result;
  assert.doesNotThrow(() => {
    captureConsole(() => {
      result = getVerifiedProxyClientIp(req);
    });
  });
  assert.equal(result, null);
});
