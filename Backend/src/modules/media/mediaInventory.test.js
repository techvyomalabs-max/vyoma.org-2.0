// Targeted regression tests for the consolidated media inventory utility
// (scripts/wordpress/import/mediaInventory.mjs). No live network call, no
// real migration script execution, no CMS/MongoDB/AWS connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import {
  extractReferencesFromSource,
  extractAllReferences,
  extractAwardsReferences,
  extractTestimonialReferences,
  optimizedCandidateColumnsFor,
  LOSSLESS_OPTIMIZED_CANDIDATES,
  deduplicateByUrl,
  groupAssetsByHash,
  mimeTypeForUrl,
  isImageMime,
  validateAssetFile,
  downloadToFile,
  loadBlogManifest,
} from '../../../scripts/wordpress/import/mediaInventory.mjs';

function isolatedDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `media-inventory-test-${label}-`));
}

// --- extractReferencesFromSource --------------------------------------------
test('extractReferencesFromSource finds quoted media URLs and ignores comments', () => {
  const source = `
    // https://vyoma.org/wp-content/uploads/comment-only.jpg (this is just a comment, must be ignored)
    export const AWARDS_IMAGES = {
      'Excellence Award': img('https://vyoma.org/wp-content/uploads/2025/02/award.jpg'),
    };
  `;
  const refs = extractReferencesFromSource(source, { section: 'Awards', contentType: 'pages/credibility', file: 'x.mjs' });
  assert.equal(refs.length, 1);
  assert.equal(refs[0].originalUrl, 'https://vyoma.org/wp-content/uploads/2025/02/award.jpg');
  assert.equal(refs[0].recordIdentifier, 'Excellence Award');
  assert.equal(refs[0].recordIdentifierConfidence, 'HIGH');
});

test('extractReferencesFromSource ignores a non-media URL (no recognized extension)', () => {
  const source = `const HOME = 'https://vyoma.org/some-page';`;
  const refs = extractReferencesFromSource(source, { section: 'X', contentType: 'Y', file: 'x.mjs' });
  assert.equal(refs.length, 0);
});

test('extractAllReferences reports missing scripts rather than silently skipping them', () => {
  const dir = isolatedDir('missing-scripts');
  const { refs, missingScripts } = extractAllReferences(dir, [{ file: 'does-not-exist.mjs', section: 'X', contentType: 'Y' }]);
  assert.deepEqual(refs, []);
  assert.deepEqual(missingScripts, ['does-not-exist.mjs']);
});

// --- Duplicate URL handling --------------------------------------------------
test('deduplicateByUrl groups all references sharing the exact same URL, across sections (shared media references)', () => {
  const refs = [
    { section: 'Testimonials', originalUrl: 'https://vyoma.org/a.jpg' },
    { section: 'Gallery', originalUrl: 'https://vyoma.org/a.jpg' },
    { section: 'Awards', originalUrl: 'https://vyoma.org/b.jpg' },
  ];
  const byUrl = deduplicateByUrl(refs);
  assert.equal(byUrl.size, 2);
  assert.equal(byUrl.get('https://vyoma.org/a.jpg').length, 2);
  assert.equal(byUrl.get('https://vyoma.org/b.jpg').length, 1);
});

// --- Duplicate file-hash handling -------------------------------------------
test('groupAssetsByHash detects two different URLs whose downloaded content is byte-identical', () => {
  const assetRows = [
    { OriginalURL: 'http://vyoma.org/x.jpg', SHA256: 'ABC' },
    { OriginalURL: 'https://vyoma.org/x.jpg', SHA256: 'ABC' },
    { OriginalURL: 'https://vyoma.org/y.jpg', SHA256: 'DEF' },
  ];
  const groups = groupAssetsByHash(assetRows);
  assert.equal(groups.length, 1);
  assert.equal(groups[0][0], 'ABC');
  assert.deepEqual(groups[0][1], ['http://vyoma.org/x.jpg', 'https://vyoma.org/x.jpg']);
});

test('groupAssetsByHash ignores rows with no hash yet (not downloaded)', () => {
  const groups = groupAssetsByHash([{ OriginalURL: 'https://vyoma.org/x.jpg', SHA256: '' }]);
  assert.deepEqual(groups, []);
});

