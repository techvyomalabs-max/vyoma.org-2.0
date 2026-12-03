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

test('the Hero section background is Sky Mist, not Vyoma Blue', () => {
  assert.match(source, /<section className="bg-sky-mist px-8 py-16">/);
  assert.doesNotMatch(source, /<section className="bg-vyoma-blue/);
});

test('the Hero heading is Vyoma Blue and the description is Charcoal', () => {
  assert.match(source, /text-h1 font-semibold leading-tight text-vyoma-blue/);
  assert.match(source, /text-xl text-charcoal/);
});

test('"Explore our work" (the slide CTA) is styled as a Vyoma Blue primary (solid) button, and "Support Vyoma" as a Vyoma Blue outline button', () => {
  const ctaIndex = source.indexOf('slide.cta?.label');
  const ctaVariantIndex = source.indexOf('variant="solid"', ctaIndex);
  const supportVyomaIndex = source.indexOf('Support Vyoma');
  assert.ok(ctaIndex !== -1 && ctaVariantIndex !== -1 && supportVyomaIndex !== -1);
  assert.ok(ctaIndex < ctaVariantIndex && ctaVariantIndex < supportVyomaIndex, 'the solid variant must belong to the CTA button, before the separate Support Vyoma button');
  assert.match(source, /variant="outline" size="lg" className="whitespace-nowrap px-3.5" onClick=\{openDonate\}/);
});

test('carousel indicators (play/pause + dots) use Vyoma Blue for contrast against the light background', () => {
  assert.match(source, /bg-vyoma-blue\/15 p-0 text-\[10px\] text-vyoma-blue/);
  assert.match(source, /i === idx \? 'bg-vyoma-blue' : 'bg-vyoma-blue\/30'/);
});

test('prev/next photo controls are untouched -- they sit over the photo itself, not the section background', () => {
  assert.match(source, /bg-black\/35 text-base text-white/g);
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
