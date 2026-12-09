import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDanamojoProductIds, MAX_DANAMOJO_PRODUCT_IDS } from './danamojoProductIds.js';
import { shapePublicScheme } from './publicSchemeShape.js';

test('accepts what an admin types: comma- or space-separated numbers, in order, duplicates dropped', () => {
  assert.deepEqual(parseDanamojoProductIds('7883, 7884, 7885').value, [7883, 7884, 7885]);
  assert.deepEqual(parseDanamojoProductIds('7886,7887  7888\n7889').value, [7886, 7887, 7888, 7889]);
  assert.deepEqual(parseDanamojoProductIds('7873, 7873').value, [7873]);
  assert.deepEqual(parseDanamojoProductIds([7883, '7884']).value, [7883, 7884]);
});

test('empty input means "use the built-in list"', () => {
  for (const empty of ['', '   ', ' , ', null, undefined, []]) {
    assert.deepEqual(parseDanamojoProductIds(empty), { value: [] }, JSON.stringify(empty));
  }
});

test('rejects anything that is not a positive whole number, with a message for the form', () => {
  for (const bad of ['7873, abc', '0', '-5', '12.5', '7873;7874', '<script>', '12345678901']) {
    assert.ok(parseDanamojoProductIds(bad).error, bad);
  }
  assert.ok(parseDanamojoProductIds({ ids: [1] }).error);
  assert.ok(parseDanamojoProductIds(42).error);
});

test(`caps the list at ${MAX_DANAMOJO_PRODUCT_IDS} IDs`, () => {
  const many = Array.from({ length: MAX_DANAMOJO_PRODUCT_IDS + 1 }, (_, i) => i + 1).join(',');
  assert.ok(parseDanamojoProductIds(many).error);
});

test('the public scheme includes danamojoProductIds only when an admin has set some', () => {
  const base = { slug: 'anna-danam', name: 'Anna Danam', description: 'Meals', status: 'active' };
  assert.equal('danamojoProductIds' in shapePublicScheme(base), false);
  assert.equal('danamojoProductIds' in shapePublicScheme({ ...base, danamojoProductIds: [] }), false);
  assert.deepEqual(shapePublicScheme({ ...base, danamojoProductIds: [7883, 7884] }).danamojoProductIds, [7883, 7884]);
});
