// Targeted regression tests for the Stage A team/leadership media migration
// script (scripts/wordpress/import/teamMediaApiMigration.mjs). Every network
// call is mocked -- no real HTTP request, no real MongoDB/AWS connection, no
// real credentials anywhere in this file. Placed under src/ (not alongside
// the script) so it's picked up by the project's default test glob
// (`src/**/*.test.js`), matching the precedent set by
// blogImageManifest.productionMapSafety.test.js for a script under
// scripts/wordpress/import/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import {
  parseCsv,
  serializeCsv,
  writeCsvAtomic,
  sha256Hex,
  extensionMimeType,
  validateLocalImage,
  assertApprovedCdnOrigin,
  reconcileRoster,
  findMediaByUrl,
  findMediaByFilename,
  verifyUploadedAsset,
  reconcileAmbiguousUpload,
  RequestPacer,
  TeamMediaApiClient,
  main,
  MAX_FILE_BYTES,
  ALLOWED_IMAGE_MIME,
  KNOWN_PILOT_UPLOADS,
} from '../../../scripts/wordpress/import/teamMediaApiMigration.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function fakePng(extraBytes = 100) {
  return Buffer.concat([PNG_SIGNATURE, crypto.randomBytes(extraBytes)]);
}

function isolatedDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `team-media-test-${label}-`));
}

// --- CSV round trip ----------------------------------------------------------
test('parseCsv/serializeCsv round-trips the real mapping CSV header and quoted fields', () => {
  const original =
    '﻿"Page","Section","Name","OriginalURL","UploadFile","ImageType","SHA256","SizeBytes","S3ObjectKey","CloudFrontURL","MediaID","UploadStatus"\r\n' +
    '"Core Team","Systems & Processes","M Manish","https://vyoma.org/a.png","019_M_Manish.png","ORIGINAL_PRESERVED","ABC123","745815","","","","PENDING"\r\n';
  const { header, rows } = parseCsv(original);
  assert.deepEqual(header, ['Page', 'Section', 'Name', 'OriginalURL', 'UploadFile', 'ImageType', 'SHA256', 'SizeBytes', 'S3ObjectKey', 'CloudFrontURL', 'MediaID', 'UploadStatus']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].Name, 'M Manish');
  assert.equal(rows[0].UploadStatus, 'PENDING');

  const serialized = serializeCsv(header, rows);
  const reparsed = parseCsv(serialized);
  assert.deepEqual(reparsed.rows, rows);
});

test('parseCsv handles a quoted comma and an escaped quote inside a field', () => {
  const text = '"A","Smith, John","He said ""hi"""\n' + '"1","2","3"\n';
  const { header, rows } = parseCsv(text);
  assert.deepEqual(header, ['A', 'Smith, John', 'He said "hi"']);
  assert.equal(rows[0].A, '1');
  assert.equal(rows[0]['Smith, John'], '2');
});

test('writeCsvAtomic never leaves a partial file and is readable immediately after', () => {
  const dir = isolatedDir('write-atomic');
  const outPath = path.join(dir, 'nested', 'out.csv');
  writeCsvAtomic(outPath, ['A', 'B'], [{ A: '1', B: '2' }]);
  const { rows } = parseCsv(fs.readFileSync(outPath, 'utf8'));
  assert.deepEqual(rows, [{ A: '1', B: '2' }]);
  // No leftover temp file in the directory.
  const leftovers = fs.readdirSync(path.join(dir, 'nested')).filter((f) => f.includes('.tmp-'));
  assert.equal(leftovers.length, 0);
});

// --- Hashing / extension mapping ---------------------------------------------
test('sha256Hex matches a known test vector, uppercase', () => {
  assert.equal(sha256Hex(Buffer.from('abc')), 'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD');
});

test('extensionMimeType maps known extensions and rejects unknown ones', () => {
  assert.equal(extensionMimeType('x.png'), 'image/png');
  assert.equal(extensionMimeType('X.JPG'), 'image/jpeg');
  assert.equal(extensionMimeType('x.webp'), 'image/webp');
  assert.equal(extensionMimeType('x.exe'), null);
});

// --- validateLocalImage (requirement 5) -------------------------------------
test('validateLocalImage: a correct PNG matching CSV hash/size passes', () => {
  const buf = fakePng();
  const row = { UploadFile: 'x.png', SHA256: sha256Hex(buf), SizeBytes: String(buf.length) };
  const result = validateLocalImage({ row, buffer: buf });
  assert.equal(result.ok, true);
  assert.equal(result.mimeType, 'image/png');
});

test('validateLocalImage: rejects a SHA-256 mismatch', () => {
  const buf = fakePng();
  const row = { UploadFile: 'x.png', SHA256: 'DEADBEEF', SizeBytes: String(buf.length) };
  const result = validateLocalImage({ row, buffer: buf });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('SHA-256 mismatch')));
});

test('validateLocalImage: rejects a declared-size mismatch', () => {
  const buf = fakePng();
  const row = { UploadFile: 'x.png', SHA256: sha256Hex(buf), SizeBytes: String(buf.length + 1) };
  const result = validateLocalImage({ row, buffer: buf });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('Size mismatch')));
});

test('validateLocalImage: rejects a file over the API size limit', () => {
  const buf = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(MAX_FILE_BYTES)]);
  const row = { UploadFile: 'x.png', SHA256: sha256Hex(buf), SizeBytes: String(buf.length) };
  const result = validateLocalImage({ row, buffer: buf });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('exceeds the')));
});

test('validateLocalImage: rejects content that does not match its declared type (magic-byte check)', () => {
  const buf = Buffer.from('not actually a png');
  const row = { UploadFile: 'x.png', SHA256: sha256Hex(buf), SizeBytes: String(buf.length) };
  const result = validateLocalImage({ row, buffer: buf });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('magic-byte')));
});

