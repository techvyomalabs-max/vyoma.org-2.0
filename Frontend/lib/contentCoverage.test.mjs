// Department "Website content": configured ownership vs pages whose content
// exists. A department whose configured pages are missing their documents is
// told so, instead of "owns no page sections".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summariseContentCoverage, missingPageLabel, MISSING_PAGES_HEADING, NONE_CONFIGURED_MESSAGE } from './contentCoverage.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const page = (type, available, editable = 1, approval = 0) => ({
  type,
  available,
  editableSections: Array.from({ length: editable }, (_, i) => `E${i}`),
  approvalSections: Array.from({ length: approval }, (_, i) => `A${i}`),
});

test('Finance-like: 4 configured sections, no page documents -> not "owns nothing"', () => {
  const s = summariseContentCoverage({ pages: [page('pages/credibility', false, 1), page('pages/donate', false, 2, 1)] });
  assert.equal(s.state, 'none-available');
  assert.equal(s.configuredSections, 4);
  assert.equal(s.availableSections, 0);
  assert.deepEqual(s.availableTypes, []);
  assert.deepEqual(s.missingPages, [{ type: 'pages/credibility', sections: 1 }, { type: 'pages/donate', sections: 3 }]);
  assert.notEqual(s.emptyMessage, NONE_CONFIGURED_MESSAGE);
  assert.match(s.emptyMessage, /configured to own 4 page sections on 2 pages/);
  assert.match(s.emptyMessage, /none of those pages has content in this environment yet/);
});

test('partial coverage: available pages are editable, missing ones listed', () => {
  const s = summariseContentCoverage({ pages: [page('pages/about', true, 3), page('pages/home', false, 2)] });
  assert.equal(s.state, 'partial');
  assert.deepEqual(s.availableTypes, ['pages/about']);
  assert.equal(s.availableSections, 3);
  assert.equal(s.configuredSections, 5);
  assert.equal(s.emptyMessage, null);
  assert.equal(missingPageLabel(s.missingPages[0]), 'pages/home (2 sections)');
  assert.equal(missingPageLabel({ type: 'pages/x', sections: 1 }), 'pages/x (1 section)');
});

test('complete coverage and genuinely no ownership', () => {
  assert.equal(summariseContentCoverage({ pages: [page('pages/about', true)] }).state, 'complete');
  for (const input of [{ pages: [] }, null, undefined, {}, { pages: 'x' }]) {
    const s = summariseContentCoverage(input);
    assert.equal(s.state, 'none-configured');
    assert.equal(s.emptyMessage, NONE_CONFIGURED_MESSAGE);
  }
});

test('only an explicit available: true counts as available', () => {
  const s = summariseContentCoverage({ pages: [{ ...page('pages/a', 'yes') }, { ...page('pages/b', undefined) }] });
  assert.deepEqual(s.availableTypes, []);
  assert.equal(s.missingPages.length, 2);
});

test('the content screen uses the coverage endpoint and lists missing pages under the agreed heading', () => {
  assert.equal(MISSING_PAGES_HEADING, 'Configured but not yet available (page content not found)');
  const src = code('app/admin/departments/[department]/content/page.js');
  assert.match(src, /apiFetch\('\/admin\/content\/types\/coverage'\)/);
  assert.match(src, /summariseContentCoverage\(data\)/);
  assert.match(src, /emptyMessage=\{coverage\?\.emptyMessage\}/);
  assert.match(src, /\{MISSING_PAGES_HEADING\}/);
  assert.doesNotMatch(src, /emptyMessage="Your department owns no page sections yet\."/);
});
