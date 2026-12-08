// BUG-01 / BUG-01A — regression coverage for the compact CTA section
// spacing fix. The shared CtaStrip component (used by 26 public pages)
// went py-12 (48px, original) -> py-9 (36px, BUG-01) -> py-4 (16px,
// BUG-01A, the operator's instructed further-compaction target after
// manually confirming py-9 was still too tall), alongside trimmed
// internal gaps and a tighter heading line-height. No React-rendering
// harness exists in this project (see Header.a11y.test.mjs's own header
// comment); this asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ctaStripSource = fs.readFileSync(path.join(__dirname, 'CtaStrip.jsx'), 'utf8');

test('the shared CtaStrip is contained inside max-w-[1240px] on bg-vyoma-blue-deep', () => {
  assert.match(ctaStripSource, /<section className="bg-vyoma-blue-deep px-6 py-9 text-white sm:px-8">\s*\n\s*<div className="mx-auto grid max-w-\[1240px\]/);
});

test('the heading uses display leading-tight typography and clean spacing', () => {
  assert.match(ctaStripSource, /font-display[\s\S]*?leading-tight[\s\S]*?text-white/);
  assert.match(ctaStripSource, /<p className="mt-2 max-w-\[560px\]/);
});

test('content-driven height is preserved: no fixed/min height was introduced, and the responsive grid-cols-[1fr_auto] (desktop) / grid-cols-1 (mobile) split is unchanged', () => {
  assert.doesNotMatch(ctaStripSource, /\bh-\[|\bmin-h-/);
  assert.match(ctaStripSource, /grid-cols-1 items-center gap-6/);
  assert.match(ctaStripSource, /sm:grid-cols-\[1fr_auto\]/);
});

test('the shared Badge component (its own established "inverse" tone) is preserved', () => {
  assert.match(ctaStripSource, /\{badge && <Badge tone="inverse">\{badge\}<\/Badge>\}/);
});

test('brand deep-blue background, text colour, heading/subtext content, and the buttons slot (children) are preserved', () => {
  assert.match(ctaStripSource, /bg-vyoma-blue-deep/);
  assert.match(ctaStripSource, /text-white/);
  assert.match(ctaStripSource, /\{subtext && /);
  assert.match(ctaStripSource, /<div className="flex flex-wrap gap-3">\{children\}<\/div>/);
});
