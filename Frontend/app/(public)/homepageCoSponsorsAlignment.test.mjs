// UI-05 — source-assertion + logic coverage for the dynamic, centered
// Co-Sponsors layout. No React-rendering harness exists in this project
// for full components (see Header.a11y.test.mjs's own header comment), so
// the actual pixel-level centering for each sponsor count still requires
// operator manual QA in a real browser -- this locks in the structural
// contract (flex-wrap + justify-center, no hardcoded count, CMS-driven
// filtering) that makes that centering work for any number of sponsors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toActiveContentArray } from '../../lib/contentArrays.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('the Co-Sponsors heading and logo row are both centered (not left-anchored as before), inside the same max-w-[1100px] container convention every other homepage section uses', () => {
  const sectionIndex = source.indexOf('Co-Sponsors');
  const nearby = source.slice(sectionIndex - 300, sectionIndex + 400);
  assert.match(nearby, /mx-auto flex max-w-\[1100px\] flex-col items-center gap-2\.5/);
  assert.doesNotMatch(nearby, /items-start/);
});

test('the logo row uses flex-wrap + justify-center -- the standard CSS mechanism that keeps every row centered (including a trailing incomplete row) for any number of sponsors, with no per-count logic', () => {
  const sectionIndex = source.indexOf('Co-Sponsors');
  const nearby = source.slice(sectionIndex, sectionIndex + 400);
  assert.match(nearby, /flex w-full flex-wrap items-center justify-center gap-5/);
});

test('sponsor count is never hardcoded -- rendering is a plain .map() over the CMS-driven, active-filtered SPONSORS array', () => {
  const sectionIndex = source.indexOf('Co-Sponsors');
  const nearby = source.slice(sectionIndex, sectionIndex + 400);
  assert.match(nearby, /\{active\(SPONSORS\)\.map\(\(s\) => \(/);
  assert.doesNotMatch(nearby, /SPONSORS\[0\]|SPONSORS\.slice|SPONSORS\.length (?:===|==|>|<)/);
});

test('SponsorLogo itself is untouched -- original aspect ratio (CMS width/height), image src/alt, and website link are preserved', () => {
  assert.match(source, /style=\{\{ width: s\.width, height: s\.height, background: s\.bg \}\}/);
  assert.match(source, /src=\{s\.logo\?\.url\}/);
  assert.match(source, /className="max-h-full max-w-full object-contain"/);
  assert.match(source, /href=\{s\.website\}/);
});

test('the active-filter helper this layout relies on behaves correctly for 1, 2, 3, 4, 5, 6, 7 and 10 sponsors (no DB records touched -- synthetic data only)', () => {
  for (const n of [1, 2, 3, 4, 5, 6, 7, 10]) {
    const synthetic = Array.from({ length: n }, (_, i) => ({ name: `Sponsor ${i + 1}`, active: true }));
    const result = toActiveContentArray(synthetic);
    assert.equal(result.length, n, `expected exactly ${n} active sponsors to pass through unchanged`);
  }
});

test('an inactive sponsor is correctly excluded (so a removed/disabled sponsor leaves no placeholder gap) regardless of how many total sponsors exist', () => {
  const synthetic = Array.from({ length: 7 }, (_, i) => ({ name: `Sponsor ${i + 1}`, active: i !== 3 }));
  const result = toActiveContentArray(synthetic);
  assert.equal(result.length, 6);
  assert.ok(!result.some((s) => s.name === 'Sponsor 4'));
});
