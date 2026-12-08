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

test('nav is now a flex ROW (items-center), not flex-col -- the actual root cause of the bug (centering two stacked rows as a block, leaving the logo -- present only in row one -- above true center)', () => {
  assert.match(source, /<nav className="relative z-40 flex items-center gap-3 bg-vyoma-blue px-8 py-3 border-b border-white\/25">/);
  assert.doesNotMatch(source, /flex-col justify-center gap-2\.5 bg-vyoma-blue/);
});

test('the logo is a direct flex child of nav (a sibling of the two-row column), not nested inside the first row -- this is what lets it span and center across the COMPLETE navbar height, including the second nav-links row', () => {
  const navOpenIndex = source.indexOf('<nav className="relative z-40 flex items-center gap-3');
  const logoLinkIndex = source.indexOf('<Link href="/" className="relative z-10 shrink-0">', navOpenIndex);
  const columnDivIndex = source.indexOf("flex min-w-0 flex-1 flex-col justify-center gap-2.5", navOpenIndex);
  assert.ok(navOpenIndex !== -1 && logoLinkIndex !== -1 && columnDivIndex !== -1);
  assert.ok(logoLinkIndex < columnDivIndex, 'the logo Link must appear before the two-row column div, as nav\'s own direct children');
});

test('the two existing rows (desktop cluster/mobile toggle, and the desktop nav-links row) are both now inside that column, stacked exactly as before (same gap-2.5)', () => {
  assert.match(source, /<div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center gap-2\.5">/);
});

test('centering uses only plain flexbox alignment -- no arbitrary margins, no absolute/fixed positioning, and no CSS transforms were introduced on the logo or its new wrapper', () => {
  const navOpenIndex = source.indexOf('<nav className="relative z-40 flex items-center gap-3');
  // Scoped to the logo + its wrapper specifically (not the whole Header()
  // body) -- UI-10 deliberately added a hover:-translate-y-0.5 lift to the
  // navbar's own Donate button later in this same function, which is an
  // approved, intentional design-spec change, not a logo-centering
  // regression this test should flag.
  const mobilePanelIndex = source.indexOf('<div className="hidden md:flex flex-wrap items-center justify-end gap-5">');
  const headerSection = source.slice(navOpenIndex, mobilePanelIndex);
  assert.doesNotMatch(headerSection, /\bmt-\[| \bmb-\[|\btranslate-y|\btransform\b/);
  // The only `absolute` elements inside Header() itself remain the
  // pre-existing decorative cloud watermark layer -- never the logo.
  const absoluteMatches = headerSection.match(/className="[^"]*\babsolute\b[^"]*"/g) || [];
  for (const cls of absoluteMatches) {
    assert.ok(cls.includes('pointer-events-none') || cls === 'className="absolute"', `unexpected new absolute-positioned element: ${cls}`);
  }
});

test('the logo stays on the left (first child of a left-to-right flex row) -- never horizontally centered, and never horizontally centered across the page (no mx-auto / justify-center on nav or the logo link)', () => {
  assert.doesNotMatch(source, /<nav className="[^"]*justify-center[^"]*"/);
  assert.doesNotMatch(source, /<Link href="\/" className="[^"]*mx-auto[^"]*">\s*<Image src="\/images\/logo-white\.png"/);
});

test('the 64px logo height and its real intrinsic 208x101 aspect-ratio props are unchanged; the reduced navbar padding (py-3) from UI-05 is preserved', () => {
  assert.match(source, /<Image src="\/images\/logo-white\.png" alt="Vyoma" width=\{208\} height=\{101\} className="h-16 w-auto" \/>/);
  assert.match(source, /px-8 py-3 border-b border-white\/25/);
});

test('search, Contact Us, Donate, the desktop nav-links row, dropdown positioning and the mobile toggle/panel are all untouched by this restructure', () => {
  assert.match(source, /<SearchBox \/>/);
  assert.match(source, /<NavLink href=\{CONTACT_LINK\.href\}/);
  assert.match(source, /onClick=\{openDonate\}/);
  assert.match(source, /<div ref=\{navRowRef\} className="hidden md:flex items-center justify-end gap-7 flex-wrap">/);
  assert.match(source, /top-\[calc\(100%\+10px\)\]/);
  assert.match(source, /toggleMobileMenu/);
  assert.match(source, /h-\[64px\]/);
});
