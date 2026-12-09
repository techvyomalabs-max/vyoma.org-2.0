// AUTH-01 (security correction, STEP 59D) — unit regression coverage for
// normalizeIpForRateLimit(). See ipNormalization.js's own header comment
// for the full rationale (IPv4-mapped-IPv6 collision + IPv6 /64 subnet
// grouping). Mirrors Backend/src/middleware/ipNormalization.test.js's own
// vectors, plus a drift-check confirming the two independent copies
// (Frontend has no shared lib directory with the Backend) never disagree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { normalizeIpForRateLimit } from './ipNormalization.js';

const require = createRequire(import.meta.url);

test('a plain IPv4 address is returned unchanged', () => {
  assert.equal(normalizeIpForRateLimit('203.0.113.9'), '203.0.113.9');
});

test('an IPv4-mapped IPv6 address is unwrapped to its equivalent plain IPv4 form', () => {
  assert.equal(normalizeIpForRateLimit('::ffff:203.0.113.9'), '203.0.113.9');
});

test('a plain IPv4 address and its IPv4-mapped IPv6 equivalent normalize to the identical value (same bucket)', () => {
  assert.equal(normalizeIpForRateLimit('198.51.100.42'), normalizeIpForRateLimit('::ffff:198.51.100.42'));
});

test('two native IPv6 addresses within the same /64 normalize to the identical value (same bucket)', () => {
  assert.equal(normalizeIpForRateLimit('2001:db8::1'), normalizeIpForRateLimit('2001:db8::2'));
});

test('two native IPv6 addresses in different /64 subnets normalize to different values (separate buckets)', () => {
  assert.notEqual(normalizeIpForRateLimit('2001:db8:abcd:1::1'), normalizeIpForRateLimit('2001:db8:abcd:2::1'));
});

test('two distinct plain IPv4 addresses never collapse to the same value', () => {
  assert.notEqual(normalizeIpForRateLimit('203.0.113.1'), normalizeIpForRateLimit('203.0.113.2'));
});

test('"::" at the very start, middle, or end of an address is expanded correctly', () => {
  assert.equal(normalizeIpForRateLimit('::1'), normalizeIpForRateLimit('0000:0000:0000:0000:0000:0000:0000:0001'));
  assert.equal(normalizeIpForRateLimit('2001:db8::'), normalizeIpForRateLimit('2001:0db8:0000:0000:0000:0000:0000:0000'));
});

test('an address with more than one "::" (never valid IPv6) is returned unchanged rather than mis-expanded', () => {
  assert.equal(normalizeIpForRateLimit('2001::db8::1'), '2001::db8::1');
});

test('a non-IP string, and null/undefined/non-string input, is returned unchanged without throwing', () => {
  assert.equal(normalizeIpForRateLimit('not-an-ip'), 'not-an-ip');
  assert.equal(normalizeIpForRateLimit(null), null);
  assert.equal(normalizeIpForRateLimit(undefined), undefined);
  assert.doesNotThrow(() => normalizeIpForRateLimit('not-an-ip'));
});

// --- Cross-runtime drift check -------------------------------------------
// Frontend and Backend each keep their own independent copy of this exact
// logic (no shared lib directory between the two deployable apps -- same
// established pattern as isValidMobileNumber, see
// CSRProjectsBoard.validation.test.mjs's own drift-check precedent). This
// extracts and actually RUNS the Backend's real source (never a
// hand-copied reimplementation) against the same vectors, proving the two
// copies agree.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendSource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'Backend', 'src', 'middleware', 'ipNormalization.js'),
  'utf8'
);

function loadBackendNormalize(source) {
  // Strip the one ESM import line and the one `export` keyword (a plain
  // Function constructor body is not a module -- neither is valid syntax
  // there), and re-supply node:net's isIP via the Function's own
  // parameter list instead. The rest of the file's real, unmodified body
  // is executed as-is -- never a hand-copied reimplementation.
  const bodyWithoutImport = source
    .replace(/^import \{ isIP \} from 'node:net';\r?\n/, '')
    .replace('export function normalizeIpForRateLimit', 'function normalizeIpForRateLimit');
  const factory = new Function('isIP', `${bodyWithoutImport}\nreturn normalizeIpForRateLimit;`);
  const { isIP } = require('node:net');
  return factory(isIP);
}
const backendNormalize = loadBackendNormalize(backendSource);

const DRIFT_CHECK_VECTORS = [
  '203.0.113.9',
  '::ffff:203.0.113.9',
  '2001:db8::1',
  '2001:db8::2',
  '2001:db8:abcd:1::1',
  '2001:db8:abcd:2::1',
  '::1',
  '2001:db8::',
  '2001::db8::1',
  'not-an-ip',
  '',
];

test('the Frontend and Backend independent normalizeIpForRateLimit implementations produce identical results for every shared vector (no drift between the two copies)', () => {
  for (const value of DRIFT_CHECK_VECTORS) {
    assert.equal(
      normalizeIpForRateLimit(value),
      backendNormalize(value),
      `Frontend/Backend disagree on "${value}"`
    );
  }
});
