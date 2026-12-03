// BUG-01/BUG-02 — the homepage's CSR section is both a custom CtaStrip
// equivalent (BUG-01's scope: shared CtaStrip + its custom equivalents)
// AND the exact section immediately above Co-Sponsors (BUG-02's scope) --
// one fix (py-12 -> py-9) satisfies both. No React-rendering harness
// exists in this project (see Header.a11y.test.mjs's own header comment);
// this asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('the CSR section (immediately above Co-Sponsors) uses the reduced py-9 outer padding, not the previous py-12', () => {
  assert.match(source, /<section className="grid grid-cols-1 items-center gap-6 bg-vyoma-blue px-8 py-9 sm:grid-cols-\[1fr_auto\]">/);
});

test('the CSR section is still the section immediately preceding Co-Sponsors, and no fixed height/margin hack was introduced between them', () => {
  const csrIndex = source.indexOf('grid grid-cols-1 items-center gap-6 bg-vyoma-blue px-8 py-9');
  const coSponsorsIndex = source.indexOf('Co-Sponsors');
  assert.ok(csrIndex !== -1 && coSponsorsIndex !== -1 && csrIndex < coSponsorsIndex, 'CSR section must still immediately precede Co-Sponsors');
  const between = source.slice(csrIndex, coSponsorsIndex);
  assert.doesNotMatch(between, /\bh-\[|\bmin-h-|margin-top:\s*-/);
});

test('CSR content, badge, heading and ContactCta button are unchanged -- this is a spacing-only fix', () => {
  assert.match(source, /<Badge tone="inverse">\{CSR\.badge\}<\/Badge>/);
  assert.match(source, /<h3 className="mt-3\.5 font-sans text-\[26px\] font-bold text-white">\{CSR\.heading\}<\/h3>/);
  assert.match(source, /<ContactCta subject=\{CSR\.ctaSubject\}>\{CSR\.ctaLabel\}<\/ContactCta>/);
});

test('the approved homepage Hero/Stats sections and the Co-Sponsors heading/dynamic-centering (already fixed in UI-04/UI-05) are unchanged by this spacing fix', () => {
  assert.match(source, /<HeroCarousel slides=\{active\(HERO_SLIDES\)\} \/>/);
  assert.match(source, /<section className="bg-sky-mist px-8 pb-12 pt-10">/);
  assert.match(source, /mx-auto flex max-w-\[1100px\] flex-col items-center gap-2\.5/);
  assert.match(source, /flex w-full flex-wrap items-center justify-center gap-5/);
});
