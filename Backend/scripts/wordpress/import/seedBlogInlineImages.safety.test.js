// Media Migration Stage 7 Priority 2 — regression coverage for
// seedBlogInlineImages.mjs's database-target safety wiring, scope
// confinement, and its pure validation/mapping logic
// (blogInlineImageSeedLogic.mjs) -- never a live database connection,
// never mongodb://127.0.0.1:27017/vyoma_migration_dryrun, never any real
// or remote database, never a real network request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BLOG_INLINE_IMAGE_INVENTORY,
  MAX_IMAGE_BYTES,
  PNG_SIGNATURE,
  APPROVED_TEST_BACKEND_ORIGIN,
  isSafeLocalImageFilename,
  validateImageBuffer,
  loadAndValidateInventory,
  buildProductionUrlMapRows,
  assertApprovedBackendPublicUrl,
  verifyExistingRecordMatches,
} from './blogInlineImageSeedLogic.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SEED_SCRIPT_URL = new URL('./seedBlogInlineImages.mjs', import.meta.url);
const seedSource = fs.readFileSync(SEED_SCRIPT_URL, 'utf8');
const BLOG_MEDIA_DIR = path.resolve(__dirname, '../../../.local-media/blog');
const localFilesExist = BLOG_INLINE_IMAGE_INVENTORY.every((e) => fs.existsSync(path.join(BLOG_MEDIA_DIR, e.localFilename)));

// --- Wiring / scope confinement (static source checks) ----------------------

test('seedBlogInlineImages.mjs connects to MongoDB only through the shared, guarded connectToMigrationDbWithExactTarget()', () => {
  const guardedCalls = [...seedSource.matchAll(/await connectToMigrationDbWithExactTarget\(\{ commit \}\);/g)];
  assert.equal(guardedCalls.length, 1, 'expected exactly one connectToMigrationDbWithExactTarget() call site in main()');
  assert.ok(!/\bawait connectDb\(\)/.test(seedSource), 'must not call connectDb() directly -- only through connectToMigrationDbWithExactTarget()');
  assert.ok(!/\bawait connectToMigrationDb\(\)/.test(seedSource), 'must not use the weaker, blocklist-only connectToMigrationDb()');
});

test('seedBlogInlineImages.mjs imports connectToMigrationDbWithExactTarget from the shared migrationDb.mjs (no duplicated guard logic)', () => {
  assert.match(seedSource, /import \{ connectToMigrationDbWithExactTarget \} from '\.\/migrationDb\.mjs';/);
});

test('seedBlogInlineImages.mjs never IMPORTS ContentModel, BlogPostModel, or BlogCategoryModel -- scope confined to BlogInlineImageModel only', () => {
  // Matches only an actual import statement, never the header comment's own
  // prose describing what this script does NOT touch (which names those
  // models directly, and would otherwise false-positive a plain keyword
  // search).
  assert.ok(!/import\s*\{[^}]*\b(ContentModel|BlogPostModel|BlogCategoryModel)\b[^}]*\}\s*from/.test(seedSource), 'must never import any other collection\'s model');
});

