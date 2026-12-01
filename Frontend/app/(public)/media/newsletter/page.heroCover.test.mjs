// Media QA remediation — the "Latest Issue" hero previously rendered an
// unconditional generic ImagePlaceholder "Cover" box even when
// `latest.cover` was absent (true for every issue migrated so far except
// Vol. 1, Dec 2011), unlike IssueRow.jsx's own archive rows, which omit the
// cover cell entirely when there's no real cover. The approved fix hides
// the entire placeholder cell (not just swaps in a fallback) when
// `latest.cover.url` is absent, and renders the real cover via SmartImage
// when it is present — preserving real covers, never fabricating one.
//
// This is a server component (no 'use client', async function) with no
// React-rendering harness in this project (same established limitation as
// Header.jsx and every other JSX-returning page.js here — see
// donate/page.heroScrollTarget.test.mjs's own header comment) — so this
// follows that same source-text-assertion pattern, never a real database
// or API call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('the generic ImagePlaceholder "Cover" fallback is gone entirely — no component, no import', () => {
  assert.ok(!source.includes('ImagePlaceholder'), 'ImagePlaceholder must no longer be imported or rendered anywhere on this page');
  assert.ok(!source.includes('caption="Cover"'), 'the generic placeholder\'s "Cover" caption must be gone');
});

test('the hero cover cell (including its placeholder box) is omitted entirely when latest.cover.url is absent', () => {
  assert.match(
    source,
    /\{latest\.cover\?\.url && \(\s*\n\s*\/\/[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*<div className="border-r-\[3px\] border-r-amber-gold">\s*\n\s*<SmartImage src=\{latest\.cover\.url\} alt=\{latest\.title\} \/>\s*\n\s*<\/div>\s*\n\s*\)\}/,
    'expected the entire cover cell (placeholder box included) to be conditionally rendered only when latest.cover.url exists'
  );
});

test('a real cover renders via SmartImage, never a fabricated placeholder', () => {
  assert.match(source, /import \{ SmartImage \} from '@\/components\/common\/SmartImage';/);
  assert.match(source, /<SmartImage src=\{latest\.cover\.url\} alt=\{latest\.title\} \/>/);
});

test('the hero container only applies the two-column grid layout when a real cover is present, so no empty reserved column remains without one', () => {
  assert.match(
    source,
    /className=\{`overflow-hidden rounded-md border border-\[var\(--border-subtle\)\] \$\{latest\.cover\?\.url \? 'grid' : ''\}`\}/
  );
  assert.match(source, /style=\{latest\.cover\?\.url \? \{ gridTemplateColumns: 'minmax\(240px,340px\) 1fr' \} : undefined\}/);
});

test('the rest of the hero (label, title, summary, Read online / Download PDF) is untouched', () => {
  assert.match(source, /\{latest\.label\}/);
  assert.match(source, /\{latest\.title\}/);
  assert.match(source, /\{latest\.summary\}/);
  assert.match(source, /Read online/);
  assert.match(source, /Download PDF/);
});
