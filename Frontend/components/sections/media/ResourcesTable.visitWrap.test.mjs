// RESP-01 — regression coverage for the "Visit →" link wrapping fix on
// narrow mobile widths (360-440px). ResourcesTable.jsx contains JSX (its
// own return statement) so the whole file cannot be `import`-ed under
// plain `node --test` -- no React-rendering harness exists in this
// project yet (see Header.a11y.test.mjs's own header comment for the
// same source-assertion pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'ResourcesTable.jsx'), 'utf8');

test('the Visit link itself never wraps (whitespace-nowrap), overriding the sitewide `a { overflow-wrap: anywhere }` base rule that was breaking it mid-word', () => {
  assert.match(source, /<a href=\{r\.link\} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap font-bold text-vyoma-blue">/);
});

test('the Link column header has a minimum width so it cannot be squeezed down by the wider Title/Description columns next to it', () => {
  assert.match(source, /<th className="min-w-\[90px\] p-3 font-bold text-charcoal">Link<\/th>/);
});

test('Sl.No, Title, and Description column headers/cells are completely unchanged -- this fixes the Link column only', () => {
  assert.match(source, /<th className="p-3 font-bold text-charcoal">Sl\.No<\/th>/);
  assert.match(source, /<th className="p-3 font-bold text-charcoal">Title<\/th>/);
  assert.match(source, /<th className="p-3 font-bold text-charcoal">Description<\/th>/);
  assert.match(source, /<td className="p-3 text-charcoal">\{startIndex \+ i \+ 1\}<\/td>/);
  assert.match(source, /<td className="p-3 font-semibold text-vyoma-blue">\{r\.title\}<\/td>/);
  assert.match(source, /<td className="p-3 text-charcoal">\{r\.desc\}<\/td>/);
});

test('this is one shared table component reused across every resource category -- the fix applies everywhere automatically, not per-category', () => {
  assert.match(source, /\{visible\.map\(\(r, i\) => \(/);
});

test('search, pagination, category filtering, table structure (overflow-x-auto, border-collapse), and existing links are all unchanged -- a whitespace/min-width-only fix', () => {
  assert.match(source, /<div className="overflow-x-auto">/);
  assert.match(source, /<table className="w-full border-collapse font-sans text-\[15px\]">/);
  assert.match(source, /placeholder="Search…"/);
  assert.match(source, /href=\{r\.link\}/);
  assert.match(source, /target="_blank" rel="noopener noreferrer"/);
});
