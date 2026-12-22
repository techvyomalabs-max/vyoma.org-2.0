import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  describeConflict,
  editableValueOf,
  editsAsText,
  fieldsChangedSince,
  hasUnsavedEdits,
  isMissingRevision,
  isRevisionConflict,
  needsRevisionResolution,
  revisionOf,
  withBaseRevision,
} from './blogConflict.js';

test('revisionOf reads only a non-empty string token', () => {
  assert.equal(revisionOf({ revision: 'abc' }), 'abc');
  assert.equal(revisionOf({ revision: '' }), undefined);
  assert.equal(revisionOf({ revision: 5 }), undefined);
  assert.equal(revisionOf(null), undefined);
});

test('withBaseRevision adds the token only when one is known and never mutates the body', () => {
  const body = { title: 'x' };
  assert.deepEqual(withBaseRevision(body, 'tok'), { title: 'x', baseRevision: 'tok' });
  assert.deepEqual(body, { title: 'x' });
  assert.equal(withBaseRevision(body, undefined), body);
  assert.equal(withBaseRevision(undefined, undefined), undefined);
  assert.deepEqual(withBaseRevision(undefined, 'tok'), { baseRevision: 'tok' });
});

test('isRevisionConflict matches only a 409 CONTENT_CONFLICT', () => {
  assert.equal(isRevisionConflict({ status: 409, code: 'CONTENT_CONFLICT' }), true);
  assert.equal(isRevisionConflict({ status: 409, code: 'STRUCTURAL_CONTENT_LOSS' }), false);
  assert.equal(isRevisionConflict({ status: 409, code: 'SLUG_IN_USE' }), false);
  assert.equal(isRevisionConflict({ status: 500, code: 'CONTENT_CONFLICT' }), false);
  assert.equal(isRevisionConflict(undefined), false);
});

test('isMissingRevision matches only a 428 PRECONDITION_REQUIRED; both refusals need resolution', () => {
  assert.equal(isMissingRevision({ status: 428, code: 'PRECONDITION_REQUIRED' }), true);
  assert.equal(isMissingRevision({ status: 422, code: 'PRECONDITION_REQUIRED' }), false);
  assert.equal(isMissingRevision({ status: 428, code: 'OTHER' }), false);
  assert.equal(isMissingRevision(undefined), false);
  assert.equal(needsRevisionResolution({ status: 428, code: 'PRECONDITION_REQUIRED' }), true);
  assert.equal(needsRevisionResolution({ status: 409, code: 'CONTENT_CONFLICT' }), true);
  assert.equal(needsRevisionResolution({ status: 409, code: 'STRUCTURAL_CONTENT_LOSS' }), false);
  assert.equal(needsRevisionResolution({ status: 422, code: 'VALIDATION_ERROR' }), false);
});

test('describeConflict carries the refusal code when one is given', () => {
  const missing = describeConflict({ message: 'required', latest: null, loadedValue: {}, code: 'PRECONDITION_REQUIRED' });
  assert.equal(missing.code, 'PRECONDITION_REQUIRED');
  assert.equal(missing.message, 'required');
});

test('hasUnsavedEdits ignores key order and detects real changes', () => {
  assert.equal(hasUnsavedEdits({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }), false);
  assert.equal(hasUnsavedEdits({ a: 1, tags: ['x'] }, { a: 1, tags: [] }), true);
  assert.equal(hasUnsavedEdits(null, { a: 1 }), false);
});

test('editableValueOf prefers the draft, then the published data, over blank defaults', () => {
  const blank = { title: '', tags: [] };
  assert.deepEqual(editableValueOf({ draftData: { title: 'D' }, data: { title: 'P' } }, blank), { title: 'D', tags: [] });
  assert.deepEqual(editableValueOf({ draftData: null, data: { title: 'P' } }, blank), { title: 'P', tags: [] });
  assert.deepEqual(editableValueOf(null, blank), blank);
});

test('fieldsChangedSince lists exactly the editable fields someone else changed', () => {
  const loaded = { title: 'T', body: '<p>a</p>', tags: ['x'], seo: { title: 's' } };
  const latest = { title: 'T', body: '<p>b</p>', tags: ['x'], seo: { title: 's2' }, unrelated: 1 };
  assert.deepEqual(fieldsChangedSince(loaded, latest), ['body', 'seo']);
});

test('editsAsText includes every filled field and skips empty ones', () => {
  const text = editsAsText({ title: 'My title', excerpt: '', body: '<p>Body</p>', tags: ['a', 'b'], categories: [], seo: { title: 'S' } });
  assert.match(text, /Title:\nMy title/);
  assert.match(text, /Body:\n<p>Body<\/p>/);
  assert.match(text, /Tags:\na, b/);
  assert.match(text, /SEO:\n\{\n {2}"title": "S"\n\}/);
  assert.doesNotMatch(text, /Excerpt/);
  assert.doesNotMatch(text, /Categories/);
});

test('describeConflict summarises the latest version without exposing anything else', () => {
  const conflict = describeConflict({
    message: 'changed',
    latest: { status: 'published', revision: 'tok-9', draftData: { title: 'Other', body: '<p>a</p>' } },
    loadedValue: { title: 'Mine', body: '<p>a</p>' },
    blank: { title: '', body: '' },
  });
  assert.deepEqual(conflict, { code: 'CONTENT_CONFLICT', message: 'changed', changedFields: ['title'], latestStatus: 'published', latestRevision: 'tok-9' });
  const unknown = describeConflict({ message: '', latest: null, loadedValue: {} });
  assert.deepEqual(unknown.changedFields, []);
  assert.equal(unknown.latestStatus, null);
});
