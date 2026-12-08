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

test('the shared CtaStrip (26 call sites) uses the further-reduced py-4 outer padding and gap-4 grid gap, not the previous py-9/gap-6', () => {
  assert.match(ctaStripSource, /<section className="grid grid-cols-1 items-center gap-4 bg-vyoma-blue px-8 py-4 sm:grid-cols-\[1fr_auto\]">/);
  const sectionClassName = ctaStripSource.match(/<section className="([^"]*)">/)[1];
  assert.doesNotMatch(sectionClassName, /py-12|py-9|gap-6/);
});

test('the heading now uses the existing leading-tight token (the same convention already used for other headings sitewide, e.g. HeroCarousel.jsx), and the badge/heading and heading/subtext gaps are trimmed (mt-2 / mt-1.5)', () => {
  assert.match(ctaStripSource, /text-\[26px\] font-bold leading-tight text-white \$\{badge \? 'mt-2' : ''\}/);
  assert.match(ctaStripSource, /<p className="mt-1\.5 max-w-\[480px\]/);
});

test('content-driven height is preserved: no fixed/min height was introduced, and the existing responsive grid-cols-[1fr_auto] (desktop) / grid-cols-1 (mobile) split is unchanged', () => {
  assert.doesNotMatch(ctaStripSource, /\bh-\[|\bmin-h-/);
  assert.match(ctaStripSource, /grid grid-cols-1 items-center gap-4/);
  assert.match(ctaStripSource, /sm:grid-cols-\[1fr_auto\]/);
});

test('the shared Badge component (its own established "inverse" tone, unchanged) and the subtext paragraph\'s line-height (left at the default, for readability on a 2-line sentence) were deliberately not touched', () => {
  assert.match(ctaStripSource, /\{badge && <Badge tone="inverse">\{badge\}<\/Badge>\}/);
  assert.doesNotMatch(ctaStripSource, /text-\[17px\][^"]*leading-tight|leading-tight[^"]*text-\[17px\]/);
});

test('background colour, text colour, heading/subtext content, and the buttons slot (children) are all unchanged -- this is a spacing-only fix', () => {
  assert.match(ctaStripSource, /bg-vyoma-blue/);
  assert.match(ctaStripSource, /text-white \$\{badge/);
  assert.match(ctaStripSource, /\{subtext && /);
  assert.match(ctaStripSource, /<div className="flex flex-wrap gap-3">\{children\}<\/div>/);
});
