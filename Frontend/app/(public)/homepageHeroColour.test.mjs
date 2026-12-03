// UI-04 — source-assertion coverage for the homepage STATS/Impact-link
// section's colour differentiation (part of the same visual "Hero" block
// as HeroCarousel.jsx, management-approved Option 1: Vyoma Blue Navbar +
// Sky Mist Hero Section). No React-rendering harness exists in this
// project for full components (see ResourcesTable.wiring.test.mjs's own
// header comment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('the STATS/impact-metrics section background is Sky Mist, not Vyoma Blue', () => {
  assert.match(source, /<section className="bg-sky-mist px-8 pb-14 pt-10">/);
});

test('the Impact page link and its surrounding text are Vyoma Blue / Charcoal, not white-on-light (an invisible-contrast regression)', () => {
  assert.match(source, /className="mt-5 text-center font-sans text-base text-charcoal"/);
  assert.match(source, /<Link href="\/impact" className="text-vyoma-blue underline">/);
});

test('the category navigation strip (TOPICS, already Sky Mist) and the donation information strip (COMPLIANCE_STRIP, Vyoma Blue) are preserved exactly, untouched by this task', () => {
  assert.match(source, /<section className="flex flex-wrap justify-center gap-3 bg-sky-mist px-8 py-7">/);
  assert.match(source, /<section className="bg-vyoma-blue px-8 py-6">/);
});

test('STATS data mapping, slide composition and section order are unchanged -- this is a colour-only edit', () => {
  assert.match(source, /<HeroCarousel slides=\{active\(HERO_SLIDES\)\} \/>/);
  assert.match(source, /\{active\(STATS\)\.map\(\(s\) => \(/);
  assert.match(source, /<StatCard key=\{s\.label\} value=\{s\.value\} label=\{s\.label\} \/>/);
});