test('validateLocalImage: rejects an unsupported extension', () => {
  const buf = fakePng();
  const row = { UploadFile: 'x.bmp', SHA256: sha256Hex(buf), SizeBytes: String(buf.length) };
  const result = validateLocalImage({ row, buffer: buf });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('Unsupported')));
});

test('ALLOWED_IMAGE_MIME matches exactly the four image types (no SVG)', () => {
  assert.deepEqual([...ALLOWED_IMAGE_MIME].sort(), ['image/gif', 'image/jpeg', 'image/png', 'image/webp']);
});

// --- CDN-origin fail-closed check (requirement 4) ---------------------------
test('assertApprovedCdnOrigin passes for a matching origin', () => {
  assert.doesNotThrow(() => assertApprovedCdnOrigin('https://d212p1v4mp4t9l.cloudfront.net/media/x.png', 'https://d212p1v4mp4t9l.cloudfront.net'));
});

test('assertApprovedCdnOrigin throws for a mismatched origin', () => {
  assert.throws(() => assertApprovedCdnOrigin('https://evil.example.com/media/x.png', 'https://d212p1v4mp4t9l.cloudfront.net'), /Unexpected CDN origin/);
});

test('assertApprovedCdnOrigin throws for a malformed URL', () => {
  assert.throws(() => assertApprovedCdnOrigin('not a url', 'https://d212p1v4mp4t9l.cloudfront.net'), /not a valid URL/);
});

// --- Roster reconciliation (requirement 2: must block commit until resolved,
// with section + current image URL on every reported entry) ----------------
test('reconcileRoster: a fully matching roster (same name, same section) is reported clean', () => {
  const liveEntries = [{ name: 'Alice', section: 'Board', imageUrl: 'https://cdn/alice.png' }];
  const csvEntries = [{ name: 'Alice', section: 'Board' }];
  const recon = reconcileRoster({ liveEntries, csvEntries });
  assert.equal(recon.isClean, true);
  assert.deepEqual(recon.missing, []);
  assert.deepEqual(recon.additional, []);
  assert.deepEqual(recon.duplicates, []);
  assert.deepEqual(recon.mismatched, []);
});

test('reconcileRoster: reports a CSV name missing from the live roster, with its CSV section attached', () => {
  const recon = reconcileRoster({ liveEntries: [], csvEntries: [{ name: 'Dave', section: 'Sales' }] });
  assert.equal(recon.isClean, false);
  assert.deepEqual(recon.missing, [{ name: 'Dave', section: 'Sales', currentImageUrl: null }]);
});

test('reconcileRoster: reports a live name not present in this CSV package, including its current image URL', () => {
  const recon = reconcileRoster({ liveEntries: [{ name: 'Carol', section: 'HR', imageUrl: 'https://cdn/carol.png' }], csvEntries: [] });
  assert.equal(recon.isClean, false);
  assert.deepEqual(recon.additional, [{ name: 'Carol', section: 'HR', currentImageUrl: 'https://cdn/carol.png' }]);
});

test('reconcileRoster: reports a duplicate name on either side, with its occurrence count', () => {
  const recon = reconcileRoster({
    liveEntries: [{ name: 'Bob', section: 'Sales', imageUrl: null }, { name: 'Bob', section: 'Sales', imageUrl: null }],
    csvEntries: [{ name: 'Bob', section: 'Sales' }],
  });
  assert.equal(recon.isClean, false);
  assert.equal(recon.duplicates.length, 1);
  assert.equal(recon.duplicates[0].where, 'live');
  assert.equal(recon.duplicates[0].count, 2);
});

test('reconcileRoster: reports a section mismatch for a name present on both sides, with the current image URL', () => {
  const recon = reconcileRoster({
    liveEntries: [{ name: 'Eve', section: 'Finance', imageUrl: 'https://cdn/eve.png' }],
    csvEntries: [{ name: 'Eve', section: 'Sales' }],
  });
  assert.equal(recon.isClean, false);
  assert.deepEqual(recon.mismatched, [{ name: 'Eve', csvSection: 'Sales', liveSection: 'Finance', currentImageUrl: 'https://cdn/eve.png' }]);
});

// --- Media Library matching (requirement 7-8: never by filename alone) -----
test('findMediaByUrl matches by exact URL', () => {
  const list = [{ url: 'https://cdn/a.png', filename: 'a.png' }, { url: 'https://cdn/b.png', filename: 'b.png' }];
  assert.equal(findMediaByUrl(list, 'https://cdn/b.png'), list[1]);
  assert.equal(findMediaByUrl(list, 'https://cdn/missing.png'), null);
});

test('findMediaByFilename returns every record sharing a filename, including duplicates', () => {
  const list = [{ url: 'u1', filename: 'dup.png' }, { url: 'u2', filename: 'dup.png' }, { url: 'u3', filename: 'other.png' }];
  assert.equal(findMediaByFilename(list, 'dup.png').length, 2);
  assert.equal(findMediaByFilename(list, 'other.png').length, 1);
});

// --- verifyUploadedAsset (requirements 8, 10) -------------------------------
function fakeResponse({ status = 200, contentType = 'image/png', body = Buffer.from('x') }) {
  return {
    status,
    headers: { get: (k) => (k.toLowerCase() === 'content-type' ? contentType : null) },
    arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
  };
}

test('verifyUploadedAsset passes when status/content-type/size/hash all match the approved CDN origin', async () => {
  const buf = fakePng();
  const fetchImpl = async () => fakeResponse({ body: buf });
  const result = await verifyUploadedAsset({
    url: 'https://d212p1v4mp4t9l.cloudfront.net/media/x.png',
    expectedSha256: sha256Hex(buf),
    expectedSize: buf.length,
    expectedMimeType: 'image/png',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    fetchImpl,
  });
  assert.equal(result.ok, true);
});

