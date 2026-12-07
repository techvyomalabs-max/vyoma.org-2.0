// UI-10 — regression coverage for SettingsForm's Save button conversion
// to the shared Button component. No React-rendering harness exists in
// this project (see Header.a11y.test.mjs's own header comment); this
// asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'SettingsForm.jsx'), 'utf8');

test('the Save button uses the shared Button component (variant="solid"), still a real type="submit" control', () => {
  assert.match(source, /import \{ Button \} from '@\/components\/common\/Button';/);
  assert.match(source, /<Button type="submit" variant="solid" disabled=\{saving\} loading=\{saving\} className="self-start">/);
});

test('loading reuses the existing `saving` prop exactly -- no new async state was introduced', () => {
  assert.match(source, /export function SettingsForm\(\{ initial, onSave, saving \}\)/);
  assert.match(source, /loading=\{saving\}/);
});

test('the existing dynamic label (Saving…/Save settings) is preserved unchanged', () => {
  assert.match(source, /\{saving \? 'Saving…' : 'Save settings'\}/);
});
