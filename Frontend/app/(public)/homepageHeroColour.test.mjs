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

test('the STATS/impact-metrics section sits on a white surface with Vyoma Blue link contrast', () => {
  assert.match(source, /<section className="bg-white px-6 py-12/);
});

test('the Impact page link uses Vyoma Blue for accessible contrast', () => {
  assert.match(source, /<Link[\s\S]*?href="\/impact"[\s\S]*?text-vyoma-blue"/);
});

test('the category navigation strip (TOPICS) and compliance trust strip (COMPLIANCE_STRIP) are preserved', () => {
  assert.match(source, /topics\.map/);
  assert.match(source, /COMPLIANCE_STRIP\.items\.map/);
});

test('STATS data mapping, slide composition and section order are preserved', () => {
  assert.match(source, /<HeroCarousel slides=\{active\(HERO_SLIDES\)\} \/>/);
  assert.match(source, /\{stats\.map\(\(s, idx\) => \(/);
  assert.match(source, /<StatCard key=\{s\.label\} value=\{s\.value\} label=\{s\.label\} icon=\{/);
});
