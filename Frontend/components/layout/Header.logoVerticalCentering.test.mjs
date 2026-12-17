// DV-prasanna (9 Dec) added shrink-0 and tighter gaps to the desktop nav row;
// the class-string checks below accept both the old and new spacing.
// UI-06 — source-assertion coverage for the desktop navbar logo's vertical
// centering fix. Header.jsx is a client component wired to Next.js routing
// and a modal context provider, so it isn't rendered here (no
// React-rendering harness exists in this project yet -- see
// Header.a11y.test.mjs's own header comment for the same source-assertion
// pattern). The actual pixel-level vertical centering still requires
// operator manual QA in a real browser -- this locks in the structural
// contract (plain flexbox, no margins/absolute positioning/transforms) that
// makes it work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'Header.jsx'), 'utf8');

test('header/nav uses standard sticky full-width white header flex ROW (items-center)', () => {
  assert.match(source, /<header className="sticky top-0 z-40">/);
  assert.match(source, /<nav className="border-b border-\[var\(--border-subtle\)\] bg-white\/95 backdrop-blur-sm">/);
  assert.match(source, /max-w-\[1240px\] items-center justify-between gap-(?:2|4)/);
  assert.doesNotMatch(source, /flex-col justify-center gap-2\.5 bg-vyoma-blue/);
});

test('the logo is the first flex child of the header row before the nav row', () => {
  const navOpenIndex = source.indexOf('<nav className="border-b');
  const logoLinkIndex = source.indexOf('<Link', navOpenIndex);
  const navRowIndex = source.indexOf('<div ref={navRowRef}', navOpenIndex);
  assert.ok(navOpenIndex !== -1 && logoLinkIndex !== -1 && navRowIndex !== -1);
  assert.ok(logoLinkIndex < navRowIndex);
});

test('the desktop nav links live inside navRowRef', () => {
  assert.match(source, /<div ref=\{navRowRef\} className="hidden (?:shrink-0 )?md:flex items-center gap-(?:5|3\.5|2) lg:gap-(?:6|5|3)(?: xl:gap-[56])?">/);
});

test('centering uses only plain flexbox alignment -- no arbitrary margins or transforms on the logo', () => {
  const navOpenIndex = source.indexOf('<nav className="border-b');
  const navRowIndex = source.indexOf('<div ref={navRowRef}');
  const headerSection = source.slice(navOpenIndex, navRowIndex);
  assert.doesNotMatch(headerSection, /\bmt-\[| \bmb-\[|\btranslate-y|\btransform\b|\babsolute\b/);
});

test('the logo stays on the left, never horizontally centered', () => {
  assert.doesNotMatch(source, /<nav className="[^"]*justify-center[^"]*"/);
  assert.doesNotMatch(source, /<Link[^>]*className="[^"]*mx-auto[^"]*">\s*<Image src="\/images\/Vyoma_logo\.png"/);
});

test('the compact logo height and intrinsic 1552x754 aspect-ratio props are preserved on desktop', () => {
  assert.match(source, /<Image src="\/images\/Vyoma_logo\.png" alt="Vyoma" width=\{1552\} height=\{754\} priority className="(?:h-9 w-auto xl:h-11|h-10 w-auto sm:h-11)" \/>/);
  assert.match(source, /backdrop-blur-sm/);
});

test('search, Contact Us, Donate, the desktop nav-links row, dropdown positioning and the mobile toggle/panel are preserved', () => {
  assert.match(source, /<SearchBox tone="light" \/>/);
  assert.match(source, /<NavLink href=\{CONTACT_LINK\.href\}/);
  assert.match(source, /onClick=\{openDonate\}/);
  assert.match(source, /<div ref=\{navRowRef\} className="hidden (?:shrink-0 )?md:flex items-center gap-(?:5|3\.5|2) lg:gap-(?:6|5|3)(?: xl:gap-[56])?">/);
  assert.match(source, /top-\[calc\(100%\+10px\)\]/);
  assert.match(source, /toggleMobileMenu/);
  assert.match(source, /h-\[64px\]/);
});
