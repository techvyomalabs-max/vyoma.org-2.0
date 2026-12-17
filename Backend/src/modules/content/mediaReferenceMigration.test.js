// Targeted regression tests for the consolidated, generic CMS reference
// migration utility (scripts/wordpress/import/mediaReferenceMigration.mjs).
// No live network call, no CMS/MongoDB/AWS connection, no write of any kind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  getByPath,
  setByPath,
  applyFieldPathUpdates,
  assertOnlyFieldPathsChanged,
  replaceImageSrcInHtml,
  assertHtmlStructurePreserved,
  writeDonationSchemeBackup,
  // Re-exported, reused-unchanged from teamCmsReferenceMigration.mjs --
  // compatibility confirmed (generic, no roster-shape assumption) rather
  // than assumed; see the header comment in mediaReferenceMigration.mjs.
  assertNoConcurrentChange,
  reconcileAmbiguousWrite,
  verifyDraftMatches,
  assertReferenceRowsWriteEligible,
  partitionReferenceRowsByWriteEligibility,
  UNRECONCILED_FIELD_PATH_PLACEHOLDER,
} from '../../../scripts/wordpress/import/mediaReferenceMigration.mjs';

function isolatedDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `media-ref-migration-test-${label}-`));
}

// --- Generic field-path get/set (selective reference updates) --------------
test('getByPath/setByPath navigate array indices and nested objects for a non-roster CMS shape (Awards)', () => {
  const content = { AWARDS_ITEMS: [{ title: 'A', image: { url: 'old-a.jpg' } }, { title: 'B', image: { url: 'old-b.jpg' } }] };
  assert.equal(getByPath(content, 'AWARDS_ITEMS[1].image.url'), 'old-b.jpg');
  const next = setByPath(content, 'AWARDS_ITEMS[1].image.url', 'new-b.jpg');
  assert.equal(next.AWARDS_ITEMS[1].image.url, 'new-b.jpg');
  assert.equal(next.AWARDS_ITEMS[0].image.url, 'old-a.jpg', 'unrelated record must be untouched');
  assert.equal(content.AWARDS_ITEMS[1].image.url, 'old-b.jpg', 'original object must not be mutated');
});

test('getByPath/setByPath work for a deeply nested Gallery shape (album -> photos array)', () => {
  const content = { GALLERY_ALBUMS: [{ title: 'Album 1', photos: [{ url: 'p1.jpg' }, { url: 'p2.jpg' }] }] };
  const next = setByPath(content, 'GALLERY_ALBUMS[0].photos[1].url', 'p2-new.jpg');
  assert.equal(next.GALLERY_ALBUMS[0].photos[1].url, 'p2-new.jpg');
  assert.equal(next.GALLERY_ALBUMS[0].photos[0].url, 'p1.jpg');
});

test('setByPath throws (never silently invents a new field) when a path segment does not exist', () => {
  const content = { AWARDS_ITEMS: [{ title: 'A', image: { url: 'old.jpg' } }] };
  assert.throws(() => setByPath(content, 'AWARDS_ITEMS[0].nonExistentField.url', 'x'), /does not exist/);
});

test('applyFieldPathUpdates applies multiple independent updates correctly in one batch', () => {
  const content = { AWARDS_ITEMS: [{ image: { url: 'a-old.jpg' } }, { image: { url: 'b-old.jpg' } }] };
  const next = applyFieldPathUpdates(content, [
    { fieldPath: 'AWARDS_ITEMS[0].image.url', newValue: 'a-new.jpg' },
    { fieldPath: 'AWARDS_ITEMS[1].image.url', newValue: 'b-new.jpg' },
  ]);
  assert.equal(next.AWARDS_ITEMS[0].image.url, 'a-new.jpg');
  assert.equal(next.AWARDS_ITEMS[1].image.url, 'b-new.jpg');
});

// --- Unrelated CMS field preservation ---------------------------------------
test('assertOnlyFieldPathsChanged confirms a clean update touched nothing else', () => {
  const before = { AWARDS_ITEMS: [{ title: 'Excellence', description: 'desc', image: { url: 'old.jpg' } }] };
  const after = applyFieldPathUpdates(before, [{ fieldPath: 'AWARDS_ITEMS[0].image.url', newValue: 'new.jpg' }]);
  const check = assertOnlyFieldPathsChanged(before, after, [{ fieldPath: 'AWARDS_ITEMS[0].image.url', newValue: 'new.jpg' }]);
  assert.equal(check.ok, true, check.reason);
});