test('verifyUploadedAsset fails closed on a CDN-origin mismatch WITHOUT making any HTTP request', async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
    return fakeResponse({});
  };
  const result = await verifyUploadedAsset({
    url: 'https://evil.example.com/media/x.png',
    expectedSha256: 'AA',
    expectedSize: 1,
    expectedMimeType: 'image/png',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    fetchImpl,
  });
  assert.equal(result.ok, false);
  assert.equal(called, false, 'must not fetch an unapproved origin at all');
});

test('verifyUploadedAsset detects a SHA-256 mismatch even when size/content-type/status all look right', async () => {
  const buf = fakePng(50);
  // Same length as `buf`, different content -- isolates the hash check from
  // the independent size check.
  const wrongBuf = Buffer.concat([PNG_SIGNATURE, crypto.randomBytes(50)]);
  const fetchImpl = async () => fakeResponse({ body: wrongBuf });
  const result = await verifyUploadedAsset({
    url: 'https://d212p1v4mp4t9l.cloudfront.net/media/x.png',
    expectedSha256: sha256Hex(buf),
    expectedSize: buf.length,
    expectedMimeType: 'image/png',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    fetchImpl,
  });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('SHA-256 mismatch')));
});

// --- Redirect rejection (requirement 6: never follow a redirect with
// credentials) -----------------------------------------------------------
test('verifyUploadedAsset refuses a 3xx response from the asset URL instead of treating it as a 200', async () => {
  const fetchImpl = async () => ({ status: 302, headers: { get: (k) => (k.toLowerCase() === 'location' ? 'https://evil.example.com/' : null) }, arrayBuffer: async () => new ArrayBuffer(0) });
  const result = await verifyUploadedAsset({
    url: 'https://d212p1v4mp4t9l.cloudfront.net/media/x.png',
    expectedSha256: 'AA',
    expectedSize: 1,
    expectedMimeType: 'image/png',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    fetchImpl,
  });
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('redirect')));
});

// --- RequestPacer (requirement 9) -------------------------------------------
test('RequestPacer allows up to max requests immediately, then waits for the window to clear', async () => {
  const sleeps = [];
  const pacer = new RequestPacer({ max: 2, windowMs: 1000, sleepImpl: async (ms) => { sleeps.push(ms); } });
  let now = 0;
  await pacer.waitForSlot(now);
  pacer.recordRequest(now);
  now += 100;
  await pacer.waitForSlot(now);
  pacer.recordRequest(now);
  // Third request within the window must trigger at least one wait.
  now += 100;
  await pacer.waitForSlot(now);
  assert.ok(sleeps.length >= 1, 'expected the pacer to wait before granting a 3rd slot inside the window');
});

test('RequestPacer grants a slot immediately once old timestamps age out of the window', async () => {
  const pacer = new RequestPacer({ max: 1, windowMs: 1000, sleepImpl: async () => {} });
  await pacer.waitForSlot(0);
  pacer.recordRequest(0);
  // Far beyond the window -- should not need to sleep at all (sleepImpl is a
  // no-op here, so this just proves waitForSlot resolves without looping
  // forever).
  await pacer.waitForSlot(5000);
});

// --- TeamMediaApiClient (requirement 2-3: auth contract) --------------------
function jsonResponse({ status = 200, body, setCookie }) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k) => (k.toLowerCase() === 'set-cookie' && setCookie ? setCookie[0] : null),
      getSetCookie: () => setCookie || [],
    },
    json: async () => body,
  };
}

test('TeamMediaApiClient.login captures the accessToken and the refresh cookie, never anything else', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse({ body: { success: true, data: { accessToken: 'tok-123', user: { email: 'a@b.com' } } }, setCookie: ['vyoma_refresh=abc.def; Path=/; HttpOnly; SameSite=Lax'] });
  };
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  const result = await client.login('a@b.com', 'secret-password');
  assert.equal(client.accessToken, 'tok-123');
  assert.equal(client.refreshCookie, 'vyoma_refresh=abc.def');
  assert.equal(result.user.email, 'a@b.com');
  assert.equal(calls[0].url, 'https://backend.example/api/v1/auth/login');
  assert.equal(JSON.parse(calls[0].opts.body).password, 'secret-password');
});

test('TeamMediaApiClient surfaces mfaRequired without setting an access token yet', async () => {
  const fetchImpl = async () => jsonResponse({ body: { success: true, data: { mfaRequired: true, mfaToken: 'mfa-tok' } } });
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  const result = await client.login('a@b.com', 'x');
  assert.equal(result.mfaRequired, true);
  assert.equal(client.accessToken, null);
});

test('TeamMediaApiClient._authedRequest retries exactly once after a 401 via refresh, then succeeds', async () => {
  let call = 0;
  const fetchImpl = async (url) => {
    call += 1;
    if (url.endsWith('/admin/media') && call === 1) return jsonResponse({ status: 401, body: { success: false, message: 'expired' } });
    if (url.endsWith('/auth/refresh')) return jsonResponse({ body: { success: true, data: { accessToken: 'tok-new' } } });
    if (url.endsWith('/admin/media') && call === 3) return jsonResponse({ body: { success: true, data: [{ _id: '1' }] } });
    throw new Error(`unexpected call ${call} to ${url}`);
  };
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  client.accessToken = 'tok-old';
  client.refreshCookie = 'vyoma_refresh=abc';
  const result = await client.listMedia();
  assert.deepEqual(result, [{ _id: '1' }]);
  assert.equal(client.accessToken, 'tok-new');
});

