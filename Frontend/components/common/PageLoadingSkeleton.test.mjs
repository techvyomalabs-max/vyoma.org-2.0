// PERF-02 — regression coverage for the public route-level loading
// skeleton. No React-rendering harness exists in this project (see
// Header.a11y.test.mjs's own header comment for the established
// source-assertion pattern used throughout this codebase); this asserts
// the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const skeletonSource = fs.readFileSync(path.join(__dirname, 'PageLoadingSkeleton.jsx'), 'utf8');
const loadingSource = fs.readFileSync(path.join(__dirname, '..', '..', 'app', '(public)', 'loading.js'), 'utf8');

test('only uses existing approved tokens (sky-mist, border-subtle) -- no hardcoded hex colours, no new palette', () => {
  assert.match(skeletonSource, /bg-sky-mist/);
  assert.match(skeletonSource, /border-\[var\(--border-subtle\)\]/);
  assert.doesNotMatch(skeletonSource, /#[0-9a-fA-F]{3,8}/);
});

test('the pulse animation is explicitly disabled under prefers-reduced-motion, via Tailwind\'s own built-in motion-reduce: variant -- never a global stylesheet change, and no styled-jsx/client-component requirement (this stays a plain Server Component, matching every other public page)', () => {
  assert.match(skeletonSource, /animate-pulse[^`]*motion-reduce:animate-none/);
  assert.doesNotMatch(skeletonSource.split('\n')[0], /use client/);
  assert.doesNotMatch(skeletonSource, /<style jsx>/);
});

test('is marked aria-hidden -- a loading placeholder must never be announced to assistive technology as real content', () => {
  assert.match(skeletonSource, /aria-hidden="true"/);
});

test('app/(public)/loading.js uses Next.js\'s own route-level loading convention, rendering this exact shared skeleton -- it can never show indefinitely (Next.js itself replaces it once the real page resolves) and never re-shows after that', () => {
  assert.match(loadingSource, /import \{ PageLoadingSkeleton \} from '@\/components\/common\/PageLoadingSkeleton';/);
  assert.match(loadingSource, /export default function PublicLoading\(\) \{\s*return <PageLoadingSkeleton \/>;\s*\}/);
});