test('assertOnlyFieldPathsChanged detects an unrelated field (e.g. title, description) that changed outside the approved update', () => {
  const before = { AWARDS_ITEMS: [{ title: 'Excellence', image: { url: 'old.jpg' } }] };
  const after = structuredClone(before);
  after.AWARDS_ITEMS[0].image.url = 'new.jpg';
  after.AWARDS_ITEMS[0].title = 'Changed Title Too'; // unapproved change
  const check = assertOnlyFieldPathsChanged(before, after, [{ fieldPath: 'AWARDS_ITEMS[0].image.url', newValue: 'new.jpg' }]);
  assert.equal(check.ok, false);
});

test('assertOnlyFieldPathsChanged works identically for a Donation Scheme record (no draftData/status at all)', () => {
  const before = { _id: '1', slug: 'guru-dakshina', title: 'Guru Dakshina', image: { url: 'old.jpg' } };
  const after = applyFieldPathUpdates(before, [{ fieldPath: 'image.url', newValue: 'new.jpg' }]);
  const check = assertOnlyFieldPathsChanged(before, after, [{ fieldPath: 'image.url', newValue: 'new.jpg' }]);
  assert.equal(check.ok, true, check.reason);
  assert.equal(after.title, 'Guru Dakshina', 'unrelated donation scheme field untouched');
});

// --- Blog HTML structure preservation (never bypass the structural guard) --
test('replaceImageSrcInHtml swaps only the matching src value, leaving every other attribute/tag untouched', () => {
  const before = '<p>Text</p><img src="https://vyoma.org/old.jpg" alt="caption"><p>More</p>';
  const after = replaceImageSrcInHtml(before, 'https://vyoma.org/old.jpg', 'https://cdn.example/new.jpg');
  assert.equal(after, '<p>Text</p><img src="https://cdn.example/new.jpg" alt="caption"><p>More</p>');
});

test('replaceImageSrcInHtml does not touch an unrelated image with a different src', () => {
  const before = '<img src="https://vyoma.org/a.jpg"><img src="https://vyoma.org/b.jpg">';
  const after = replaceImageSrcInHtml(before, 'https://vyoma.org/a.jpg', 'https://cdn.example/a-new.jpg');
  assert.equal(after, '<img src="https://cdn.example/a-new.jpg"><img src="https://vyoma.org/b.jpg">');
});

test('assertHtmlStructurePreserved passes for a pure src substitution (same tag counts)', () => {
  const before = '<p>Text</p><img src="old.jpg"><table><tr><td>cell</td></tr></table>';
  const after = replaceImageSrcInHtml(before, 'old.jpg', 'new.jpg');
  const check = assertHtmlStructurePreserved(before, after);
  assert.equal(check.ok, true, check.reason);
});

test('assertHtmlStructurePreserved fails if a structural tag were ever accidentally removed (would trip the real blog guard)', () => {
  const before = '<p>Text</p><table><tr><td>cell</td></tr></table>';
  const after = '<p>Text</p>'; // table accidentally dropped
  const check = assertHtmlStructurePreserved(before, after);
  assert.equal(check.ok, false);
  assert.match(check.reason, /table/);
});

// --- Backup validation (Donation Scheme, new/separate shape) ---------------
test('writeDonationSchemeBackup writes exactly {_id, slug, image, updatedAt} -- no draftData/status assumed', () => {
  const dir = isolatedDir('donation-backup');
  const scheme = { _id: 'abc123', slug: 'guru-dakshina', title: 'Guru Dakshina', image: { url: 'https://vyoma.org/old.jpg' }, updatedAt: '2026-01-01T00:00:00.000Z' };
  const { backupPath, payload } = writeDonationSchemeBackup(dir, scheme);
  assert.ok(fs.existsSync(backupPath));
  assert.deepEqual(JSON.parse(fs.readFileSync(backupPath, 'utf8')), payload);
  assert.deepEqual(Object.keys(payload).sort(), ['_id', 'image', 'slug', 'updatedAt']);
});

// --- Reused-unchanged helpers: confirm compatibility with a non-roster
// (Blog post / generic Content) shape, not just assumed by import ----------
test('assertNoConcurrentChange (reused) works for a Blog post shape, not just pages/about', () => {
  assert.doesNotThrow(() => assertNoConcurrentChange({ updatedAt: 'same' }, { updatedAt: 'same' }));
  assert.throws(() => assertNoConcurrentChange({ updatedAt: 'a' }, { updatedAt: 'b' }), /Concurrent modification detected/);
});

