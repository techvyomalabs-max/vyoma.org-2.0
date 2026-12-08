import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isProcessedPhoto } from './processedPhoto.js';

test('recognizes a processed-photo URL by its local-dev storage path marker', () => {
  assert.equal(isProcessedPhoto('http://localhost:4000/local-media/processed/abc123.png'), true);
});

test('returns false for an original, unprocessed photo URL', () => {
  assert.equal(isProcessedPhoto('http://vyoma.org/wp-content/uploads/2024/01/photo.jpg'), false);
});

test('returns false for null/undefined/non-string input, never throws', () => {
  assert.equal(isProcessedPhoto(null), false);
  assert.equal(isProcessedPhoto(undefined), false);
  assert.equal(isProcessedPhoto(42), false);
  assert.equal(isProcessedPhoto(''), false);
});
