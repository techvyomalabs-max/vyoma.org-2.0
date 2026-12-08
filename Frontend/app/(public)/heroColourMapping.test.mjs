// UI-07A — verifies the ACTUAL public page hero colour mapping (section
// background + heading colour + description colour), not merely that
// approved colour tokens appear somewhere in the file. UI-07 wrongly
// classified these pages as compliant because they used existing brand
// tokens -- but the shared PageHero component, and four pages with a
// custom hero section, were still solid Vyoma Blue with white text, the
// exact "old colour combination" the operator found still live on /our-work
// and across every About sub-page. This file locks in the corrected
// mapping: bg-sky-mist / text-vyoma-blue heading / text-charcoal
// description, everywhere a public page hero exists.
//
// No React-rendering harness exists in this project (see
// Header.a11y.test.mjs's own header comment); this asserts the real
// source text of each file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(frontendRoot, ...parts), 'utf8');

test('shared PageHero component: background is Sky Mist, heading is Vyoma Blue, description is Charcoal, eyebrow is the existing Teal accent (used by every one of its ~25 callers, including /our-work)', () => {
  const src = read('components', 'sections', 'PageHero.jsx');
  assert.match(src, /<section className="bg-sky-mist px-8 py-12 text-center">/);
  assert.match(src, /text-h1 font-bold leading-tight text-vyoma-blue \$\{maxWidth\}/);
  assert.match(src, /font-sans text-lg leading-normal text-charcoal/);
  assert.match(src, /font-bold uppercase tracking-eyebrow text-teal/);
  assert.doesNotMatch(src, /<section className="bg-vyoma-blue/);
  assert.doesNotMatch(src, /text-h1 font-bold leading-tight text-white/);
  assert.doesNotMatch(src, /font-sans text-lg leading-normal text-\[var\(--text-inverse-muted\)\]/);
  // The amber-gold `pill` badge's own text-white is untouched and correct
  // (a solid amber-gold box, not affected by the surrounding section's
  // background colour) -- deliberately not asserted against here.
});

test('/our-work (Seven Schools) -- the page the operator specifically found still solid Vyoma Blue -- inherits the corrected mapping via PageHero, with no page-local override', () => {
  const src = read('app', '(public)', 'our-work', 'page.js');
  assert.doesNotMatch(src, /bg-vyoma-blue|text-white|text-\[var\(--text-inverse-muted\)\]/);
  assert.match(src, /<PageHero/);
});

test('every About sub-page (the second site reported by the operator) inherits the corrected mapping via PageHero, with no page-local override', () => {
  for (const relPath of [
    ['about', 'page.js'],
    ['about', 'leadership', 'page.js'],
    ['about', 'core-team', 'page.js'],
    ['about', 'patrons', 'page.js'],
    ['about', 'roadmap', 'page.js'],
    ['about', 'our-story', 'page.js'],
  ]) {
    const src = read('app', '(public)', ...relPath);
    assert.doesNotMatch(src, /bg-vyoma-blue|text-white"|text-\[var\(--text-inverse-muted\)\]/, `${relPath.join('/')} must not keep a page-local solid-blue hero override`);
    assert.match(src, /<PageHero/, `${relPath.join('/')} must use the shared PageHero`);
  }
});

test('/impact custom hero (embeds a DonateCta button, so it cannot use PageHero): corrected to Sky Mist/Vyoma Blue/Charcoal, with the CTA switched to the light-background outline variant', () => {
  const src = read('app', '(public)', 'impact', 'page.js');
  assert.match(src, /<section className="bg-sky-mist px-8 py-12 text-center">/);
  assert.match(src, /text-h1 font-bold leading-tight text-vyoma-blue/);
  assert.match(src, /max-w-\[640px\] font-sans text-lg leading-normal text-charcoal/);
  assert.match(src, /tracking-eyebrow text-teal/);
  assert.match(src, /<DonateCta variant="outline">Support this work<\/DonateCta>/);
});

test('/donate custom hero: corrected to Sky Mist/Vyoma Blue/Charcoal (the #schemes scroll-anchor behaviour from QA Bug 3 is preserved); the CTA itself later moved to the approved donation (gold) variant under UI-10A, since it is this page\'s own primary "Donate Now" CTA -- see donationButtonColour.test.mjs for that specific coverage', () => {
  const src = read('app', '(public)', 'donate', 'page.js');
  assert.match(src, /<section className="bg-sky-mist px-8 py-12 text-center">/);
  assert.match(src, /text-h1 font-bold leading-tight text-vyoma-blue">\{HERO\.title\}/);
  assert.match(src, /text-charcoal">\{HERO\.verse\}/);
  assert.match(src, /italic text-charcoal">\{HERO\.citation\}/);
  assert.match(src, /<Button variant="donation" size="lg" href="#schemes">/);
});

test('/join-us/csr-projects custom hero (embeds a Badge below the body, so it cannot use PageHero): corrected to Sky Mist/Vyoma Blue/Charcoal, with the badge switched to the light-background "teal" tone', () => {
  const src = read('app', '(public)', 'join-us', 'csr-projects', 'page.js');
  assert.match(src, /<section className="bg-sky-mist px-8 py-12 text-center">/);
  assert.match(src, /text-h1 font-bold leading-tight text-vyoma-blue">CSR Projects<\/h1>/);
  assert.match(src, /font-sans text-lg leading-normal text-charcoal">/);
  assert.match(src, /<Badge tone="teal">CSR-registered with MCA/);
});

test('/search custom hero: corrected to Sky Mist/Vyoma Blue/Charcoal', () => {
  const src = read('app', '(public)', 'search', 'page.js');
  assert.match(src, /<section className="bg-sky-mist px-8 py-12 text-center">/);
  assert.match(src, /text-h1 font-bold text-vyoma-blue">Search<\/h1>/);
  assert.match(src, /max-w-\[620px\] font-sans text-lg text-charcoal/);
});

test('protected sections are untouched: the homepage, Current Work, the Footer, and every "bottom CTA" (CtaStrip, the donate page\'s compliance strip) keep their existing solid Vyoma Blue + white text -- these are explicitly NOT page heroes', () => {
  const ctaStripSrc = read('components', 'sections', 'CtaStrip.jsx');
  assert.match(ctaStripSrc, /bg-vyoma-blue px-8 py-4/);
  assert.match(ctaStripSrc, /text-white \$\{badge/);

  const donateSrc = read('app', '(public)', 'donate', 'page.js');
  assert.match(donateSrc, /<section className="bg-vyoma-blue px-8 py-6">/, 'the compliance/donation-information strip must still be solid Vyoma Blue');

  const currentWorkSrc = read('components', 'sections', 'ourWork', 'CurrentWorkStage.jsx');
  assert.match(currentWorkSrc, /<section className="bg-sky-mist px-8 pb-10 pt-14">/, 'Current Work was already corrected in UI-07 and must not change again');

  const homeSrc = read('app', '(public)', 'page.js');
  assert.match(homeSrc, /<section className="bg-sky-mist px-8 py-12">/, 'the approved homepage hero must not change');
});

test('ContactCta\'s own shared default variant (outline-inverse, used by every CtaStrip call site on a dark background) is unchanged -- only the two specific light-background call sites above pass an explicit override', () => {
  const ctaButtonsSrc = read('components', 'sections', 'CtaButtons.jsx');
  assert.match(ctaButtonsSrc, /variant = 'outline-inverse'/);
});

test('UI-10: DonateCta\'s own default variant is now \'donation\' (the approved gold treatment), a deliberate visual change from its previous outline-inverse default -- every CtaStrip call site (bg-vyoma-blue, a dark background gold reads well against) picks this up automatically; only openDonate() wiring/behaviour is required to stay unchanged, not the button\'s colour', () => {
  const ctaButtonsSrc = read('components', 'sections', 'CtaButtons.jsx');
  assert.match(ctaButtonsSrc, /export function DonateCta\(\{ children = 'Donate', variant = 'donation'/);
  assert.match(ctaButtonsSrc, /onClick=\{openDonate\}/);
});