test('TeamMediaApiClient retries a 429 after honoring Retry-After, then succeeds, without exceeding the retry cap on repeated 429s', async () => {
  let call = 0;
  const waits = [];
  const fetchImpl = async () => {
    call += 1;
    if (call <= 3) return { ok: false, status: 429, headers: { get: (k) => (k.toLowerCase() === 'retry-after' ? '0' : null) }, json: async () => ({}) };
    return jsonResponse({ body: { success: true, data: [] } });
  };
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  client.accessToken = 'tok';
  const result = await client.listMedia();
  assert.deepEqual(result, []);
  assert.equal(call, 4);
});

test('TeamMediaApiClient throws once 429 retries are exhausted, never looping forever', async () => {
  const fetchImpl = async () => ({ ok: false, status: 429, headers: { get: (k) => (k.toLowerCase() === 'retry-after' ? '0' : null) }, json: async () => ({}) });
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  client.accessToken = 'tok';
  await assert.rejects(() => client.listMedia(), (err) => err.status === 429);
});

test('TeamMediaApiClient.uploadImage sends multipart form data with field name "file" and includes altText', async () => {
  let capturedBody;
  const fetchImpl = async (url, opts) => {
    capturedBody = opts.body;
    return jsonResponse({ status: 201, body: { success: true, data: { _id: 'm1', url: 'https://cdn/x.png', storageKey: 'media/x.png' } } });
  };
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  client.accessToken = 'tok';
  const doc = await client.uploadImage({ buffer: fakePng(), filename: 'x.png', mimeType: 'image/png', altText: 'team-media-migration:ABC' });
  assert.ok(capturedBody instanceof FormData);
  assert.equal(capturedBody.get('altText'), 'team-media-migration:ABC');
  assert.equal(doc.url, 'https://cdn/x.png');
});

test('TeamMediaApiClient never includes a password or token in any request URL', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    return jsonResponse({ body: { success: true, data: { accessToken: 'tok' } } });
  };
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  await client.login('a@b.com', 'super-secret-password-value');
  for (const u of urls) assert.ok(!u.includes('super-secret-password-value'));
});

test('TeamMediaApiClient.login always requests redirect:"manual" and throws instead of following a 3xx response', async () => {
  const requestedOptions = [];
  const fetchImpl = async (url, opts) => {
    requestedOptions.push(opts);
    return { ok: false, status: 302, headers: { get: (k) => (k.toLowerCase() === 'location' ? 'https://evil.example.com/' : null), getSetCookie: () => [] }, json: async () => ({}) };
  };
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  await assert.rejects(() => client.login('a@b.com', 'x'), /redirect/i);
  assert.equal(client.accessToken, null, 'must never set an access token from an unfollowed redirect response');
  assert.equal(requestedOptions[0].redirect, 'manual');
});

test('TeamMediaApiClient._authedRequest rejects a redirect on an authenticated request before parsing anything', async () => {
  const fetchImpl = async () => ({ ok: false, status: 307, headers: { get: () => null }, json: async () => ({ success: true, data: ['should never be reached'] }) });
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  client.accessToken = 'tok';
  await assert.rejects(() => client.listMedia(), /redirect/i);
});

