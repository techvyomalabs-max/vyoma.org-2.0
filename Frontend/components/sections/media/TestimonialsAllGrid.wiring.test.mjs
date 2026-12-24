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

test('reuses TestimonialCard (via the shared TestimonialMasonry layout) rather than reimplementing card rendering', () => {
  assert.match(source, /import \{ TestimonialMasonry \} from '\.\/TestimonialMasonry';/);
  assert.match(source, /<TestimonialMasonry key=\{index\} items=\{batch\} \/>/);
  assert.match(masonrySource, /import \{ TestimonialCard \} from '\.\/TestimonialCard';/);
  assert.match(masonrySource, /<TestimonialCard item=\{defaultType \? \{ type: defaultType, \.\.\.item \} : item\} featured=\{featured\} \/>/);
});

test('imports the real pure reveal-logic functions from testimonialLoadMore.mjs, never reimplementing the pagination math inline', () => {
  assert.match(
    source,
    /import \{ initialVisibleCount, getVisibleItems, hasMoreTestimonials, nextVisibleCount, toLoadMoreBatches \} from '\.\/testimonialLoadMore\.mjs';/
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

test('clicking Load more advances state via nextVisibleCount(count, items.length), never by appending/concatenating items', () => {
  assert.match(source, /setVisibleCount\(\(count\) => nextVisibleCount\(count, items\.length\)\)/);
  assert.doesNotMatch(source, /\.concat\(|\[\.\.\.(visible|items)/);
});

test('the Load more button renders only when showLoadMore is true, as a real native <button> via the shared Button component (type="button", never href)', () => {
  assert.match(source, /\{showLoadMore && \(/);
  assert.match(source, /<Button\s/);
  assert.match(source, /type="button"/);
  assert.doesNotMatch(source, /<Button[^>]*href=/);
});

test('the All Testimonials list uses the responsive 1/2/3-column content-height masonry, one block per Load more batch', () => {
  assert.match(masonrySource, /className="-mb-6 columns-1 gap-6 pt-1\.5 md:columns-2 lg:columns-3"/);
  assert.match(source, /\{toLoadMoreBatches\(visible\)\.map\(\(batch, index\) => \(/);
  assert.doesNotMatch(source, /gridTemplateColumns/);
});

// --- QA Bug 19 Stage 5C: stable key, now that real data can share names ---

test('QA Bug 19 Stage 5C: list key prefers the stable id over item.name, so two different real people sharing the same name are never conflated by React', () => {
  assert.match(masonrySource, /key=\{item\.id \?\? item\.name\}/);
});
