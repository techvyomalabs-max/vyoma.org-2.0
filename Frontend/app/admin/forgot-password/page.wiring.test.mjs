// FP-01 — source-assertion coverage for the Forgot Password page. No
// React-rendering harness exists in this project for full client
// components (see ResourcesTable.wiring.test.mjs's own header comment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('submits via the shared forgotPassword() API wrapper, not a reimplemented fetch call', () => {
  assert.match(source, /import \{ forgotPassword \} from '@\/lib\/adminAuthApi'/);
  assert.match(source, /await forgotPassword\(trimmed\)/);
});

test('client-side email format is validated before any network call', () => {
  assert.match(source, /const EMAIL_RE = \/\^\[\^\\s@\]\+@\[\^\\s@\]\+\\\.\[\^\\s@\]\+\$\//);
  assert.match(source, /if \(!trimmed \|\| !EMAIL_RE\.test\(trimmed\)\)/);
});

test('a loading/pending state disables the submit button and changes its label', () => {
  assert.match(source, /disabled=\{pending\}/);
  assert.match(source, /\{pending \? 'Sending…' : 'Send reset link'\}/);
});

test('account enumeration is prevented: the success state is shown for both a genuine network success AND any unexpected (non-network) rejection, never a distinct "no such account" message', () => {
  const tryIndex = source.indexOf('try {');
  const setSubmittedIndex = source.indexOf('setSubmitted(true);');
  const catchIndex = source.indexOf('catch (err)');
  const secondSetSubmittedIndex = source.indexOf('setSubmitted(true);', catchIndex);
  assert.ok(tryIndex !== -1 && setSubmittedIndex !== -1 && catchIndex !== -1 && secondSetSubmittedIndex !== -1, 'expected setSubmitted(true) to appear both in the try block and in the catch block (for any non-network error)');
  assert.doesNotMatch(source, /no such account|does not exist|account not found/i);
});

test('a genuine network failure IS distinguished and shown as a transient error (not silently treated as success, and not an account-existence signal)', () => {
  assert.match(source, /if \(err\.networkError\)/);
  assert.match(source, /Unable to reach the server/);
});

test('the success message matches the Backend\'s own generic wording and mentions the 1-hour validity', () => {
  assert.match(source, /If that email exists, a reset link has been sent/);
  assert.match(source, /valid for 1 hour/);
});

test('a "Back to login" link exists in both the form state and the success state', () => {
  const matches = source.match(/href="\/admin\/login"/g) || [];
  assert.ok(matches.length >= 2, 'expected the back-to-login link to appear at least twice (form view and success view)');
});

// --- UI-02: shared auth layout/branding ---

test('uses the shared AuthLayout for both the form and success states -- consistent with login/reset-password', () => {
  assert.match(source, /import \{ AuthLayout,[^}]*\} from '@\/components\/admin\/AuthLayout'/);
  const matches = source.match(/<AuthLayout>/g) || [];
  assert.equal(matches.length, 2, 'expected both the form state and the success state to use AuthLayout');
});

test('uses the shared primary Button component, not a hand-rolled <button>', () => {
  assert.match(source, /import \{ Button \} from '@\/components\/common\/Button'/);
});
