// Unit tests for the pure All Testimonials column placement
// (testimonialColumns.mjs), used by TestimonialsAllGrid.jsx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupIntoColumns, appendToShortestColumns, columnCountForWidth } from './testimonialColumns.mjs';

test('groupIntoColumns assigns cards to the nearest column start and orders each column top to bottom', () => {
  const w = 300, gap = 24;
  const cards = [
    { index: 0, left: 0, top: 0 }, { index: 1, left: 0, top: 260 },
    { index: 2, left: 324, top: 0 }, { index: 3, left: 324, top: 410 },
    { index: 4, left: 648, top: 120 }, { index: 5, left: 649, top: 0 },
  ];
  assert.deepEqual(groupIntoColumns(cards, 3, w, gap), [[0, 1], [2, 3], [5, 4]]);
});

test('groupIntoColumns keeps empty columns when there are fewer cards than columns', () => {
  assert.deepEqual(groupIntoColumns([{ index: 0, left: 0, top: 0 }], 3, 300, 24), [[0], [], []]);
});

test('appendToShortestColumns never reorders or removes existing cards', () => {
  const before = [[0, 3], [1], [2, 4]];
  const after = appendToShortestColumns(before, [500, 200, 400], [{ index: 5, height: 100 }, { index: 6, height: 100 }], 24);
  after.forEach((col, i) => assert.deepEqual(col.slice(0, before[i].length), before[i]));
  assert.deepEqual(before, [[0, 3], [1], [2, 4]], 'input not mutated');
});

test('appendToShortestColumns places each new card, in order, on the shortest column (leftmost on ties), counting the 24px gap', () => {
  const cols = appendToShortestColumns([[0], [1], [2]], [300, 100, 100], [
    { index: 3, height: 150 }, // col 1 (tie with col 2 -> leftmost) -> 100+24+150 = 274
    { index: 4, height: 50 }, // col 2 -> 174
    { index: 5, height: 50 }, // col 2 -> 248
    { index: 6, height: 10 }, // col 2 (248) vs col 1 (274) -> col 2
  ], 24);
  assert.deepEqual(cols, [[0], [1, 3], [2, 4, 5, 6]]);
});

test('appendToShortestColumns does not add a gap above the first card of an empty column', () => {
  const cols = appendToShortestColumns([[], []], [0, 0], [{ index: 0, height: 100 }, { index: 1, height: 100 }, { index: 2, height: 10 }], 24);
  assert.deepEqual(cols, [[0, 2], [1]]);
});

test('every new card is placed exactly once', () => {
  const items = Array.from({ length: 15 }, (_, i) => ({ index: i, height: 50 + ((i * 37) % 200) }));
  const cols = appendToShortestColumns([[], [], []], [0, 0, 0], items, 24);
  assert.deepEqual(cols.flat().sort((a, b) => a - b), items.map((i) => i.index));
});

test('columnCountForWidth matches the md/lg breakpoints of the CSS layout', () => {
  assert.equal(columnCountForWidth(390), 1);
  assert.equal(columnCountForWidth(767), 1);
  assert.equal(columnCountForWidth(768), 2);
  assert.equal(columnCountForWidth(1023), 2);
  assert.equal(columnCountForWidth(1024), 3);
  assert.equal(columnCountForWidth(1440), 3);
});