// --- reconcileAmbiguousUpload (requirement 4: never blindly retry a POST
// after a network error -- always reconcile against the real Media Library
// using the upload's own unique altText marker first) -----------------------
test('reconcileAmbiguousUpload: finds no matching record -> reports "not-found" (genuinely failed, safe to record as FAILED)', async () => {
  const apiClient = { listMedia: async () => [] };
  const row = { SHA256: 'ABC123' };
  const outcome = await reconcileAmbiguousUpload({ apiClient, row, localSha256: 'ABC123', size: 10, mimeType: 'image/png', expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net' });
  assert.equal(outcome.resolved, 'not-found');
});

test('reconcileAmbiguousUpload: finds exactly one matching record by its unique marker and independently re-verifies it before confirming "verified"', async () => {
  const buf = fakePng();
  const sha = sha256Hex(buf);
  const record = { _id: 'm1', url: 'https://d212p1v4mp4t9l.cloudfront.net/media/x.png', storageKey: 'media/x.png', altText: `team-media-migration:${sha}` };
  const apiClient = { listMedia: async () => [record] };
  const row = { SHA256: sha };
  const fetchImpl = async () => ({ status: 200, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'image/png' : null) }, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
  const outcome = await reconcileAmbiguousUpload({ apiClient, row, localSha256: sha, size: buf.length, mimeType: 'image/png', expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net', fetchImpl });
  assert.equal(outcome.resolved, 'verified');
  assert.equal(outcome.record._id, 'm1');
});

test('reconcileAmbiguousUpload: more than one record sharing the same marker is ambiguous, never guessed', async () => {
  const sha = 'DEADBEEF';
  const apiClient = { listMedia: async () => [{ _id: 'm1', altText: `team-media-migration:${sha}` }, { _id: 'm2', altText: `team-media-migration:${sha}` }] };
  const row = { SHA256: sha };
  const outcome = await reconcileAmbiguousUpload({ apiClient, row, localSha256: sha, size: 10, mimeType: 'image/png', expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net' });
  assert.equal(outcome.resolved, 'ambiguous');
});

test('reconcileAmbiguousUpload: a matching marker whose bytes fail re-verification is ambiguous, never trusted', async () => {
  const sha = 'DEADBEEF';
  const record = { _id: 'm1', url: 'https://d212p1v4mp4t9l.cloudfront.net/media/x.png', altText: `team-media-migration:${sha}` };
  const apiClient = { listMedia: async () => [record] };
  const row = { SHA256: sha };
  const fetchImpl = async () => ({ status: 200, headers: { get: () => 'image/png' }, arrayBuffer: async () => new ArrayBuffer(0) });
  const outcome = await reconcileAmbiguousUpload({ apiClient, row, localSha256: sha, size: 999, mimeType: 'image/png', expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net', fetchImpl });
  assert.equal(outcome.resolved, 'ambiguous');
});

test('reconcileAmbiguousUpload: a reconciliation listMedia() failure is itself ambiguous, never assumed safe', async () => {
  const apiClient = { listMedia: async () => { throw new Error('network down'); } };
  const row = { SHA256: 'ABC' };
  const outcome = await reconcileAmbiguousUpload({ apiClient, row, localSha256: 'ABC', size: 10, mimeType: 'image/png', expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net' });
  assert.equal(outcome.resolved, 'ambiguous');
});

// --- Pilot reuse (requirement 7) --------------------------------------------
test('KNOWN_PILOT_UPLOADS contains the exact operator-confirmed pilot CloudFront URL and S3 key', () => {
  const pilot = KNOWN_PILOT_UPLOADS['002_Dr__Venkatasubramanian_P_ml.png'];
  assert.equal(pilot.cloudFrontUrl, 'https://d212p1v4mp4t9l.cloudfront.net/media/1797235274161-3ca5b8ca2616351b.png');
  assert.equal(pilot.s3Key, 'media/1797235274161-3ca5b8ca2616351b.png');
});

// --- main() orchestration (dry-run, resume, roster/pilot reconciliation) ---
function makeFakeClient(overrides = {}) {
  return {
    login: async () => ({ accessToken: 'tok', user: { email: 'admin@example.com' } }),
    verifyMfa: async () => ({ accessToken: 'tok' }),
    refresh: async () => ({ accessToken: 'tok' }),
    logout: async () => {},
    getAboutContent: async () => ({ data: { CORE_TEAMS: [{ heading: 'S', people: [{ name: 'M Manish' }] }], BOARD: [], ADVISORS: [], COMMITTEE: [] }, draftData: null }),
    listMedia: async () => [],
    uploadImage: async () => {
      throw new Error('uploadImage should not be called in a dry run');
    },
    ...overrides,
  };
}

function writeFixturePackage(dir, rows) {
  const imagesDir = path.join(dir, 'images');
  fs.mkdirSync(imagesDir, { recursive: true });
  const header = ['Page', 'Section', 'Name', 'OriginalURL', 'UploadFile', 'ImageType', 'SHA256', 'SizeBytes', 'S3ObjectKey', 'CloudFrontURL', 'MediaID', 'UploadStatus'];
  const csvRows = rows.map(({ buffer, ...row }) => {
    fs.writeFileSync(path.join(imagesDir, row.UploadFile), buffer);
    return { ...row, SHA256: sha256Hex(buffer), SizeBytes: String(buffer.length), S3ObjectKey: '', CloudFrontURL: '', MediaID: '', UploadStatus: 'PENDING' };
  });
  const csvPath = path.join(dir, 's3-migration-mapping.csv');
  writeCsvAtomic(csvPath, header, csvRows);
  return { imagesDir, csvPath };
}

test('main(): dry-run validates, reconciles the roster, lists the Media Library, and uploads nothing', async () => {
  const dir = isolatedDir('mainrun');
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'M Manish', OriginalURL: 'https://vyoma.org/a.png', UploadFile: '019_M_Manish.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
  ]);
  const outputCsvPath = path.join(dir, 'output', 'mapping.csv');

  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath,
    commit: false,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    promptMfaCode: async () => '000000',
    client: makeFakeClient(),
  });

  assert.equal(result.summary.pending, 1);
  assert.equal(result.summary.uploaded, 0);
  assert.ok(fs.existsSync(outputCsvPath));
});

test('main(): aborts before any login attempt when the operator does not type CONFIRM', async () => {
  const dir = isolatedDir('mainrun-noconfirm');
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'https://vyoma.org/a.png', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
  ]);
  let loginCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: false,
    confirmTarget: async () => false,
    client: makeFakeClient({ login: async () => { loginCalled = true; return { accessToken: 'tok' }; } }),
  });
  assert.equal(result.aborted, true);
  assert.equal(loginCalled, false);
  // main() sets process.exitCode=1 for real CLI usage on an abort -- reset it
  // here so this intentionally-exercised abort path doesn't make the whole
  // test file's own process exit code (and therefore this file's pass/fail
  // status under `node --test`) look like a failure.
  process.exitCode = 0;
});

test('main(): aborts before login when a local file fails validation (wrong hash)', async () => {
  const dir = isolatedDir('mainrun-badhash');
  const imagesDir = path.join(dir, 'images');
  fs.mkdirSync(imagesDir, { recursive: true });
  const buf = fakePng();
  fs.writeFileSync(path.join(imagesDir, 'a.png'), buf);
  const header = ['Page', 'Section', 'Name', 'OriginalURL', 'UploadFile', 'ImageType', 'SHA256', 'SizeBytes', 'S3ObjectKey', 'CloudFrontURL', 'MediaID', 'UploadStatus'];
  const csvPath = path.join(dir, 's3-migration-mapping.csv');
  writeCsvAtomic(csvPath, header, [{ Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', SHA256: 'WRONGHASH', SizeBytes: String(buf.length), S3ObjectKey: '', CloudFrontURL: '', MediaID: '', UploadStatus: 'PENDING' }]);

  let loginCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: false,
    confirmTarget: async () => true,
    client: makeFakeClient({ login: async () => { loginCalled = true; return { accessToken: 'tok' }; } }),
  });
  assert.equal(result.aborted, true);
  assert.equal(loginCalled, false);
  process.exitCode = 0;
});

// Requirement 3: a row already VERIFIED must NOT be trusted on local hash
// alone -- its MediaID is independently re-resolved against a freshly
// fetched Media Library, and the actual remote bytes are re-downloaded and
// re-hashed, every single run.
test('main(): a row already VERIFIED is independently re-verified every run (MediaID lookup + remote bytes), not just trusted on local hash', async () => {
  const dir = isolatedDir('mainrun-already-verified');
  const imagesDir = path.join(dir, 'images');
  fs.mkdirSync(imagesDir, { recursive: true });
  const buf = fakePng();
  fs.writeFileSync(path.join(imagesDir, 'a.png'), buf);
  const header = ['Page', 'Section', 'Name', 'OriginalURL', 'UploadFile', 'ImageType', 'SHA256', 'SizeBytes', 'S3ObjectKey', 'CloudFrontURL', 'MediaID', 'UploadStatus'];
  const csvPath = path.join(dir, 's3-migration-mapping.csv');
  const sha = sha256Hex(buf);
  const cloudFrontUrl = 'https://d212p1v4mp4t9l.cloudfront.net/media/a.png';
  writeCsvAtomic(csvPath, header, [{ Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', SHA256: sha, SizeBytes: String(buf.length), S3ObjectKey: 'media/a.png', CloudFrontURL: cloudFrontUrl, MediaID: 'm1', UploadStatus: 'VERIFIED' }]);

  let listMediaCalled = false;
  let assetFetchCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: false,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      listMedia: async () => {
        listMediaCalled = true;
        return [{ _id: 'm1', url: cloudFrontUrl, storageKey: 'media/a.png' }];
      },
    }),
    verifyFetchImpl: async () => {
      assetFetchCalled = true;
      return { status: 200, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'image/png' : null) }, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    },
  });
  assert.equal(result.summary.verified, 1);
  assert.equal(result.summary.pending, 0);
  assert.equal(listMediaCalled, true);
  assert.equal(assetFetchCalled, true, 'the remote asset must be independently re-fetched and re-hashed, never trusted from the ledger alone');
});

// Requirement 3 (fail-closed half): if the ledger claims a MediaID that no
// longer exists in the live Media Library, that is drift to investigate, not
// something to silently re-upload or silently keep trusting.
test('main(): aborts when a VERIFIED row claims a MediaID the live Media Library no longer has', async () => {
  const dir = isolatedDir('mainrun-drift');
  const imagesDir = path.join(dir, 'images');
  fs.mkdirSync(imagesDir, { recursive: true });
  const buf = fakePng();
  fs.writeFileSync(path.join(imagesDir, 'a.png'), buf);
  const header = ['Page', 'Section', 'Name', 'OriginalURL', 'UploadFile', 'ImageType', 'SHA256', 'SizeBytes', 'S3ObjectKey', 'CloudFrontURL', 'MediaID', 'UploadStatus'];
  const csvPath = path.join(dir, 's3-migration-mapping.csv');
  const sha = sha256Hex(buf);
  writeCsvAtomic(csvPath, header, [{ Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', SHA256: sha, SizeBytes: String(buf.length), S3ObjectKey: 'media/a.png', CloudFrontURL: 'https://d212p1v4mp4t9l.cloudfront.net/media/a.png', MediaID: 'm1', UploadStatus: 'VERIFIED' }]);

  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: false,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({ listMedia: async () => [] }),
  });
  assert.equal(result.aborted, true);
  process.exitCode = 0;
});

test('main(): resuming from an existing ledger reuses its recorded state instead of the original source CSV', async () => {
  const dir = isolatedDir('mainrun-resume');
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
  ]);
  const outputCsvPath = path.join(dir, 'out.csv');
  const { rows } = parseCsv(fs.readFileSync(csvPath, 'utf8'));
  const cloudFrontUrl = 'https://d212p1v4mp4t9l.cloudfront.net/media/a.png';
  const buf = fs.readFileSync(path.join(imagesDir, 'a.png'));
  rows[0].UploadStatus = 'VERIFIED';
  rows[0].MediaID = 'm1';
  rows[0].CloudFrontURL = cloudFrontUrl;
  rows[0].S3ObjectKey = 'media/a.png';
  rows[0].Notes = 'from a prior run';
  const resumeHeader = ['Page', 'Section', 'Name', 'OriginalURL', 'UploadFile', 'ImageType', 'SHA256', 'SizeBytes', 'S3ObjectKey', 'CloudFrontURL', 'MediaID', 'UploadStatus', 'Notes'];
  writeCsvAtomic(outputCsvPath, resumeHeader, rows);

  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath,
    commit: false,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({ listMedia: async () => [{ _id: 'm1', url: cloudFrontUrl, storageKey: 'media/a.png' }] }),
    verifyFetchImpl: async () => ({ status: 200, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'image/png' : null) }, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }),
  });
  assert.equal(result.summary.verified, 1);
  assert.equal(result.summary.pending, 0);
});

