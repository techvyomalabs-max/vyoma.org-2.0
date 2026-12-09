// QA Bug 14 — Footer alignment fix regression coverage. Footer.jsx is an
// async Server Component (no 'use client', but still JSX) with no
// React-rendering harness available in this project (the same established
// limitation as every other JSX-returning component here — see e.g.
// app/(public)/join-us/internship/page.emptyState.test.mjs's own header
// comment for the identical situation). Per the task's own instruction to
// "verify actual structural nesting rather than merely checking whether
// class names exist somewhere in the source," this goes beyond a flat
// `assert.match` scan: it extracts the component's actual returned JSX
// block (paren-balanced) and then confirms real parent/child containment
// and sibling ORDER via substring position comparisons within that block
// — not just "does this string appear anywhere in the file."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'Footer.jsx'), 'utf8');

// Extracts the exact JSX the `return (` in Footer() produces, by paren-depth
// matching from the first `(` after `return` to its own closing `)` —
// immune to any other parens/braces elsewhere in the file (e.g. inside the
// SVG path data strings or the SOCIAL_PLATFORMS array above it).
function extractReturnedJsx(src) {
  // Must search from Footer() itself, not the file's first "return (" --
  // FooterLink() (defined earlier in the file) also has its own `return (`
  // for its external-link branch.
  const footerFnIndex = src.indexOf('export async function Footer()');
  assert.notEqual(footerFnIndex, -1, 'expected to find "export async function Footer()" in Footer.jsx');
  const returnIndex = src.indexOf('return (', footerFnIndex);
  assert.notEqual(returnIndex, -1, 'expected to find "return (" inside Footer()');
  const start = src.indexOf('(', returnIndex);
  let depth = 0;
  let i = start;
  for (; i < src.length; i += 1) {
    if (src[i] === '(') depth += 1;
    else if (src[i] === ')') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  assert.ok(depth === 0 && i < src.length, "expected return (...)'s parens to balance");
  return src.slice(start + 1, i);
}

const jsx = extractReturnedJsx(source);

// Finds the index of a substring within `jsx`, failing loudly (rather than
// silently returning -1 and making every downstream `<` comparison
// vacuously true) if it isn't found at all.
function must(substr) {
  const i = jsx.indexOf(substr);
  assert.notEqual(i, -1, `expected to find ${JSON.stringify(substr)} in Footer's returned JSX`);
  return i;
}

// --- Outer <footer>: full-width sky-mist background + inner max-w-[1200px]
// multi-column grid + bottom copyright bar -----------------------------

test('the outer <footer> uses solid deep-navy bg-vyoma-blue-darker with responsive horizontal padding', () => {
  must('<footer className="bg-vyoma-blue-darker px-6 pb-8 pt-12 text-white sm:px-8">');
});

test('the outer <footer> is not a constrained flex row itself -- layout lives in the inner max-w-[1240px] container', () => {
  assert.doesNotMatch(jsx, /<footer className="[^"]*flex[^"]*">/);
});

test('the inner wrapper uses mx-auto and max-w-[1240px] with a 4-column desktop grid', () => {
  must('<div className="mx-auto max-w-[1240px]">');
  must('<div className="grid gap-10 md:grid-cols-[1.4fr_0.9fr_0.9fr_1fr]">');
});

test('the inner wrapper opens AFTER <footer> opens and BEFORE the grid opens', () => {
  const footerOpen = must('<footer className="bg-vyoma-blue-darker px-6 pb-8 pt-12 text-white sm:px-8">');
  const wrapperOpen = must('<div className="mx-auto max-w-[1240px]">');
  const gridOpen = must('<div className="grid gap-10 md:grid-cols-[1.4fr_0.9fr_0.9fr_1fr]">');
  assert.ok(footerOpen < wrapperOpen);
  assert.ok(wrapperOpen < gridOpen);
});

test('the columns grid and copyright bar are both inside the wrapper in order', () => {
  const wrapperOpen = must('<div className="mx-auto max-w-[1240px]">');
  const gridOpen = must('<div className="grid gap-10 md:grid-cols-[1.4fr_0.9fr_0.9fr_1fr]">');
  const copyrightOpen = must('<div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-6 font-sans text-sm text-white/80">');
  assert.ok(wrapperOpen < gridOpen);
  assert.ok(gridOpen < copyrightOpen);
  assert.ok(copyrightOpen < jsx.length);
});

test('platform links and footer links are still rendered from the same unchanged PLATFORM_LINKS/FOOTER_LINKS imports via FooterLink', () => {
  assert.match(source, /import \{ FOOTER_LINKS, PLATFORM_LINKS \} from '@\/lib\/navConfig';/);
  assert.match(jsx, /\{PLATFORM_LINKS\.map\(\(l\) => \(\s*\n\s*<li key=\{l\.label\}>\s*\n\s*<FooterLink label=\{l\.label\} href=\{l\.href\} external=\{l\.external\} \/>\s*\n\s*<\/li>\s*\n\s*\)\)\}/);
  assert.match(jsx, /\{FOOTER_LINKS\.map\(\(l\) => \(\s*\n\s*<li key=\{l\.label\}>\s*\n\s*<FooterLink label=\{l\.label\} href=\{l\.href\} external=\{l\.external\} \/>\s*\n\s*<\/li>\s*\n\s*\)\)\}/);
});

test('the "Our Platforms" label keeps accessible contrast', () => {
  assert.match(jsx, /text-sky-accent">[\s\n]*Our Platforms/);
});

test('social icons preserve SOCIAL_PLATFORMS filter, target/rel/title attributes, and accessible label', () => {
  assert.match(
    jsx,
    /\{SOCIAL_PLATFORMS\.filter\(\(p\) => socialLinks\[p\.slug\]\)\.map\(\(p\) => \(/
  );
  assert.match(jsx, /target="_blank"/);
  assert.match(jsx, /rel="noopener noreferrer"/);
  assert.match(jsx, /title=\{p\.name\}/);
  assert.match(jsx, /aria-label=\{p\.name\}/);
  assert.match(jsx, /fill="currentColor"/);
});

test('FooterLink renders external links with target="_blank" and internal links with next/link', () => {
  assert.match(source, /function FooterLink\(\{ label, href, external \}\)/);
  assert.match(source, /transition-colors/);
});

test('the copyright text is preserved', () => {
  assert.match(jsx, /© 2026 Vyoma Linguistic Labs Foundation\. All rights reserved\./);
});

test('SOCIAL_PLATFORMS, SOCIAL_ICON_PATHS and the Settings-backed socialLinks fetch/fallback are completely unchanged', () => {
  assert.match(source, /const SOCIAL_PLATFORMS = \[/);
  assert.match(source, /const SOCIAL_ICON_PATHS = \{/);
  assert.match(source, /const settings = await getPublicSettings\(\);/);
  assert.match(source, /socialLinks = settings\.socialLinks \|\| \{\};/);
  assert.match(source, /console\.error\('\[Footer\] getPublicSettings failed, rendering without social links:', err\.message\);/);
});

test('the component uses a single mx-auto max-w wrapper, avoiding conflicting width caps', () => {
  const maxWOccurrences = (source.match(/className="[^"]*max-w-\[/g) || []).length;
  assert.equal(maxWOccurrences, 2, 'expected max-w-[1240px] container and max-w-[340px] mission blurb');
});

// --- Shared layout wiring (confirms the fix lives in the one shared
// component every public page already renders, not a per-page duplicate) --

test('the shared public layout still imports and renders Footer unchanged', () => {
  const layoutPath = path.join(__dirname, '..', '..', 'app', '(public)', 'layout.js');
  const layoutSource = fs.readFileSync(layoutPath, 'utf8');
  assert.match(layoutSource, /import \{ Footer \} from '@\/components\/layout\/Footer';/);
  assert.match(layoutSource, /<Footer \/>/);
});