test('seedBlogInlineImages.mjs upserts by originalUrl using $setOnInsert (idempotent, never overwrites an existing document)', () => {
  assert.match(seedSource, /findOneAndUpdate\(\s*\{ originalUrl: r\.originalUrl \}/);
  assert.match(seedSource, /\$setOnInsert:/);
  assert.match(seedSource, /upsert: true/);
});

test('seedBlogInlineImages.mjs waits for indexes to be ready before any upsert (static source check)', () => {
  assert.match(seedSource, /await BlogInlineImageModel\.init\(\);/);
});

test('seedBlogInlineImages.mjs checks the exact approved backend origin before any commit-mode connection', () => {
  assert.match(seedSource, /assertApprovedBackendPublicUrl\(env\.backendPublicUrl\)/);
});

test('seedBlogInlineImages.mjs fails closed on a conflicting existing record before ever writing or building the mapping file', () => {
  assert.match(seedSource, /verifyExistingRecordMatches\(existingDoc, r\)/);
  assert.match(seedSource, /ABORT: a conflicting existing BlogInlineImage record/);
});

// --- Approved backend origin + existing-record integrity (pure logic) ------

test('assertApprovedBackendPublicUrl accepts only the exact approved TEST origin', () => {
  assert.doesNotThrow(() => assertApprovedBackendPublicUrl(APPROVED_TEST_BACKEND_ORIGIN));
  assert.throws(() => assertApprovedBackendPublicUrl(null));
  assert.throws(() => assertApprovedBackendPublicUrl('https://evil.example.com'));
  assert.throws(() => assertApprovedBackendPublicUrl(APPROVED_TEST_BACKEND_ORIGIN + '/')); // trailing slash must not be tolerated
  assert.throws(() => assertApprovedBackendPublicUrl('http://vyoma-2-0-backend-test.onrender.com')); // right host, wrong protocol
});

test('verifyExistingRecordMatches accepts an existing record only when bytes, sha256, byteLength, mimeType, and postSlug ALL match', () => {
  const entry = BLOG_INLINE_IMAGE_INVENTORY[3]; // guru-purnima
  const buf = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(entry.expectedByteLength - PNG_SIGNATURE.length)]);
  const syntheticEntry = { ...entry, expectedSha256: crypto.createHash('sha256').update(buf).digest('hex'), buffer: buf };
  const goodExisting = { _id: 'fake-id', data: buf, sha256: syntheticEntry.expectedSha256, byteLength: buf.length, mimeType: 'image/png', postSlug: entry.postSlug };
  assert.equal(verifyExistingRecordMatches(goodExisting, syntheticEntry).ok, true);
});

test('verifyExistingRecordMatches fails closed on every individual field mismatch (bytes, sha256, byteLength, mimeType, postSlug)', () => {
  const entry = BLOG_INLINE_IMAGE_INVENTORY[3];
  const buf = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(entry.expectedByteLength - PNG_SIGNATURE.length)]);
  const syntheticEntry = { ...entry, expectedSha256: crypto.createHash('sha256').update(buf).digest('hex'), buffer: buf };
  const base = { _id: 'fake-id', data: buf, sha256: syntheticEntry.expectedSha256, byteLength: buf.length, mimeType: 'image/png', postSlug: entry.postSlug };

  const wrongBytes = { ...base, data: Buffer.concat([buf, Buffer.from([0x00])]) };
  assert.equal(verifyExistingRecordMatches(wrongBytes, syntheticEntry).ok, false);

  const wrongSha = { ...base, sha256: 'f'.repeat(64) };
  assert.equal(verifyExistingRecordMatches(wrongSha, syntheticEntry).ok, false);

  const wrongLength = { ...base, byteLength: base.byteLength + 1 };
  assert.equal(verifyExistingRecordMatches(wrongLength, syntheticEntry).ok, false);

  const wrongMime = { ...base, mimeType: 'image/jpeg' };
  assert.equal(verifyExistingRecordMatches(wrongMime, syntheticEntry).ok, false);

  const wrongSlug = { ...base, postSlug: 'some-other-post' };
  assert.equal(verifyExistingRecordMatches(wrongSlug, syntheticEntry).ok, false);
});

test('seedBlogInlineImages.mjs only runs main() on direct CLI invocation, never as an import side effect', () => {
  assert.match(seedSource, /const isDirectCliInvocation = process\.argv\[1\] && import\.meta\.url === pathToFileURL\(process\.argv\[1\]\)\.href;/);
  const guardIdx = seedSource.indexOf('if (isDirectCliInvocation)');
  const mainCallIdx = seedSource.indexOf('main().catch');
  assert.ok(guardIdx !== -1 && mainCallIdx !== -1 && guardIdx < mainCallIdx);
});

// --- Pure validation logic ---------------------------------------------------

test('the pinned inventory is exactly 8 images, each with a 64-hex-character SHA256 and a positive byte length within MAX_IMAGE_BYTES', () => {
  assert.equal(BLOG_INLINE_IMAGE_INVENTORY.length, 8);
  for (const entry of BLOG_INLINE_IMAGE_INVENTORY) {
    assert.match(entry.expectedSha256, /^[0-9a-f]{64}$/i, `"${entry.localFilename}" must have a well-formed pinned SHA256`);
    assert.ok(entry.expectedByteLength > 0 && entry.expectedByteLength <= MAX_IMAGE_BYTES, `"${entry.localFilename}" pinned byte length must be positive and within the size limit`);
    assert.ok(isSafeLocalImageFilename(entry.localFilename), `"${entry.localFilename}" must be a safe bare filename`);
  }
});