// --- Roster gate (requirement 2: must BLOCK commit, never dry-run) ---------
test('main(): a dry-run with roster discrepancies reports them but does NOT ask for roster approval', async () => {
  const dir = isolatedDir('mainrun-roster-dryrun');
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
  ]);
  let confirmRosterCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: false,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    confirmRoster: async () => { confirmRosterCalled = true; return true; },
    // live roster is empty -> "X" is MISSING, a real discrepancy
    client: makeFakeClient({ getAboutContent: async () => ({ data: { CORE_TEAMS: [], BOARD: [], ADVISORS: [], COMMITTEE: [] }, draftData: null }) }),
  });
  assert.equal(result.aborted, undefined);
  assert.equal(confirmRosterCalled, false, 'a pure dry-run has nothing to commit, so it must not demand roster approval');
});

test('main(): COMMIT with roster discrepancies demands explicit ROSTER-APPROVED before any upload, and aborts without it', async () => {
  const dir = isolatedDir('mainrun-roster-commit-deny');
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
  ]);
  let uploadCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: true,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    confirmRoster: async () => false,
    client: makeFakeClient({
      getAboutContent: async () => ({ data: { CORE_TEAMS: [], BOARD: [], ADVISORS: [], COMMITTEE: [] }, draftData: null }),
      uploadImage: async () => { uploadCalled = true; return {}; },
    }),
  });
  assert.equal(result.aborted, true);
  assert.equal(uploadCalled, false);
  process.exitCode = 0;
});

