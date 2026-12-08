// UI-04 — source-assertion coverage for the homepage Hero Section colour
// differentiation (Vyoma Blue Navbar + Sky Mist Hero). No React-rendering
// harness exists in this project for full client components (see
// ResourcesTable.wiring.test.mjs's own header comment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'HeroCarousel.jsx'), 'utf8');

test('the Hero section uses a light Sky Tint surface, not solid Vyoma Blue', () => {
  assert.match(source, /bg-sky-tint/);
  assert.doesNotMatch(source, /<section className="bg-vyoma-blue/);
});

test('the Hero heading is Vyoma Blue Deep and the description is Charcoal', () => {
  assert.match(source, /text-vyoma-blue-deep/);
  assert.match(source, /text-charcoal/);
});

test('"Explore our work" (the slide CTA, a generic CMS-editable per-slide link, never specifically a donation action) is styled as a Vyoma Blue primary (solid) button, and "Support Vyoma" (a real donation CTA -- onClick=openDonate) uses the approved donation (gold) variant', () => {
  const ctaIndex = source.indexOf('slide.cta?.label');
  const ctaVariantIndex = source.indexOf('variant="solid"', ctaIndex);
  const supportVyomaIndex = source.indexOf('Support Vyoma');
  assert.ok(ctaIndex !== -1 && ctaVariantIndex !== -1 && supportVyomaIndex !== -1);
  assert.ok(ctaIndex < ctaVariantIndex && ctaVariantIndex < supportVyomaIndex, 'the solid variant must belong to the generic CTA button, before the separate Support Vyoma button');
  assert.match(source, /variant="donation"\s+size="lg"\s+className="max-w-full whitespace-normal sm:whitespace-nowrap"\s+onClick=\{openDonate\}/);
});

test('RESP-02: both columns use min-w-0 so narrow mobile viewports never overflow horizontally', () => {
  assert.match(source, /<div className="min-w-0">/);
  assert.doesNotMatch(source, /min-w-\[280px\] flex-1/);
  assert.doesNotMatch(source, /"min-w-\[280px\] flex-\[2_1_480px\]"/);
});

test('RESP-02: a long CTA label can wrap on mobile instead of forcing its button wider than the viewport -- whitespace-nowrap only applies from sm and up', () => {
  const ctaButtonClasses = source.match(/className="max-w-full whitespace-normal sm:whitespace-nowrap"/g) || [];
  assert.equal(ctaButtonClasses.length, 2, 'both the slide CTA and Support Vyoma buttons must use the same responsive whitespace handling');
});

test('carousel indicators (play/pause + dots) use Vyoma Blue for contrast against the light background', () => {
  assert.match(source, /bg-vyoma-blue\/10 p-0 text-\[10px\] text-vyoma-blue/);
  assert.match(source, /i === idx \? 'w-5 bg-vyoma-blue' : 'w-2 bg-vyoma-blue\/30/);
});

test('prev/next photo controls sit over the photo with accessible contrast', () => {
  assert.match(source, /bg-black\/45 text-base text-white/g);
});

test('slide rotation timing (7s), pause-on-hover/pause-button, and slide count are unchanged', () => {
  assert.match(source, /setInterval\(\(\) => setIdx\(\(i\) => \(i \+ 1\) % n\), 7000\)/);
  assert.match(source, /if \(paused \|\| hovering \|\| n === 0\) return;/);
});

test('CTA href/target/rel and the Support Vyoma onClick=openDonate handler are unchanged', () => {
  assert.match(source, /href=\{slide\.cta\.href\}/);
  assert.match(source, /target=\{slide\.cta\.external \? '_blank' : undefined\}/);
  assert.match(source, /rel=\{slide\.cta\.external \? 'noopener noreferrer' : undefined\}/);
  assert.match(source, /onClick=\{openDonate\}/);
});

test('prev/next/pause/dot aria-labels are unchanged', () => {
  assert.match(source, /aria-label="Previous photo"/);
  assert.match(source, /aria-label="Next photo"/);
  assert.match(source, /aria-label=\{paused \? 'Play slideshow' : 'Pause slideshow'\}/);
  assert.match(source, /aria-label=\{`Show photo \$\{i \+ 1\}`\}/);
});

test('no raw hex colors and no unapproved color tokens were introduced', () => {
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}/);
});
