// UI-05 — source-assertion coverage for the navbar height/spacing
// reduction. Header.jsx is a client component wired to Next.js routing and
// a modal context provider, so it isn't rendered here (no React-rendering
// harness exists in this project yet -- see Header.a11y.test.mjs's own
// header comment for the same source-assertion pattern).
import { test } from 'node:test';
// DV-prasanna (9 Dec) added shrink-0 and tighter gaps to the desktop header rows;
// the class-string checks below accept both the old and new spacing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'Header.jsx'), 'utf8');

test('the desktop logo is rendered at a compact height instead of the previous oversized h-[104px]', () => {
  assert.doesNotMatch(source, /h-\[104px\]/);
  const desktopLogoLine = source.split('\n').find((l) => /Vyoma_logo\.png/.test(l) && /width=\{1552\}/.test(l));
  assert.ok(desktopLogoLine, 'expected to find the desktop header logo <Image> line');
  assert.match(desktopLogoLine, /h-9 w-auto xl:h-11|h-10 w-auto sm:h-11/);
});

test('the logo\'s real intrinsic width/height props (1552x754) are preserved on desktop', () => {
  assert.match(source, /width=\{1552\} height=\{754\}/);
});

test('the header uses standard full-width sticky positioning with utility strip and white navbar', () => {
  assert.match(source, /<header className="sticky top-0 z-40">/);
  assert.match(source, /<nav className="border-b border-\[var\(--border-subtle\)\] bg-white\/95 backdrop-blur-sm">/);
});

test('desktop utility cluster, nav-links row, search box, Contact Us link and Donate button are preserved', () => {
  assert.match(source, /hidden (?:shrink-0 )?md:flex items-center gap-3 border-l border-\[var\(--border-subtle\)\] pl-(?:2\.5|3|4)/);
  assert.match(source, /hidden (?:shrink-0 )?md:flex items-center gap-(?:5|3\.5|2) lg:gap-(?:6|5|3)/);
  assert.match(source, /<SearchBox tone="light" \/>/);
  assert.match(source, /<NavLink href=\{CONTACT_LINK\.href\}/);
  assert.match(source, /onClick=\{openDonate\}/);
});

test('the mobile nav panel\'s own logo size, dropdown positioning, and mobile menu toggle/accordion logic are untouched', () => {
  assert.match(source, /h-\[64px\]/);
  assert.match(source, /top-\[calc\(100%\+10px\)\]/);
  assert.match(source, /toggleMobileMenu/);
});