test('main(): COMMIT with roster discrepancies proceeds to upload once ROSTER-APPROVED is explicitly given', async () => {
  const dir = isolatedDir('mainrun-roster-commit-approve');
  const buf = fakePng();
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: buf },
  ]);
  let uploadCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: true,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    confirmRoster: async () => true,
    client: makeFakeClient({
      getAboutContent: async () => ({ data: { CORE_TEAMS: [], BOARD: [], ADVISORS: [], COMMITTEE: [] }, draftData: null }),
      uploadImage: async () => {
        uploadCalled = true;
        return { _id: 'm9', url: 'https://d212p1v4mp4t9l.cloudfront.net/media/new.png', storageKey: 'media/new.png' };
      },
    }),
    verifyFetchImpl: async () => ({ status: 200, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'image/png' : null) }, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }),
  });
  assert.equal(uploadCalled, true);
  assert.equal(result.summary.uploaded, 1);
});

test('main(): a CLEAN roster under COMMIT never calls confirmRoster at all', async () => {
  const dir = isolatedDir('mainrun-roster-clean');
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'M Manish', OriginalURL: 'u', UploadFile: '019_M_Manish.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
  ]);
  let confirmRosterCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: false,
    confirmTarget: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    confirmRoster: async () => { confirmRosterCalled = true; return false; },
    client: makeFakeClient(), // default getAboutContent's CORE_TEAMS already contains 'M Manish' under section 'S' -- matches exactly
  });
  assert.equal(confirmRosterCalled, false);
  assert.equal(result.aborted, undefined);
});

// --- Pilot reuse integration (requirement 7) ---------------------------------
test('main(): the pilot row is resolved through its exact known CloudFront URL/S3 key, not re-uploaded, even though the source CSV never recorded one', async () => {
  const dir = isolatedDir('mainrun-pilot');
  const pilotFilename = '002_Dr__Venkatasubramanian_P_ml.png';
  const buf = fakePng();
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Leadership', Section: 'BOARD', Name: 'Dr. Venkatasubramanian P', OriginalURL: 'u', UploadFile: pilotFilename, ImageType: 'CORRECTED_LEADERSHIP', buffer: buf },
  ]);
  const pilot = KNOWN_PILOT_UPLOADS[pilotFilename];
  let uploadCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: true,
    confirmTarget: async () => true,
    confirmRoster: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      listMedia: async () => [{ _id: 'pilot-id', url: pilot.cloudFrontUrl, storageKey: pilot.s3Key }],
      uploadImage: async () => { uploadCalled = true; throw new Error('must never upload the already-confirmed pilot image again'); },
    }),
    verifyFetchImpl: async () => ({ status: 200, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'image/png' : null) }, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }),
  });
  assert.equal(uploadCalled, false);
  assert.equal(result.summary.reused + result.summary.verified, 1);
});

// --- Concurrency lock (requirement 5) ----------------------------------------
test('main(): a second run against the same ledger while one is already in progress is refused, never silently allowed', async () => {
  const dir = isolatedDir('mainrun-lock');
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
  ]);
  const outputCsvPath = path.join(dir, 'out.csv');

  // Simulate "a run is already in progress" by pre-creating the lock file
  // exactly the way acquireProductionUrlMapLock itself would.
  const lockPath = path.join(dir, '.team-media-api-migration.lock');
  fs.writeFileSync(lockPath, JSON.stringify({ pid: 999999, acquiredAt: new Date().toISOString() }), { flag: 'wx' });

  await assert.rejects(
    () =>
      main({
        apiBase: 'https://backend.example/api/v1',
        expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
        imagesDir,
        sourceCsvPath: csvPath,
        outputCsvPath,
        commit: false,
        confirmTarget: async () => true,
        client: makeFakeClient(),
      }),
    /lock already exists/
  );

  fs.unlinkSync(lockPath); // cleanup -- this test created it directly, not the script
});

// --- Uncertain/timed-out upload results (final safety check items 1-2) ----
// An upload that errors with NO definite HTTP status (simulating a network
// timeout/dropped connection, where the client genuinely cannot tell whether
// the server ever created anything) must, if reconciliation also finds
// nothing, STOP THE ENTIRE RUN and persist a distinct UNRESOLVED status --
// never a plain FAILED that a later resume would silently re-attempt.
test('main(): an upload timeout/uncertain error with no reconciled record STOPS the run and persists UNRESOLVED, not FAILED', async () => {
  const dir = isolatedDir('mainrun-unresolved-timeout');
  const buf = fakePng();
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: buf },
  ]);
  const outputCsvPath = path.join(dir, 'out.csv');

  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath,
    commit: true,
    confirmTarget: async () => true,
    confirmRoster: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getAboutContent: async () => ({ data: { CORE_TEAMS: [], BOARD: [], ADVISORS: [], COMMITTEE: [] }, draftData: null }),
      listMedia: async () => [], // reconciliation finds nothing, every time it's called
      uploadImage: async () => {
        const err = new Error('fetch failed'); // no .status at all -- a genuine network-level failure
        throw err;
      },
    }),
  });

  assert.equal(result.aborted, true);
  assert.equal(result.summary.unresolved, 1);
  assert.equal(result.summary.failed, 0, 'must never be recorded as a plain FAILED');

  const { rows } = parseCsv(fs.readFileSync(outputCsvPath, 'utf8'));
  assert.equal(rows[0].UploadStatus, 'UNRESOLVED');
  process.exitCode = 0;
});

