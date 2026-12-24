// QA Bug 19 Stage 5A — source-assertion coverage for TestimonialsAllGrid.jsx.
// It is a 'use client' JSX component; this project has no loader/transform
// registered for plain `node --test` (confirmed directly elsewhere in this
// codebase: a bare .jsx file fails with "Unknown file extension .jsx"), so
// it cannot be rendered here. The actual reveal/pagination decision logic
// this component is driven by is fully covered, with genuine real
// execution, by testimonialLoadMore.test.mjs; this file only guards this
// component's own wiring (which functions it calls, with which arguments,
// and that it reuses TestimonialCard rather than reimplementing card
// rendering), and is not itself claimed as proof of runtime rendering or
// interaction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'TestimonialsAllGrid.jsx'), 'utf8');
const masonrySource = fs.readFileSync(path.join(__dirname, 'TestimonialMasonry.jsx'), 'utf8');

test('is a Client Component, kept isolated from the surrounding Server Component page', () => {
  assert.match(source, /^'use client';/);
});

test('reuses TestimonialCard rather than reimplementing card rendering (also for the invisible measuring copies)', () => {
  assert.match(source, /import \{ TestimonialCard \} from '\.\/TestimonialCard';/);
  assert.match(source, /<TestimonialCard item=\{item\} \/>/);
  assert.doesNotMatch(source, /&ldquo;|<article/, 'card markup lives only in TestimonialCard.jsx');
});

test('imports the real pure reveal-logic functions from testimonialLoadMore.mjs, never reimplementing the pagination math inline', () => {
  assert.match(
    source,
    /import \{ initialVisibleCount, getVisibleItems, hasMoreTestimonials, nextVisibleCount \} from '\.\/testimonialLoadMore\.mjs';/
  );
  assert.doesNotMatch(source, /Math\.min\(/, 'pagination arithmetic must live only in testimonialLoadMore.mjs, not be duplicated here');
});

test('initial state is computed via initialVisibleCount(items.length), not a hardcoded literal', () => {
  assert.match(source, /useState\(\(\) => initialVisibleCount\(items\.length\)\)/);
});

test('the visible slice and the Load more button visibility are both derived from the real logic functions on every render', () => {
  assert.match(source, /const visible = getVisibleItems\(items, visibleCount\);/);
  assert.match(source, /const showLoadMore = hasMoreTestimonials\(items, visibleCount\);/);
});

test('clicking Load more advances state via nextVisibleCount(visibleCount, items.length), never by appending/concatenating items', () => {
  assert.match(source, /const next = nextVisibleCount\(visibleCount, items\.length\);/);
  assert.match(source, /setVisibleCount\(next\);/);
  assert.match(source, /onClick=\{loadMore\}/);
  assert.doesNotMatch(source, /\.concat\(|\[\.\.\.(visible|items)/);
});

test('the Load more button renders only when showLoadMore is true, as a real native <button> via the shared Button component (type="button", never href)', () => {
  assert.match(source, /\{showLoadMore && \(/);
  assert.match(source, /<Button\s/);
  assert.match(source, /type="button"/);
  assert.doesNotMatch(source, /<Button[^>]*href=/);
});

test('initial render is one server-identical CSS multi-column block (1/2/3 columns), so hydration causes no layout shift', () => {
  assert.match(source, /className="-mb-6 columns-1 gap-6 pt-1\.5 md:columns-2 lg:columns-3"/);
  assert.match(source, /const \[layout, setLayout\] = useState\(null\);/);
  assert.doesNotMatch(source, /gridTemplateColumns|toLoadMoreBatches/);
});

test('after Load more, explicit columns keep existing cards in place and append measured new cards to the shortest columns before paint', () => {
  assert.match(source, /import \{ groupIntoColumns, appendToShortestColumns, columnCountForWidth \} from '\.\/testimonialColumns\.mjs';/);
  assert.match(source, /columns = groupIntoColumns\(cards, count, columnWidth, GAP\);/);
  assert.match(source, /useLayoutEffect\(\(\) => \{/);
  assert.match(source, /appendToShortestColumns\(layout\.columns, heights, measured, GAP\)/);
  assert.match(source, /className="flex min-w-0 flex-1 flex-col gap-6"/);
  assert.match(source, /const GAP = 24;/);
});

test('the invisible measuring copies are hidden from assistive technology and pointer input', () => {
  assert.match(source, /aria-hidden="true"\s+className="pointer-events-none invisible absolute left-0 top-0"/);
});

test('keyboard focus continues from the first newly loaded card, without scrolling the page', () => {
  assert.match(source, /focusIndexRef\.current = newIndexes\[0\] \?\? null;/);
  assert.match(source, /el\.focus\(\{ preventScroll: true \}\);/);
  assert.match(source, /tabIndex=\{-1\}/);
});

// --- QA Bug 19 Stage 5C: stable key, now that real data can share names ---

test('QA Bug 19 Stage 5C: list key prefers the stable id over item.name, so two different real people sharing the same name are never conflated by React', () => {
  assert.match(source, /key=\{item\.id \?\? item\.name\}/);
});