test('verifyDraftMatches (reused) works against a Blog post\'s draftData shape', async () => {
  const apiClient = { getContentByType: async () => ({ draftData: { featuredImage: { url: 'new.jpg' } } }) };
  const matches = await verifyDraftMatches(apiClient, 'blog-post-slug', { featuredImage: { url: 'new.jpg' } });
  assert.equal(matches, true);
});

test('reconcileAmbiguousWrite (reused) classifies an applied write for a non-roster draftData shape', async () => {
  const apiClient = { getContentByType: async () => ({ draftData: { AWARDS_ITEMS: [{ image: { url: 'new.jpg' } }] } }) };
  const outcome = await reconcileAmbiguousWrite({
    apiClient,
    type: 'pages/credibility',
    expectedNextDraftData: { AWARDS_ITEMS: [{ image: { url: 'new.jpg' } }] },
    preWriteDraftData: null,
  });
  assert.equal(outcome.resolved, 'applied');
});

// --- Confidence gate: LOW/ambiguous mappings must never auto-proceed -------
test('assertReferenceRowsWriteEligible passes a batch that is HIGH confidence with a real, reconciled field path', () => {
  const rows = [
    { OriginalURL: 'https://vyoma.org/a.jpg', RecordIdentifierConfidence: 'HIGH', FieldPath: 'AWARDS_ITEMS[0].image.url' },
  ];
  const result = assertReferenceRowsWriteEligible(rows);
  assert.equal(result.ok, true);
  assert.equal(result.count, 1);
});

test('assertReferenceRowsWriteEligible throws on a LOW confidence row even if a field path is present', () => {
  const rows = [
    { OriginalURL: 'https://vyoma.org/a.jpg', RecordIdentifierConfidence: 'LOW', FieldPath: 'AWARDS_ITEMS[0].image.url' },
  ];
  assert.throws(() => assertReferenceRowsWriteEligible(rows), /not write-eligible/);
});

test('assertReferenceRowsWriteEligible throws on a MEDIUM confidence row', () => {
  const rows = [
    { OriginalURL: 'https://vyoma.org/a.jpg', RecordIdentifierConfidence: 'MEDIUM', FieldPath: 'AWARDS_ITEMS[0].image.url' },
  ];
  assert.throws(() => assertReferenceRowsWriteEligible(rows), /not write-eligible/);
});

test('assertReferenceRowsWriteEligible throws on a HIGH confidence row whose field path is still the unreconciled placeholder', () => {
  const rows = [
    { OriginalURL: 'https://vyoma.org/a.jpg', RecordIdentifierConfidence: 'HIGH', FieldPath: UNRECONCILED_FIELD_PATH_PLACEHOLDER },
  ];
  assert.throws(() => assertReferenceRowsWriteEligible(rows), /not write-eligible/);
});

test('assertReferenceRowsWriteEligible throws on a HIGH confidence row with an empty field path', () => {
  const rows = [{ OriginalURL: 'https://vyoma.org/a.jpg', RecordIdentifierConfidence: 'HIGH', FieldPath: '' }];
  assert.throws(() => assertReferenceRowsWriteEligible(rows), /not write-eligible/);
});

test('partitionReferenceRowsByWriteEligibility splits a mixed batch without throwing', () => {
  const rows = [
    { OriginalURL: 'https://vyoma.org/ready.jpg', RecordIdentifierConfidence: 'HIGH', FieldPath: 'AWARDS_ITEMS[0].image.url' },
    { OriginalURL: 'https://vyoma.org/low.jpg', RecordIdentifierConfidence: 'LOW', FieldPath: UNRECONCILED_FIELD_PATH_PLACEHOLDER },
    { OriginalURL: 'https://vyoma.org/medium.jpg', RecordIdentifierConfidence: 'MEDIUM', FieldPath: UNRECONCILED_FIELD_PATH_PLACEHOLDER },
  ];
  const { eligible, blocked } = partitionReferenceRowsByWriteEligibility(rows);
  assert.equal(eligible.length, 1);
  assert.equal(eligible[0].OriginalURL, 'https://vyoma.org/ready.jpg');
  assert.equal(blocked.length, 2);
});
