// FP-02 — PasswordInput.jsx is a client component; no React-rendering
// harness exists in this project for full components (see
// ResourcesTable.wiring.test.mjs's own header comment). This asserts the
// exact wiring in the real, unmodified source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'PasswordInput.jsx'), 'utf8');

test('the field is type="password" (hidden) by default, never "text" initially', () => {
  assert.match(source, /const \[visible, setVisible\] = useState\(false\);/);
  assert.match(source, /type=\{visible \? 'text' : 'password'\}/);
});

test('the toggle button is type="button", so it can never submit the surrounding form', () => {
  assert.match(source, /<button\s+type="button"/);
});

test('clicking toggles visibility by flipping state, not by reading/mutating the input value', () => {
  assert.match(source, /onClick=\{\(\) => setVisible\(\(v\) => !v\)\}/);
});

test('an accessible label is present and reflects the current state (Show/Hide)', () => {
  assert.match(source, /aria-label=\{visible \? 'Hide password' : 'Show password'\}/);
  assert.match(source, /aria-pressed=\{visible\}/);
});

test('every other prop (value, onChange, name, required, autoComplete, ...) is forwarded to the real input, never swallowed', () => {
  assert.match(source, /<input\s*\n?\s*\{\.\.\.inputProps\}/);
});

test('the component never logs or persists the password value anywhere', () => {
  assert.doesNotMatch(source, /console\.(log|error|warn)/);
  assert.doesNotMatch(source, /localStorage|sessionStorage/);
});
