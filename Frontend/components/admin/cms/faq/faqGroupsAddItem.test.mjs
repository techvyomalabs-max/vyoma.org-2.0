// CMS-01 — regression coverage confirming FaqGroupsForm relies on
// RepeatableList's shared, now-fixed default (cloneLastItem: false) rather
// than ever cloning the previous Q&A pair. No React-rendering harness
// exists in this project (see Header.a11y.test.mjs's own header comment);
// this asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'FaqGroupsForm.jsx'), 'utf8');

test('the inner Q&A list never opts into cloneLastItem -- it inherits the shared, now-blank-by-default "+ Add" behavior', () => {
  assert.doesNotMatch(source, /cloneLastItem/);
  assert.match(source, /newItemTemplate=\{\{ q: '', a: '', note: null, active: true \}\}/, 'a new Q&A item\'s own template must already be blank');
});