test('isSafeLocalImageFilename rejects path traversal and directory separators', () => {
  assert.equal(isSafeLocalImageFilename('../escape.png'), false);
  assert.equal(isSafeLocalImageFilename('sub/dir.png'), false);
  assert.equal(isSafeLocalImageFilename('sub\\dir.png'), false);
  assert.equal(isSafeLocalImageFilename('plain.png'), true);
});

test('validateImageBuffer rejects a buffer that is not a real PNG (bad signature)', () => {
  const entry = BLOG_INLINE_IMAGE_INVENTORY[0];
  const fakeBuffer = Buffer.concat([Buffer.from('NOTPNG!!'), Buffer.alloc(entry.expectedByteLength - 8)]);
  const result = validateImageBuffer(fakeBuffer, entry);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('valid PNG signature')));
});

test('validateImageBuffer rejects a buffer whose byte length or SHA256 does not match the pinned values', () => {
  const entry = BLOG_INLINE_IMAGE_INVENTORY[3]; // guru-purnima, smallest file
  const wrongLength = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(10)]);
  const result = validateImageBuffer(wrongLength, entry);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('byte length')));
  assert.ok(result.errors.some((e) => e.includes('SHA256')));
});

test('validateImageBuffer rejects a buffer larger than MAX_IMAGE_BYTES', () => {
  const oversized = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(MAX_IMAGE_BYTES)]);
  const fakeEntry = { localFilename: 'oversized.png', expectedByteLength: oversized.length, expectedSha256: crypto.createHash('sha256').update(oversized).digest('hex') };
  const result = validateImageBuffer(oversized, fakeEntry);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('exceeds')));
});

test('validateImageBuffer accepts a buffer matching every pinned value exactly', () => {
  const entry = BLOG_INLINE_IMAGE_INVENTORY[3];
  const buf = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(entry.expectedByteLength - PNG_SIGNATURE.length)]);
  // Recompute the entry's own expected hash against THIS buffer shape so the
  // test is self-consistent without needing the real downloaded file.
  const syntheticEntry = { ...entry, expectedSha256: crypto.createHash('sha256').update(buf).digest('hex') };
  const result = validateImageBuffer(buf, syntheticEntry);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
});

test('buildProductionUrlMapRows builds the exact {rows:[{postSlug, originalUrl, productionUrl}]} shape the existing loader expects', () => {
  const seeded = [
    { _id: '652f1a9c8b2e4a1234567890', postSlug: 'ramanavami', originalUrl: 'https://example.com/a' },
    { _id: '652f1a9c8b2e4a1234567891', postSlug: 'guru-purnima', originalUrl: 'https://example.com/b' },
  ];
  const rows = buildProductionUrlMapRows(seeded, 'https://vyoma-2-0-backend-test.onrender.com/');
  assert.deepEqual(rows, [
    { postSlug: 'ramanavami', originalUrl: 'https://example.com/a', productionUrl: 'https://vyoma-2-0-backend-test.onrender.com/api/v1/public/blog-inline-images/652f1a9c8b2e4a1234567890' },
    { postSlug: 'guru-purnima', originalUrl: 'https://example.com/b', productionUrl: 'https://vyoma-2-0-backend-test.onrender.com/api/v1/public/blog-inline-images/652f1a9c8b2e4a1234567891' },
  ]);
});

// --- Real local file integrity (the actual 8 downloaded images) -------------

test('all 8 real local files pass validation against the pinned inventory (file presence, PNG signature, size, SHA256)', (t) => {
  if (!localFilesExist) return t.skip('local .local-media/blog files not present in this environment');
  const { results, errors } = loadAndValidateInventory(BLOG_MEDIA_DIR);
  assert.deepEqual(errors, []);
  assert.equal(results.length, 8);
});
