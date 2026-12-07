// UI-10 — regression coverage for ConfirmDialog's admin-destructive colour
// correction. This is the single shared confirmation dialog every
// destructive admin action (delete a repeatable item, remove a file,
// replace a live image) already routes through via its `danger` prop, so
// fixing its colour here covers all of them at once -- no need to edit
// each call site individually. No React-rendering harness exists in this
// project (see Header.a11y.test.mjs's own header comment); this asserts
// the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'ConfirmDialog.jsx'), 'utf8');

test('a danger (destructive) confirm button uses the approved admin-destructive colour and its hover shade, never the generic Tailwind red-600', () => {
  assert.match(source, /danger \? 'bg-admin-destructive hover:bg-admin-destructive-hover'/);
  assert.doesNotMatch(source, /bg-red-600/);
});

test('the non-danger confirm button is left exactly as before (bg-vyoma-blue), since it is not necessarily a "success" action at every call site', () => {
  assert.match(source, /: 'bg-vyoma-blue hover:bg-vyoma-blue-darker'/);
});

test('both Cancel and Confirm buttons have a visible keyboard focus-visible ring', () => {
  const buttons = source.match(/<button[\s\S]*?<\/button>/g) || [];
  assert.equal(buttons.length, 2);
  for (const btn of buttons) {
    assert.match(btn, /focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue/);
  }
});

test('the danger prop, confirmLabel, title/message rendering, and onConfirm/onCancel wiring are all unchanged -- this is a colour-only fix', () => {
  assert.match(source, /danger = true/);
  assert.match(source, /\{confirmLabel\}/);
  assert.match(source, /onClick=\{onConfirm\}/);
  assert.match(source, /onClick=\{onCancel\}/);
});
