// Task 7L — regression coverage for lib/documentLinks.js's downloadUrlFor(),
// now routed through the shared resolveApiBase() (lib/apiConfig.js) instead
// of its own independent copy of the same fallback expression.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const ORIGINAL_ENV = { NODE_ENV: process.env.NODE_ENV, NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL };

function setEnv(overrides) {
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeEach(() => setEnv(ORIGINAL_ENV));
afterEach(() => setEnv(ORIGINAL_ENV));

const { isPdfUrl, downloadUrlFor, isApprovedLocalDownloadUrl } = await import('./documentLinks.js');

test('isPdfUrl is unaffected by this task (unrelated, untouched logic)', () => {
  assert.equal(isPdfUrl('https://vyoma.org/doc.pdf'), true);
  assert.equal(isPdfUrl('https://vyoma.org/flipbook/index.html'), false);
});

// --- LINK-01: isApprovedLocalDownloadUrl() --------------------------------

const APPROVED_PATHS = [
  '/documents/registrations/fcra-registration.pdf',
  '/documents/registrations/fcra-renewal-2022.pdf',
  '/documents/registrations/80g-renewal.pdf',
  '/documents/registrations/12a-renewal.pdf',
  '/documents/registrations/ngo-darpan.pdf',
  '/documents/registrations/msme-registration.pdf',
  '/documents/registrations/certificate-of-incorporation.pdf',
  '/documents/registrations/csr-registration.pdf',
];

test('all eight approved compliance/registration PDF paths are eligible for a direct native download', () => {
  for (const path of APPROVED_PATHS) {
    assert.equal(isApprovedLocalDownloadUrl(path), true, path);
  }
});

test('an absolute https:// URL (every externally-hosted document on the site) is never approved', () => {
  assert.equal(isApprovedLocalDownloadUrl('https://vyoma.org/wp-content/uploads/2026/06/Annual-Report-FY25.pdf'), false);
});

test('an absolute http:// URL is never approved', () => {
  assert.equal(isApprovedLocalDownloadUrl('http://vyoma.org/wp-content/uploads/2026/06/Annual-Report-FY22.pdf'), false);
});

test('a protocol-relative URL (//cdn.example.com/...) is never approved', () => {
  assert.equal(isApprovedLocalDownloadUrl('//vyomalabs-lms.b-cdn.net/Slip_Sheet/index.html'), false);
});

// Security correction (LINK-01 review finding): a prior "starts with a
// single '/'" shape-check classified this as same-origin, but browsers
// normalize the backslash during navigation and resolve it to a
// *different* origin -- silently bypassing the Backend proxy's own
// validation. The exact allowlist has no such ambiguity.
test('a backslash-prefixed path that browsers would resolve to a different origin is never approved (confirmed bypass of the prior shape-check)', () => {
  assert.equal(isApprovedLocalDownloadUrl('/\\evil.com/x.pdf'), false);
  assert.equal(isApprovedLocalDownloadUrl('/\\evil.com/documents/registrations/fcra-registration.pdf'), false);
  assert.equal(isApprovedLocalDownloadUrl('\\/evil.com/x.pdf'), false);
  assert.equal(isApprovedLocalDownloadUrl('\\\\evil.com/x.pdf'), false);
});

test('path traversal and a near-miss prefix/suffix around an approved path are never approved', () => {
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/../../../etc/passwd'), false);
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/fcra-registration.pdf/../x.pdf'), false);
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/fcra-registration.pdfx'), false);
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/fcra-registration.PDF'), false);
});

test('percent-encoded path manipulation is never approved', () => {
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/%66cra-registration.pdf'), false);
  assert.equal(isApprovedLocalDownloadUrl('/%2e%2e/documents/registrations/fcra-registration.pdf'), false);
});

test('an approved path with an appended query string or fragment is never approved as-is', () => {
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/fcra-registration.pdf?x=1'), false);
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/fcra-registration.pdf#frag'), false);
});

test('control characters embedded in an otherwise-approved-looking path are never approved', () => {
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/fcra-registration.pdf\u0000'), false);
  assert.equal(isApprovedLocalDownloadUrl('/documents/registrations/\tfcra-registration.pdf'), false);
});

test('unsafe schemes are never approved (they never match an allowlisted path string)', () => {
  assert.equal(isApprovedLocalDownloadUrl('javascript:alert(1)'), false);
  assert.equal(isApprovedLocalDownloadUrl('data:text/html,hi'), false);
});

test('null/undefined/non-string input is never approved', () => {
  assert.equal(isApprovedLocalDownloadUrl(null), false);
  assert.equal(isApprovedLocalDownloadUrl(undefined), false);
  assert.equal(isApprovedLocalDownloadUrl(42), false);
});

test('development with no API URL configured: builds a same-origin-relative download URL (preserved intended static fallback)', () => {
  setEnv({ NODE_ENV: 'development', NEXT_PUBLIC_API_BASE_URL: undefined });
  assert.equal(downloadUrlFor('https://vyoma.org/doc.pdf'), '/api/v1/public/documents/download?url=https%3A%2F%2Fvyoma.org%2Fdoc.pdf');
});

test('production with missing API configuration: throws a clear error instead of silently building a broken relative link', () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: undefined });
  assert.throws(() => downloadUrlFor('https://vyoma.org/doc.pdf'), /NEXT_PUBLIC_API_BASE_URL/);
});

test('valid production API configuration: builds the download URL against the real configured API base', () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  assert.equal(downloadUrlFor('https://vyoma.org/doc.pdf'), 'https://api.vyoma.org/api/v1/public/documents/download?url=https%3A%2F%2Fvyoma.org%2Fdoc.pdf');
});