// --- MIME/type helpers --------------------------------------------------------
test('mimeTypeForUrl maps known extensions, including PDFs and Office documents', () => {
  assert.equal(mimeTypeForUrl('https://vyoma.org/a.jpg'), 'image/jpeg');
  assert.equal(mimeTypeForUrl('https://vyoma.org/a.pdf'), 'application/pdf');
  assert.equal(mimeTypeForUrl('https://vyoma.org/a.docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(mimeTypeForUrl('https://vyoma.org/a.unknown'), null);
});

test('mimeTypeForUrl correctly identifies an MP3 as audio/mpeg (so it is flagged as unsupported, not silently "unknown")', () => {
  assert.equal(mimeTypeForUrl('https://vyoma.org/a.mp3'), 'audio/mpeg');
});

test('isImageMime correctly distinguishes images from documents', () => {
  assert.equal(isImageMime('image/png'), true);
  assert.equal(isImageMime('application/pdf'), false);
});

// --- Invalid image/PDF rejection ---------------------------------------------
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('validateAssetFile accepts a correctly-signed, correctly-sized image', () => {
  const buf = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(100)]);
  const result = validateAssetFile(buf, 'image/png');
  assert.equal(result.ok, true);
});

test('validateAssetFile rejects image content that does not match its declared type', () => {
  const buf = Buffer.from('not actually a png');
  const result = validateAssetFile(buf, 'image/png');
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('does not match')));
});

test('validateAssetFile rejects an empty file', () => {
  const result = validateAssetFile(Buffer.alloc(0), 'image/png');
  assert.equal(result.ok, false);
});

test('validateAssetFile accepts a correctly-signed PDF within the size limit', () => {
  const buf = Buffer.from('%PDF-1.4 fake pdf content');
  const result = validateAssetFile(buf, 'application/pdf');
  assert.equal(result.ok, true);
});

test('validateAssetFile rejects PDF content that does not match its declared type (closes a previously-confirmed gap: PDFs were never signature-checked)', () => {
  const buf = Buffer.from('this is not a pdf at all');
  const result = validateAssetFile(buf, 'application/pdf');
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('does not match')));
});

test('validateAssetFile rejects an oversized PDF even though only images were previously size-checked', () => {
  const buf = Buffer.concat([Buffer.from('%PDF-1.4'), Buffer.alloc(16 * 1024 * 1024)]);
  const result = validateAssetFile(buf, 'application/pdf');
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('Media Library upload limit')));
});

test('validateAssetFile rejects a MIME type the Media Library upload endpoint does not support (e.g. audio/mpeg), regardless of content-owner approval', () => {
  const buf = Buffer.from([0xff, 0xfb, 0x90, 0x00, 0x00, 0x00]); // a plausible MP3 frame header
  const result = validateAssetFile(buf, 'audio/mpeg');
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('not a Media Library-supported MIME type')));
});

test('validateAssetFile rejects a null/unmapped MIME type rather than silently passing it', () => {
  const result = validateAssetFile(Buffer.from('some bytes'), null);
  assert.equal(result.ok, false);
  assert.ok(result.reasons.some((r) => r.includes('not a Media Library-supported MIME type')));
});

// --- Missing source files (download failure) --------------------------------
test('downloadToFile reports a clear failure for a non-200 response, without writing a partial file', async () => {
  const dir = isolatedDir('download-fail');
  const destPath = path.join(dir, 'out.jpg');
  const fetchImpl = async () => ({ status: 404 });
  const result = await downloadToFile('https://vyoma.org/missing.jpg', destPath, { fetchImpl });
  assert.equal(result.ok, false);
  assert.match(result.reason, /404/);
  assert.equal(fs.existsSync(destPath), false);
});

test('downloadToFile writes the file and returns its buffer on success', async () => {
  const dir = isolatedDir('download-ok');
  const destPath = path.join(dir, 'out.jpg');
  const content = Buffer.from('hello world');
  const fetchImpl = async () => ({ status: 200, arrayBuffer: async () => content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength) });
  const result = await downloadToFile('https://vyoma.org/ok.jpg', destPath, { fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(fs.readFileSync(destPath, 'utf8'), 'hello world');
});

// --- Already-migrated references (existing local blog media reuse) ---------
test('loadBlogManifest returns an empty map rather than throwing when no manifest file exists', () => {
  const { byUrl } = loadBlogManifest(path.join(os.tmpdir(), 'definitely-missing-manifest.json'));
  assert.equal(byUrl.size, 0);
});

test('loadBlogManifest reads a real manifest shape and maps original URL to local file', () => {
  const dir = isolatedDir('blog-manifest');
  const manifestPath = path.join(dir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify([{ originalUrl: 'https://vyoma.org/a.jpg', localFile: 'a.jpg' }]));
  const { byUrl } = loadBlogManifest(manifestPath);
  assert.equal(byUrl.get('https://vyoma.org/a.jpg'), 'a.jpg');
});

// --- extractAwardsReferences (reads ONLY AWARDS_IMAGES, never
// BOARD/ADVISORS/COMMITTEE/CORE_TEAM_IMAGES from the same module) ----------
test('extractAwardsReferences reads only AWARDS_IMAGES and excludes every other exported roster', async () => {
  const dir = isolatedDir('awards-module');
  const modulePath = path.join(dir, 'leadership-awards-images-migration.mjs');
  fs.writeFileSync(
    modulePath,
    `
    export const CORE_TEAM_IMAGES = { 'Should Never Appear': { url: 'https://vyoma.org/wp-content/uploads/core-team-should-not-appear.jpg' } };
    export const BOARD_IMAGES = { 'Should Never Appear Either': { url: 'https://vyoma.org/wp-content/uploads/board-should-not-appear.jpg' } };
    export const AWARDS_IMAGES = {
      'Excellence Award (2024-25)': { url: 'https://vyoma.org/wp-content/uploads/2025/02/award.jpg' },
    };
    export function main() { throw new Error('must never be called by the inventory script'); }
    `,
  );
  const refs = await extractAwardsReferences(dir);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].section, 'Awards');
  assert.equal(refs[0].recordIdentifier, 'Excellence Award (2024-25)');
  assert.equal(refs[0].recordIdentifierConfidence, 'HIGH');
  assert.equal(refs[0].originalUrl, 'https://vyoma.org/wp-content/uploads/2025/02/award.jpg');
  assert.ok(!refs.some((r) => /should-not-appear/.test(r.originalUrl)), 'Core Team / Board images must never be extracted here');
});

