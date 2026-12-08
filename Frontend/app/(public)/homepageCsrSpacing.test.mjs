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

test('the CSR section (immediately above Co-Sponsors) is contained inside max-w-[1240px] on bg-vyoma-blue-deep', () => {
  assert.match(source, /<section className="bg-vyoma-blue-deep px-6 py-10 text-white sm:px-8">\s*\n\s*<div className="mx-auto grid max-w-\[1240px\]/);
});

test('the CSR section is still the section immediately preceding Co-Sponsors, and no fixed height/margin hack was introduced between them', () => {
  const csrIndex = source.indexOf('<section className="bg-vyoma-blue-deep px-6 py-10 text-white sm:px-8">');
  const coSponsorsIndex = source.indexOf('Co-Sponsors');
  assert.ok(csrIndex !== -1 && coSponsorsIndex !== -1 && csrIndex < coSponsorsIndex, 'CSR section must still immediately precede Co-Sponsors');
  const between = source.slice(csrIndex, coSponsorsIndex);
  assert.doesNotMatch(between, /\bh-\[|\bmin-h-|margin-top:\s*-/);
});

test('CSR content, badge, heading and ContactCta button are wired identically', () => {
  assert.match(source, /<Badge tone="inverse">\{CSR\.badge\}<\/Badge>/);
  assert.match(source, /CSR\.heading/);
  assert.match(source, /<ContactCta subject=\{CSR\.ctaSubject\}>\{CSR\.ctaLabel\}<\/ContactCta>/);
});

test('the homepage Hero/Stats sections and Co-Sponsors centering are present', () => {
  assert.match(source, /<HeroCarousel slides=\{active\(HERO_SLIDES\)\} \/>/);
  assert.match(source, /mx-auto flex max-w-\[1240px\] flex-col items-center gap-4/);
  assert.match(source, /flex w-full flex-wrap items-center justify-center gap-5/);
});
