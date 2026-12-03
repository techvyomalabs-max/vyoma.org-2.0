// UI-01/02/03 — source-assertion coverage for the shared auth layout shell.
// No React-rendering harness exists in this project for full components
// (see ResourcesTable.wiring.test.mjs's own header comment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'AuthLayout.jsx'), 'utf8');

test('uses the one real, existing Vyoma logo asset, never a placeholder or a different file', () => {
  assert.match(source, /src="\/images\/logo-white\.png"/);
  assert.match(source, /alt="Vyoma"/);
});

test('preserves the logo\'s real aspect ratio (208x101, the exact dimensions already used in Header.jsx) rather than a distorted/guessed ratio', () => {
  assert.match(source, /width=\{208\}/);
  assert.match(source, /height=\{101\}/);
});

test('only uses existing Vyoma brand color tokens (vyoma-blue/sky-mist/charcoal/border-subtle/shadow-card) -- no hardcoded hex colors', () => {
  assert.match(source, /bg-vyoma-blue/);
  assert.match(source, /bg-sky-mist/);
  assert.match(source, /shadow-card/);
  assert.match(source, /border-\[var\(--border-subtle\)\]/);
  // No raw hex colors anywhere -- every color must be an existing named
  // Tailwind/CSS-variable token, never an invented one-off value.
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}/);
});

test('text/background color utilities are drawn only from the approved Vyoma palette (vyoma-blue, sky-mist, charcoal, white) plus existing neutral tokens -- every bg-*/text-* color class present belongs to this allowed set', () => {
  const approvedColorWords = ['white', 'vyoma-blue', 'vyoma-blue-deep', 'sky-mist', 'charcoal', 'transparent'];
  const colorUtilities = source.match(/\b(?:bg|text)-(?!\[|h[123]\b|sm\b|base\b|lg\b|xl\b)[a-z][a-z0-9-]*/g) || [];
  for (const utility of colorUtilities) {
    const word = utility.replace(/^(?:bg|text)-/, '');
    assert.ok(
      approvedColorWords.includes(word),
      `"${utility}" is not one of the approved Vyoma color tokens (${approvedColorWords.join(', ')})`
    );
  }
  assert.ok(colorUtilities.length > 0, 'expected at least one color utility to actually be checked');
});

test('the card uses the same elevated-card convention already established by Modal.jsx (rounded-lg, border, shadow) -- not an invented new style', () => {
  assert.match(source, /rounded-lg/);
  assert.match(source, /border border-\[var\(--border-subtle\)\]/);
});

test('exports shared AUTH_INPUT_CLASS/EmailField/AuthHeading/AuthDescription for all three auth pages to reuse, rather than each page duplicating its own copy', () => {
  assert.match(source, /export const AUTH_INPUT_CLASS/);
  assert.match(source, /export function EmailField/);
  assert.match(source, /export function AuthHeading/);
  assert.match(source, /export function AuthDescription/);
});