test('extractAwardsReferences returns an empty array rather than throwing when the module is missing', async () => {
  const dir = isolatedDir('awards-missing');
  const refs = await extractAwardsReferences(dir);
  assert.deepEqual(refs, []);
});

// --- extractTestimonialReferences (SHA-256-pinned external manifest) -------
test('extractTestimonialReferences refuses to trust a manifest whose hash does not match', () => {
  const dir = isolatedDir('testimonial-manifest-bad-hash');
  const manifestPath = path.join(dir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify({ items: [{ name: 'A', image: { url: 'https://vyoma.org/wp-content/uploads/a.jpg' } }] }));
  const { refs, blocked } = extractTestimonialReferences(manifestPath, '0000000000000000000000000000000000000000000000000000000000000000');
  assert.equal(refs.length, 0);
  assert.match(blocked, /SHA-256 mismatch/);
});

test('extractTestimonialReferences returns a blocked reason rather than throwing when the manifest file is missing', () => {
  const { refs, blocked } = extractTestimonialReferences(path.join(os.tmpdir(), 'definitely-missing-testimonial-manifest.json'));
  assert.deepEqual(refs, []);
  assert.match(blocked, /not found/);
});

test('extractTestimonialReferences recovers both .image.url and .testimonialImage.url entries, deduplicated, excluding external video thumbnails', () => {
  const dir = isolatedDir('testimonial-manifest-good');
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = {
    testimonials: [
      { name: 'Teacher A', image: { url: 'https://vyoma.org/wp-content/uploads/teacher-a.jpg' } },
      { name: 'Learner B', testimonialImage: { url: 'https://vyoma.org/wp-content/uploads/learner-b.jpg' } },
      {
        name: 'Video C',
        testimonialImage: { url: 'https://vyoma.org/wp-content/uploads/learner-b.jpg' }, // same URL again -> must dedup
        videoThumbnail: { url: 'https://res.cloudinary.com/vyoma/video-thumb.jpg' }, // external -> must never appear
      },
    ],
  };
  const buffer = Buffer.from(JSON.stringify(manifest));
  const expectedSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  fs.writeFileSync(manifestPath, buffer);

  const { refs, blocked } = extractTestimonialReferences(manifestPath, expectedSha256);
  assert.equal(blocked, null);
  assert.equal(refs.length, 2);
  assert.ok(refs.every((r) => r.section === 'Testimonials'));
  assert.ok(!refs.some((r) => /cloudinary/.test(r.originalUrl)), 'external video thumbnails must never be extracted as a migratable reference');
  assert.deepEqual(
    refs.map((r) => r.originalUrl).sort(),
    ['https://vyoma.org/wp-content/uploads/learner-b.jpg', 'https://vyoma.org/wp-content/uploads/teacher-a.jpg'].sort(),
  );
});

// --- optimizedCandidateColumnsFor (lossless-recompression registry) --------
test('optimizedCandidateColumnsFor returns all-empty columns for a hash with no registered candidate', () => {
  const columns = optimizedCandidateColumnsFor('0000000000000000000000000000000000000000000000000000000000000000');
  assert.deepEqual(columns, { OptimizedLocalFile: '', OptimizedSHA256: '', OptimizedSizeBytes: '', OptimizedMethod: '' });
});

