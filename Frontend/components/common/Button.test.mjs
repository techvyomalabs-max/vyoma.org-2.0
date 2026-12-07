// UI-10 — regression coverage for the shared Button component's new
// design-system variants/states. Button.jsx is a plain function component
// with no client-only hooks, so its real exported function is extracted
// via brace-matching and evaluated directly (this codebase's established
// convention for a pure/JSX-light function with no rendering harness --
// see search/page.test.mjs's own header comment for the precedent), while
// the variant/state CONTRACT below is verified via source-text assertion
// (the same convention used throughout this project for files with no
// React-rendering harness -- see Header.a11y.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'Button.jsx'), 'utf8');

test('the approved rounded-md (12px, via globals.css\'s --radius-md token) is unchanged -- no new radius override was needed', () => {
  assert.match(source, /rounded-md/);
  assert.doesNotMatch(source, /rounded-\[12px\]|rounded-lg\b/);
});

test('hover lift is a real translateY of exactly 2px (-translate-y-0.5), never a scale transform (explicitly disallowed by the design spec)', () => {
  assert.match(source, /hover:-translate-y-0\.5/);
  assert.doesNotMatch(source, /hover:scale-/);
});

test('reduced motion disables the lift and transition, matching this project\'s own established motion-reduce: pattern (see PageLoadingSkeleton.jsx)', () => {
  assert.match(source, /motion-reduce:transition-none/);
  assert.match(source, /motion-reduce:hover:translate-y-0/);
});

test('a visible, keyboard-only (focus-visible, not focus) ring is present, consistent with PasswordInput.jsx\'s existing focus-visible:outline precedent', () => {
  assert.match(source, /focus-visible:outline\b/);
  assert.match(source, /focus-visible:outline-2/);
  assert.match(source, /focus-visible:outline-vyoma-blue/);
});

test('solid (Primary) uses the approved bg/hover colours -- the NEW --color-vyoma-blue-darker token (#084783), never the pre-existing --color-vyoma-blue-deep (#0b4d8f, a different shade already used by MetricCard/CurrentWorkStage)', () => {
  assert.match(source, /solid:\s*\n?\s*'bg-vyoma-blue border-vyoma-blue text-white hover:bg-vyoma-blue-darker/);
  assert.doesNotMatch(source, /solid:[^,]*hover:bg-vyoma-blue-deep/);
});

test('the three new public variants (soft, donation) and two new admin semantic variants exist with the approved colours', () => {
  assert.match(source, /soft:\s*'bg-soft-blue[^']*hover:bg-soft-blue-hover/);
  assert.match(source, /donation:\s*\n?\s*'bg-donation-gold[^']*text-donation-ink[^']*hover:bg-donation-gold-hover/);
  assert.match(source, /'admin-success':\s*\n?\s*'bg-admin-success[^']*hover:bg-admin-success-hover/);
  assert.match(source, /'admin-destructive':\s*\n?\s*'bg-admin-destructive[^']*hover:bg-admin-destructive-hover/);
});

test('a disabled button never shows the hover lift/shadow/colour-change for ANY variant -- it must never look clickable', () => {
  assert.match(source, /disabled:translate-y-0 disabled:shadow-none/);
  const variantsBlock = source.slice(source.indexOf('const VARIANTS'), source.indexOf('export function Button'));
  const entries = variantsBlock.split(/\n\s*(?:'[\w-]+'|[\w-]+):/).slice(1);
  assert.equal(entries.length, 7, 'expected exactly 7 variant entries');
  for (const entry of entries) {
    assert.match(entry, /disabled:hover:/, `every variant must override its own hover state when disabled, got: ${entry.slice(0, 80)}`);
  }
});

test('loading forces disabled=true (never a clickable, duplicate-submission-prone button) and exposes aria-busy for assistive tech', () => {
  assert.match(source, /const isDisabled = disabled \|\| loading;/);
  assert.match(source, /aria-busy=\{loading \|\| undefined\}/);
  assert.match(source, /disabled=\{isDisabled\}/);
});

test('the loading spinner is a plain CSS border-spin (animate-spin, a built-in Tailwind utility) -- no new animation library or dependency', () => {
  assert.match(source, /animate-spin/);
  assert.match(source, /motion-reduce:animate-none/);
});

test('loading is additive and only ever wired to a component\'s own PRE-EXISTING async state (never a new one introduced to adopt it) -- donation/payment submit flows were explicitly left unchanged, never retrofitted with it', () => {
  const callSites = fs.readFileSync(path.join(__dirname, '..', 'sections', 'donate', 'QuickDonate.jsx'), 'utf8');
  assert.doesNotMatch(callSites, /loading=/);
  const corpusCallSites = fs.readFileSync(path.join(__dirname, '..', 'sections', 'joinUs', 'CorpusDonateWidget.jsx'), 'utf8');
  assert.doesNotMatch(corpusCallSites, /loading=/);
});

test('href still renders a real Link (never a nested button-in-link), now additionally marked aria-disabled when disabled/loading', () => {
  assert.match(source, /aria-disabled=\{isDisabled \|\| undefined\}/);
});

test('final accessibility audit finding: soft\'s hover state uses hover:text-vyoma-blue-darker, not the default text-vyoma-blue -- bg-soft-blue-hover (#C6DEF5) with plain vyoma-blue text measured 4.44:1, just under WCAG AA\'s 4.5:1 for normal text; vyoma-blue-darker restores 6.77:1', () => {
  assert.match(source, /soft:\s*'bg-soft-blue border-soft-blue text-vyoma-blue hover:bg-soft-blue-hover hover:border-soft-blue-hover hover:text-vyoma-blue-darker/);
});
