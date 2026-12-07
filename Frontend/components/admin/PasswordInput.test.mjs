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

// --- FP-03: duplicate native password-reveal icon (Edge) ---

test('suppresses the native Edge reveal/clear icon only (the confirmed, actual cause of the duplicate-icon bug), scoped via styled-jsx (never a global stylesheet change)', () => {
  assert.match(source, /<style jsx>/);
  assert.match(source, /input::-ms-reveal/);
  assert.match(source, /input::-ms-clear/);
});

test('does NOT suppress Chrome\'s ::-webkit-credentials-auto-fill-button -- unrelated to the Edge bug, and removing a real password-manager control would be unnecessary interference', () => {
  // Checks for the actual CSS rule form (a real selector, not prose) so
  // this test isn't fooled by the explanatory comment above mentioning the
  // pseudo-element by name as a reason it was deliberately left out.
  assert.doesNotMatch(source, /::-webkit-credentials-auto-fill-button\s*\{/);
});

test('the suppression is scoped to this component only -- no global CSS file is touched for this fix', () => {
  // A real, separate guarantee from "uses styled-jsx" above: confirms no
  // sibling edit slipped into the shared global stylesheet for this same
  // selector, which would defeat the whole point of scoping it here.
  const globalsCss = fs.readFileSync(path.join(__dirname, '../../app/globals.css'), 'utf8');
  assert.doesNotMatch(globalsCss, /-ms-reveal|-ms-clear|credentials-auto-fill-button/);
});

test('UI-10: the eye-toggle icon\'s hover colour change is now a smooth transition, not an instant snap -- its existing focus-visible ring is unchanged', () => {
  assert.match(source, /text-charcoal\/60 transition-colors duration-\[var\(--duration-fast\)\] ease-\[var\(--ease-standard\)\] hover:text-charcoal/);
  assert.match(source, /focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue/);
});
