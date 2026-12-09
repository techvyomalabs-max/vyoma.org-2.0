// UI-04 — source-assertion coverage for the six homepage impact metric
// cards' colour refinement (light surface, Vyoma Blue numbers, Charcoal
// labels). No React-rendering harness exists in this project for full
// components (see ResourcesTable.wiring.test.mjs's own header comment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'StatCard.jsx'), 'utf8');

test('uses a rounded-xl light surface convention (white, border-subtle, shadow-card)', () => {
  assert.match(source, /rounded-xl border border-\[var\(--border-subtle\)\] bg-white p-5 shadow-card/);
  assert.doesNotMatch(source, /surface-glass-inverse|border-inverse|shadow-inverse-hover|text-inverse-muted/);
});

test('the value is Vyoma Blue Deep and the label is Charcoal', () => {
  assert.match(source, /text-vyoma-blue-deep/);
  assert.match(source, /text-charcoal\/80/);
});

test('still renders exactly value and label props with subtle hover border/shadow and reduced-motion support', () => {
  assert.match(source, /\{value\}/);
  assert.match(source, /\{label\}/);
  assert.match(source, /hover:shadow-hover/);
  assert.match(source, /motion-reduce:transition-none/);
});

test('no raw hex colors were introduced', () => {
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}/);
});