// Filesystem-independent: reads the registry's own metadata only, never
// touches disk -- so this assertion holds on every machine, including CI,
// regardless of whether the real optimized file is actually present.
test('LOSSLESS_OPTIMIZED_CANDIDATES contains the real registered PNG candidate for the known original content hash', () => {
  const candidate = LOSSLESS_OPTIMIZED_CANDIDATES.get('389bcde4da8104c3a9967a35d478906f4b65ea03430c6efde7acc929c4e941bc');
  assert.ok(candidate, 'the real Yogas-in-Bhagavad-Gita candidate must remain registered');
  assert.match(candidate.localFile, /Yogas-in-Bhagavad-Gita-at-Yogavijnana-on-Jul-20th-Aug11th-2024-LOSSLESS-OPTIMIZED\.png$/);
  assert.match(candidate.method, /sharp PNG re-encode/);
  assert.match(candidate.method, /pixel-identical/);
});

// Distinct from the "no registered candidate at all" case above: here a
// candidate IS registered, but its file does not exist at the given path --
// must still return all-empty columns rather than throwing or returning a
// hash for a file that was never read.
test('optimizedCandidateColumnsFor returns all-empty columns when the registered candidate file does not exist on disk', (t) => {
  const dir = isolatedDir('optimized-candidate-missing-file');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const nonexistentPath = path.join(dir, 'never-written.png');
  const candidates = new Map([
    ['bbbb1111cccc2222dddd3333eeee4444ffff5555aaaa0000111122223333bbbc', { localFile: nonexistentPath, method: 'test fixture' }],
  ]);

  const columns = optimizedCandidateColumnsFor('bbbb1111cccc2222dddd3333eeee4444ffff5555aaaa0000111122223333bbbc', candidates);
  assert.deepEqual(columns, { OptimizedLocalFile: '', OptimizedSHA256: '', OptimizedSizeBytes: '', OptimizedMethod: '' });
});

test('optimizedCandidateColumnsFor is case-insensitive, matches an injected candidate by its original content hash, and always re-reads/re-hashes rather than trusting a stale value', (t) => {
  // Isolated, portable fixture -- does not depend on the real production
  // registry's machine-local path (only present on the Windows workstation
  // that produced it, absent on any other machine including CI). Exercises
  // the exact same lookup/exists/hash logic via the injectable `candidates`
  // parameter.
  const dir = isolatedDir('optimized-candidate');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const optimizedPath = path.join(dir, 'optimized.png');
  const firstBuffer = Buffer.concat([PNG_SIGNATURE, Buffer.from('deterministic-fixture-bytes')]);
  fs.writeFileSync(optimizedPath, firstBuffer);
  const firstExpectedSha256 = crypto.createHash('sha256').update(firstBuffer).digest('hex');

  const candidates = new Map([
    ['aaaa0000bbbb1111cccc2222dddd3333eeee4444ffff5555000011112222333a', { localFile: optimizedPath, method: 'test fixture' }],
  ]);

  const lower = optimizedCandidateColumnsFor('aaaa0000bbbb1111cccc2222dddd3333eeee4444ffff5555000011112222333a', candidates);
  const upper = optimizedCandidateColumnsFor('AAAA0000BBBB1111CCCC2222DDDD3333EEEE4444FFFF5555000011112222333A', candidates);
  assert.equal(lower.OptimizedSHA256.toLowerCase(), firstExpectedSha256);
  assert.equal(lower.OptimizedSizeBytes, String(firstBuffer.length));
  assert.deepEqual(lower, upper);

  // Change the fixture's bytes after the first lookup, then look up again:
  // the function must never cache or trust its earlier result -- it should
  // return the NEWLY computed hash and size for the file's current content.
  const secondBuffer = Buffer.concat([PNG_SIGNATURE, Buffer.from('a completely different, longer set of fixture bytes')]);
  fs.writeFileSync(optimizedPath, secondBuffer);
  const secondExpectedSha256 = crypto.createHash('sha256').update(secondBuffer).digest('hex');
  assert.notEqual(secondExpectedSha256, firstExpectedSha256, 'the second fixture must genuinely differ from the first');

  const afterChange = optimizedCandidateColumnsFor('aaaa0000bbbb1111cccc2222dddd3333eeee4444ffff5555000011112222333a', candidates);
  assert.equal(afterChange.OptimizedSHA256.toLowerCase(), secondExpectedSha256);
  assert.equal(afterChange.OptimizedSizeBytes, String(secondBuffer.length));
  assert.notEqual(afterChange.OptimizedSHA256.toLowerCase(), firstExpectedSha256);
});

test('optimizedCandidateColumnsFor still defaults to the real production registry when no candidates map is injected', () => {
  const columns = optimizedCandidateColumnsFor('0000000000000000000000000000000000000000000000000000000000000001');
  assert.deepEqual(columns, { OptimizedLocalFile: '', OptimizedSHA256: '', OptimizedSizeBytes: '', OptimizedMethod: '' });
});
