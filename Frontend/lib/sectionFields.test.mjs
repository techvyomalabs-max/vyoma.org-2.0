// Department section editor field handling: control selection, structure
// preservation (unknown fields kept, no keys added), required fields,
// section status indicators and media search matching.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldKind, isRequiredKey, emptyLike, missingRequired, sectionStatus, matchesMediaSearch } from './sectionFields.js';

test('each stored value gets a control that preserves its type', () => {
  assert.equal(fieldKind('title', 'Hello'), 'text');
  assert.equal(fieldKind('bio', 'Short'), 'longText');
  assert.equal(fieldKind('note', 'x'.repeat(100)), 'longText');
  assert.equal(fieldKind('body', '<p>Rich <strong>text</strong></p>'), 'richText');
  assert.equal(fieldKind('image', '/images/a.jpg'), 'imageUrl');
  assert.equal(fieldKind('logo', 'https://cdn.example/logo.png'), 'imageUrl');
  assert.equal(fieldKind('image', { url: 'https://x/a.png', alt: '', mediaId: 'm1' }), 'image');
  assert.equal(fieldKind('photo', ''), 'imageUrl');
  assert.equal(fieldKind('title', 'image.png'), 'text', 'only image-named fields become image pickers');
  assert.equal(fieldKind('active', true), 'boolean');
  assert.equal(fieldKind('count', 4), 'number');
  assert.equal(fieldKind('items', []), 'list');
  assert.equal(fieldKind('meta', { a: 1 }), 'object');
  assert.equal(fieldKind('x', null), 'empty');
});

test('new list items copy the shape of an existing item, including unknown fields', () => {
  const sample = { title: 'T', active: true, count: 3, image: { url: 'u', alt: 'a' }, tags: ['x'], legacyUnknownField: 'kept' };
  assert.deepEqual(emptyLike(sample), { title: '', active: true, count: 0, image: { url: '', alt: '' }, tags: [], legacyUnknownField: '' });
  assert.deepEqual(Object.keys(emptyLike(sample)), Object.keys(sample), 'no key added or dropped');
});

test('required fields are the item identifiers; missing ones are reported with a readable path', () => {
  assert.equal(isRequiredKey('Title'), true);
  assert.equal(isRequiredKey('description'), false);
  const value = [{ name: 'A', role: '' }, { name: '  ', role: 'x' }, { heading: '', people: [{ name: '' }] }];
  assert.deepEqual(missingRequired(value, 'Board'), ['Board › Item 2 › name', 'Board › Item 3 › heading', 'Board › Item 3 › people › Item 1 › name']);
  assert.deepEqual(missingRequired([{ name: 'ok' }], 'Board'), []);
});

test('section status distinguishes unsaved edits from saved-but-unpublished drafts', () => {
  const view = { data: { BOARD: ['published'] }, draftData: { BOARD: ['saved draft'] } };
  assert.deepEqual(sectionStatus({ key: 'BOARD', draft: { BOARD: ['saved draft'] }, synced: { BOARD: ['saved draft'] }, view }), { unsaved: false, unpublished: true });
  assert.deepEqual(sectionStatus({ key: 'BOARD', draft: { BOARD: ['typing'] }, synced: { BOARD: ['saved draft'] }, view }), { unsaved: true, unpublished: true });
  assert.deepEqual(sectionStatus({ key: 'BOARD', draft: { BOARD: ['published'] }, synced: { BOARD: ['published'] }, view: { data: { BOARD: ['published'] }, draftData: null } }), { unsaved: false, unpublished: false });
});

test('media search matches file name or alt text, case-insensitively and literally', () => {
  const item = { filename: 'Annual-Report.PDF', altText: 'Logo of the trust' };
  assert.equal(matchesMediaSearch(item, 'annual'), true);
  assert.equal(matchesMediaSearch(item, 'TRUST'), true);
  assert.equal(matchesMediaSearch(item, '.*'), false, 'no pattern semantics');
  assert.equal(matchesMediaSearch(item, ''), true);
});
