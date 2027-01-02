// BUG-02: the Volunteers page's Openings summary card is shown only when
// there is at least one real opening; the remaining cards stay aligned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'volunteers', 'page.js'), 'utf8');

test('the Openings card needs at least one active opening (never a "0" card), and its count is the real number', () => {
  assert.match(source, /VOLUNTEER_OPENINGS\.length > 0 && Boolean\(text\.openingsEyebrow \|\| text\.openingsLabel\)/);
  assert.match(source, /<SummaryCard href="#volunteer-requirements" eyebrow=\{text\.openingsEyebrow\} label=\{text\.openingsLabel\} count=\{VOLUNTEER_OPENINGS\.length\} \/>/);
  // the requirements section it links to is rendered under the same condition
  assert.match(source, /\{VOLUNTEER_OPENINGS\.length > 0 && \(/);
});

test('an odd number of cards (e.g. 3 without Openings) lets the last card span the 2-column mobile row, then 1 column from sm', () => {
  assert.match(source, /cardCount > 1 && cardCount % 2 === 1 \? ' \[&>\*:last-child\]:col-span-2 sm:\[&>\*:last-child\]:col-span-1' : ''/);
  assert.match(source, /smGridCols\(cardCount, 4\)/);
});
