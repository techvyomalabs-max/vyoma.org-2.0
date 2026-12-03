// UI-05 — source-assertion coverage for the navbar height/spacing
// reduction. Header.jsx is a client component wired to Next.js routing and
// a modal context provider, so it isn't rendered here (no React-rendering
// harness exists in this project yet -- see Header.a11y.test.mjs's own
// header comment for the same source-assertion pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'Header.jsx'), 'utf8');

test('the desktop logo is rendered at a compact height (h-16, matching the mobile nav panel\'s own existing logo size) instead of the previous oversized h-[104px]', () => {
  assert.doesNotMatch(source, /h-\[104px\]/);
  const desktopLogoLine = source.split('\n').find((l) => /logo-white\.png/.test(l) && /width=\{208\}/.test(l) && !/h-\[64px\]/.test(l));
  assert.ok(desktopLogoLine, 'expected to find the desktop header logo <Image> line');
  assert.match(desktopLogoLine, /h-16 w-auto/);
});

test('the logo\'s real intrinsic width/height props (208x101) are unchanged -- only the rendered CSS height shrank, aspect ratio is preserved automatically', () => {
  assert.match(source, /width=\{208\} height=\{101\}/);
});

test('the nav row\'s own vertical padding was tightened (py-3, not the previous py-4) to reduce excess navbar height', () => {
  assert.match(source, /<nav className="relative flex flex-col justify-center gap-2\.5 bg-vyoma-blue px-8 py-3 border-b border-white\/25">/);
});

test('the logo stays vertically centered in its row (items-center), and nav-link spacing (gap-7), the search box, Contact Us link and Donate button are unchanged', () => {
  assert.match(source, /flex flex-wrap items-center justify-between gap-3/);
  assert.match(source, /hidden md:flex relative z-10 items-center justify-end gap-7 flex-wrap/);
  assert.match(source, /<SearchBox \/>/);
  assert.match(source, /<NavLink href=\{CONTACT_LINK\.href\}/);
  assert.match(source, /onClick=\{openDonate\}/);
});

test('the mobile nav panel\'s own logo size, dropdown positioning, and mobile menu toggle/accordion logic are untouched', () => {
  assert.match(source, /h-\[64px\]/);
  assert.match(source, /top-\[calc\(100%\+10px\)\]/);
  assert.match(source, /toggleMobileMenu/);
});
