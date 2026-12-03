// BUG-01 — regression coverage for the compact CTA section spacing fix.
// The shared CtaStrip component (used by 26 public pages) and its one
// custom equivalent (the homepage's own CSR section, which doesn't import
// CtaStrip) both had py-12 (48px) outer padding -- reduced to py-9 (36px),
// the same compact-spacing ratio already applied to the navbar (UI-05/
// UI-06). No React-rendering harness exists in this project (see
// Header.a11y.test.mjs's own header comment); this asserts the real
// source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ctaStripSource = fs.readFileSync(path.join(__dirname, 'CtaStrip.jsx'), 'utf8');

test('the shared CtaStrip (26 call sites) uses the reduced py-9 outer padding, not the previous py-12', () => {
  assert.match(ctaStripSource, /<section className="grid grid-cols-1 items-center gap-6 bg-vyoma-blue px-8 py-9 sm:grid-cols-\[1fr_auto\]">/);
  assert.doesNotMatch(ctaStripSource, /py-12/);
});

test('content-driven height is preserved: no fixed/min height was introduced, and the existing responsive grid-cols-[1fr_auto] (desktop) / grid-cols-1 (mobile) split is unchanged', () => {
  assert.doesNotMatch(ctaStripSource, /\bh-\[|\bmin-h-/);
  assert.match(ctaStripSource, /grid grid-cols-1 items-center gap-6/);
  assert.match(ctaStripSource, /sm:grid-cols-\[1fr_auto\]/);
});

test('background colour, text colour, badge, heading/subtext content, and the buttons slot (children) are all unchanged -- this is a spacing-only fix', () => {
  assert.match(ctaStripSource, /bg-vyoma-blue/);
  assert.match(ctaStripSource, /text-white \$\{badge \? 'mt-3\.5' : ''\}/);
  assert.match(ctaStripSource, /\{badge && <Badge tone="inverse">\{badge\}<\/Badge>\}/);
  assert.match(ctaStripSource, /\{subtext && /);
  assert.match(ctaStripSource, /<div className="flex flex-wrap gap-3">\{children\}<\/div>/);
});
