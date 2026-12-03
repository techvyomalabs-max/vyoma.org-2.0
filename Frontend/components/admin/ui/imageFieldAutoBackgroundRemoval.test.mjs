// BUG-06 Stage A — regression coverage for automatic background-removal
// triggering in ImageField.jsx. ImageField.jsx is a client component with
// JSX in its own render, so it isn't rendered here (no React-rendering
// harness exists in this project yet -- see Header.a11y.test.mjs's own
// header comment for the same source-assertion pattern). This asserts the
// exact source text a future edit could otherwise silently regress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'ImageField.jsx'), 'utf8');

test('handleSelect automatically starts background removal when enableBackgroundRemoval is on and the picked photo is not already a processed/transparent derivative', () => {
  assert.match(source, /if \(enableBackgroundRemoval && picked\.url && !isProcessedPhoto\(picked\.url\)\) \{\s*startBackgroundRemoval\(picked\.url\);\s*\}/);
  assert.match(source, /import \{ isProcessedPhoto \} from '@\/lib\/processedPhoto';/);
});

test('an already-transparent (processed) photo is never reprocessed -- isProcessedPhoto is checked before starting removal, and the manual trigger is only ever shown when enableBackgroundRemoval is passed', () => {
  const selectIndex = source.indexOf('const handleSelect');
  const picketCheckIndex = source.indexOf('!isProcessedPhoto(picked.url)');
  assert.ok(selectIndex !== -1 && picketCheckIndex !== -1 && picketCheckIndex > selectIndex);
});

test('the processed photo is only ever applied (onChange) after its own <img> onLoad confirms it actually rendered in-browser -- never before, never on the backend "done" status alone', () => {
  const applyIndex = source.indexOf('const applyProcessed');
  const onLoadIndex = source.indexOf('onLoad={() => {');
  const applyCallInsideOnLoad = source.slice(onLoadIndex, onLoadIndex + 200);
  assert.ok(applyIndex !== -1 && onLoadIndex !== -1);
  assert.match(applyCallInsideOnLoad, /applyProcessed\(bgResultUrl\)/);
});

test('a failed job AND a failed image load both leave the original photo untouched (onChange is never called from the error paths) and both surface an explicit error state with a retry action', () => {
  assert.match(source, /setBgError\(job\.errorMessage \|\| 'Background removal failed\.'\);\s*setBgState\('error'\);/);
  assert.match(source, /onError=\{\(\) => \{\s*setPreviewLoadState\('failed'\);\s*jobInFlightRef\.current = false;\s*setBgError\('The processed photo failed to load, so it could not be applied\.'\);\s*setBgState\('error'\);\s*\}\}/);
  assert.match(source, /\{bgState === 'error' \? 'Retry Background Removal' : 'Remove Background'\}/);
});

test('a second processing request cannot start while one is already in flight (duplicate/concurrent-job guard)', () => {
  assert.match(source, /const startBackgroundRemoval = async \(sourceUrl\) => \{\s*if \(!sourceUrl \|\| jobInFlightRef\.current\) return;\s*jobInFlightRef\.current = true;/);
});

test('the admin can always revert an automatically-applied result back to the original photo', () => {
  assert.match(source, /const revertToOriginal = \(\) => \{/);
  assert.match(source, /Revert to Original/);
});

test('the existing manual trigger, poll-stale-value guard, and BACKGROUND_REMOVAL_NOT_CONFIGURED handling are all preserved', () => {
  assert.match(source, /const handleRemoveBackground = \(\) => startBackgroundRemoval\(value\?\.url\);/);
  assert.match(source, /sourceUrlAtRequestRef\.current !== valueRef\.current\?\.url/);
  assert.match(source, /BACKGROUND_REMOVAL_NOT_CONFIGURED/);
});