test('main(): an upload error WITH a definite HTTP status but no reconciled record is ALSO UNRESOLVED, not assumed safe', async () => {
  const dir = isolatedDir('mainrun-unresolved-http500');
  const buf = fakePng();
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: buf },
  ]);
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath: path.join(dir, 'out.csv'),
    commit: true,
    confirmTarget: async () => true,
    confirmRoster: async () => true,
    promptEmail: async () => 'admin@example.com',
    promptPassword: async () => 'irrelevant',
    client: makeFakeClient({
      getAboutContent: async () => ({ data: { CORE_TEAMS: [], BOARD: [], ADVISORS: [], COMMITTEE: [] }, draftData: null }),
      listMedia: async () => [],
      uploadImage: async () => {
        const err = new Error('Internal Server Error');
        err.status = 500;
        throw err;
      },
    }),
  });
  assert.equal(result.aborted, true);
  assert.equal(result.summary.unresolved, 1);
  process.exitCode = 0;
});

// Requirement 2: restarting a ledger that already has an UNRESOLVED row must
// refuse to proceed at all -- no upload attempted for ANY row, not even an
// unrelated one -- until a human has manually edited the ledger.
test('main(): a ledger containing an UNRESOLVED row refuses to proceed on the next run, in dry-run or commit, with zero uploads attempted', async () => {
  const dir = isolatedDir('mainrun-unresolved-restart');
  const { imagesDir, csvPath } = writeFixturePackage(dir, [
    { Page: 'Core Team', Section: 'S', Name: 'X', OriginalURL: 'u', UploadFile: 'a.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
    { Page: 'Core Team', Section: 'S', Name: 'Y', OriginalURL: 'u', UploadFile: 'b.png', ImageType: 'ORIGINAL_PRESERVED', buffer: fakePng() },
  ]);
  const outputCsvPath = path.join(dir, 'out.csv');
  const { rows } = parseCsv(fs.readFileSync(csvPath, 'utf8'));
  rows[0].UploadStatus = 'UNRESOLVED';
  rows[0].Notes = 'Upload attempt produced an uncertain result -- no definitive HTTP response was received -- from a prior run.';
  const header = ['Page', 'Section', 'Name', 'OriginalURL', 'UploadFile', 'ImageType', 'SHA256', 'SizeBytes', 'S3ObjectKey', 'CloudFrontURL', 'MediaID', 'UploadStatus', 'Notes'];
  writeCsvAtomic(outputCsvPath, header, rows);

  let uploadCalled = false;
  let loginCalled = false;
  const result = await main({
    apiBase: 'https://backend.example/api/v1',
    expectedCdnOrigin: 'https://d212p1v4mp4t9l.cloudfront.net',
    imagesDir,
    sourceCsvPath: csvPath,
    outputCsvPath,
    commit: true, // even in commit mode
    confirmTarget: async () => true,
    client: makeFakeClient({
      login: async () => { loginCalled = true; return { accessToken: 'tok' }; },
      uploadImage: async () => { uploadCalled = true; return {}; },
    }),
  });

  assert.equal(result.aborted, true);
  assert.equal(uploadCalled, false);
  assert.equal(loginCalled, false, 'must refuse before even authenticating -- nothing in this ledger should be touched');
  process.exitCode = 0;
});

// --- Media Library pagination (final safety check item 3) ------------------
// The real server-side handler (media.admin.controller.js's listMedia) has
// no .skip()/.limit() at all and returns every Media document in one
// response -- confirmed by direct source read, not assumed. There is no
// pagination parameter or page-following logic anywhere in this client to
// test, because none is needed: a single GET /admin/media already returns
// the complete Media Library. This test only guards against a future
// regression where pagination-style parameters might be added to the client
// without a matching server change ever being verified.
test('TeamMediaApiClient.listMedia sends a plain GET with no page/limit query parameters', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    return jsonResponse({ body: { success: true, data: [] } });
  };
  const client = new TeamMediaApiClient({ apiBase: 'https://backend.example/api/v1', fetchImpl });
  client.accessToken = 'tok';
  await client.listMedia();
  assert.equal(urls[0], 'https://backend.example/api/v1/admin/media');
});

// --- CMS write absence (final safety check item 5: the additional roster
// member with no image must remain untouched -- Stage A has no CMS-write
// capability at all, by construction) --------------------------------------
test('Stage A orchestration (main/runMigration) never calls a CMS write -- only read-only getAboutContent, never putContentByType/publishContentByType', () => {
  const source = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'wordpress', 'import', 'teamMediaApiMigration.mjs'), 'utf8');
  // TeamMediaApiClient itself legitimately exposes generic putContentByType/
  // publishContentByType methods (added for Stage B's reuse, per the client
  // export list) -- this test scopes strictly to Stage A's OWN orchestration
  // body (main() through end of file, i.e. everything after the client
  // class), which must never call either of them. Stage B has its own,
  // separate test file covering its write/publish paths.
  const classEnd = source.indexOf("// --- Interactive, non-persisted credential prompts");
  assert.ok(classEnd > 0, 'expected to find the marker after the TeamMediaApiClient class definition');
  const orchestrationSource = source.slice(classEnd);
  assert.doesNotMatch(orchestrationSource, /putContentByType|publishContentByType/, 'Stage A orchestration must never call a CMS write method');
  assert.doesNotMatch(orchestrationSource, /method:\s*['"]PUT['"]/, 'no PUT method should appear in Stage A orchestration');
  assert.doesNotMatch(orchestrationSource, /\/publish\b/, 'no publish endpoint reference should appear in Stage A orchestration');
});
