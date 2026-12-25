// BLOG-05 — regression coverage for the Most Recent article author-bio
// table layout (reference: why-sanskrit-is-not-finished-it-is-alive). A
// CSS-only correction under the existing shared `.prose-blog` class, so
// it applies to every article using the same migrated author-table
// pattern, not just the reference one. No React-rendering/CSS-rendering
// harness exists in this project; this asserts the real source rules on
// disk (the same convention used throughout this codebase for CSS-only
// fixes -- see globals.overflowFix.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'globals.css'), 'utf8');

test('author photos (<img> inside the migrated bio table) are forced to a consistent, circular, cover-fit size -- never stretched, never varying per author\'s native dimensions', () => {
  assert.match(source, /\.prose-blog table img \{[^}]*width: 56px;[^}]*height: 56px;[^}]*border-radius: 9999px;[^}]*object-fit: cover;[^}]*\}/s);
});

test('author name/role cells are centered with consistent vertical rhythm, and name/role colours match the same convention used by every other person-card on the site (vyoma-blue name, muted charcoal role)', () => {
  assert.match(source, /\.prose-blog table td \{[^}]*text-align: center;[^}]*vertical-align: top;[^}]*\}/s);
  assert.match(source, /\.prose-blog table td strong \{[^}]*color: var\(--color-vyoma-blue\);/s);
  assert.match(source, /\.prose-blog table td em \{[^}]*color: var\(--color-charcoal\);[^}]*font-style: normal;/s);
});

test('the default <figure> margin (1em 40px) that misaligned the author block against the paragraphs below it is neutralized, scoped to .prose-blog only', () => {
  assert.match(source, /\.prose-blog figure \{\s*margin: 0 0 1\.25em;\s*\}/);
});

test('paragraph spacing is given a consistent, explicit rhythm (never relying on inconsistent browser UA defaults), with no trailing margin on the last paragraph', () => {
  assert.match(source, /\.prose-blog p \{\s*margin: 0 0 1\.25em;\s*\}/);
  assert.match(source, /\.prose-blog p:last-child \{\s*margin-bottom: 0;\s*\}/);
});

test('this works for any number of authors (N <td> columns in the same table row) -- no hardcoded column count, no per-article special case', () => {
  const blockStart = source.indexOf('.prose-blog table td {');
  const blockEnd = source.indexOf('.prose-blog p {');
  const block = source.slice(blockStart, blockEnd);
  assert.doesNotMatch(block, /nth-child|first-child|last-child/);
});

test('the existing table horizontal-scroll-safety rule (display:block/overflow-x:auto, for wide data tables like the Ganesa-puja leaf table) is unchanged', () => {
  assert.match(source, /\.prose-blog table \{\s*display: block;\s*max-width: 100%;\s*overflow-x: auto;\s*\}/);
});

test('the separate, already-approved .legal-content paragraph spacing (Privacy/Terms) is untouched and still wins on those two pages (same specificity, later in source order)', () => {
  const newRuleIndex = source.indexOf('.prose-blog p {');
  const legalRuleIndex = source.indexOf('.legal-content p {');
  assert.ok(newRuleIndex !== -1 && legalRuleIndex !== -1 && newRuleIndex < legalRuleIndex, 'the legal-content rule must still appear after (and so still win over) the new prose-blog rule for pages using both classes');
  assert.match(source, /\.legal-content p \{\s*margin-bottom: 16px;\s*\}/);
});
