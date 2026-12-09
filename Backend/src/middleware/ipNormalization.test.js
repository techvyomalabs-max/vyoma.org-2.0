// AUTH-01 (security correction, STEP 59D) — unit regression coverage for
// normalizeIpForRateLimit(). See ipNormalization.js's own header comment
// for the full rationale (IPv4-mapped-IPv6 collision + IPv6 /64 subnet
// grouping, and why /64 specifically was chosen over a coarser /56 or /48).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIpForRateLimit } from './ipNormalization.js';

test('a plain IPv4 address is returned unchanged', () => {
  assert.equal(normalizeIpForRateLimit('203.0.113.9'), '203.0.113.9');
});

test('an IPv4-mapped IPv6 address is unwrapped to its equivalent plain IPv4 form', () => {
  assert.equal(normalizeIpForRateLimit('::ffff:203.0.113.9'), '203.0.113.9');
});

test('an IPv4-mapped IPv6 address written with a fully expanded prefix is unwrapped identically', () => {
  assert.equal(normalizeIpForRateLimit('0000:0000:0000:0000:0000:ffff:203.0.113.9'), '203.0.113.9');
});

test('an IPv4-mapped IPv6 address written with the tail as two hex groups (not dotted-decimal) is also unwrapped identically', () => {
  // 203.0.113.9 == 0xCB00 0x7109
  assert.equal(normalizeIpForRateLimit('::ffff:cb00:7109'), '203.0.113.9');
});

test('a plain IPv4 address and its IPv4-mapped IPv6 equivalent normalize to the identical value (same bucket)', () => {
  const a = normalizeIpForRateLimit('198.51.100.42');
  const b = normalizeIpForRateLimit('::ffff:198.51.100.42');
  assert.equal(a, b);
});

test('two native IPv6 addresses within the same /64 normalize to the identical value (same bucket)', () => {
  const a = normalizeIpForRateLimit('2001:db8::1');
  const b = normalizeIpForRateLimit('2001:db8::2');
  assert.equal(a, b);
});

test('two native IPv6 addresses in different /64 subnets normalize to different values (separate buckets)', () => {
  const a = normalizeIpForRateLimit('2001:db8:abcd:1::1');
  const b = normalizeIpForRateLimit('2001:db8:abcd:2::1');
  assert.notEqual(a, b);
});

test('two distinct plain IPv4 addresses never collapse to the same value', () => {
  const a = normalizeIpForRateLimit('203.0.113.1');
  const b = normalizeIpForRateLimit('203.0.113.2');
  assert.notEqual(a, b);
});

test('the normalized /64 value for a compressed address matches the fully-expanded form of the same address', () => {
  const compressed = normalizeIpForRateLimit('2001:db8::1');
  const expanded = normalizeIpForRateLimit('2001:0db8:0000:0000:0000:0000:0000:0001');
  assert.equal(compressed, expanded);
});

test('"::" at the very start, middle, or end of an address is expanded correctly', () => {
  assert.equal(normalizeIpForRateLimit('::1'), normalizeIpForRateLimit('0000:0000:0000:0000:0000:0000:0000:0001'));
  assert.equal(normalizeIpForRateLimit('2001:db8::'), normalizeIpForRateLimit('2001:0db8:0000:0000:0000:0000:0000:0000'));
});

test('an address with more than one "::" (never valid IPv6) is returned unchanged rather than mis-expanded', () => {
  assert.equal(normalizeIpForRateLimit('2001::db8::1'), '2001::db8::1');
});

test('loopback addresses are handled consistently', () => {
  assert.equal(normalizeIpForRateLimit('127.0.0.1'), '127.0.0.1');
  assert.equal(normalizeIpForRateLimit('::ffff:127.0.0.1'), '127.0.0.1');
});

test('a non-IP string is returned unchanged, never thrown on', () => {
  assert.equal(normalizeIpForRateLimit('not-an-ip'), 'not-an-ip');
  assert.doesNotThrow(() => normalizeIpForRateLimit('not-an-ip'));
});

test('null/undefined/non-string input is returned unchanged, never thrown on', () => {
  assert.equal(normalizeIpForRateLimit(null), null);
  assert.equal(normalizeIpForRateLimit(undefined), undefined);
  assert.equal(normalizeIpForRateLimit(42), 42);
});

test('an empty string is returned unchanged', () => {
  assert.equal(normalizeIpForRateLimit(''), '');
});
