// FP-01 — source-assertion coverage for the Reset Password page. No
// React-rendering harness exists in this project for full client
// components (see ResourcesTable.wiring.test.mjs's own header comment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('useSearchParams is wrapped in a Suspense boundary (Next.js requirement; a missing boundary is a build-time failure mode)', () => {
  assert.match(source, /<Suspense fallback=\{null\}>\s*<ResetPasswordInner/);
});

test('the token is read from the URL query string, not from any other source', () => {
  assert.match(source, /const token = searchParams\.get\('token'\);/);
});

test('with no token in the URL at all, an "invalid link" state is shown immediately, before any submission is possible', () => {
  assert.match(source, /if \(!token \|\| tokenRejected === 'token-invalid'\)/);
});

test('submits via the shared resetPassword() API wrapper with the token and new password, not a reimplemented fetch call', () => {
  assert.match(source, /import \{ resetPassword \} from '@\/lib\/adminAuthApi'/);
  assert.match(source, /await resetPassword\(token, newPassword\)/);
});

test('both New Password and Confirm Password fields use the shared PasswordInput (independent toggles)', () => {
  assert.match(source, /import \{ PasswordInput \} from '@\/components\/admin\/PasswordInput'/);
  const matches = source.match(/<PasswordInput/g) || [];
  assert.equal(matches.length, 2, 'expected exactly two independent PasswordInput fields');
});

test('client-side validation mirrors the Backend\'s own 10-character minimum, and checks the two passwords match, before any network call', () => {
  assert.match(source, /const MIN_PASSWORD_LENGTH = 10;/);
  assert.match(source, /newPassword\.length < MIN_PASSWORD_LENGTH/);
  assert.match(source, /confirmPassword !== newPassword/);
});

test('an invalid/expired/already-used token (RESET_TOKEN_INVALID) is distinguished from a generic error and shows its own dedicated message', () => {
  assert.match(source, /err\.code === 'RESET_TOKEN_INVALID'/);
  assert.match(source, /invalid, expired, or has already been used/);
});

test('a Backend VALIDATION_ERROR surfaces the real fieldErrors, not a generic message', () => {
  assert.match(source, /err\.code === 'VALIDATION_ERROR' && err\.fieldErrors/);
});

test('a genuine network failure is distinguished and shown as a transient, retryable error', () => {
  assert.match(source, /err\.networkError/);
  assert.match(source, /Unable to reach the server/);
});

test('on success, a confirmation is shown with a link back to login -- the password value is never logged', () => {
  assert.match(source, /Your password has been changed\. Please log in again\./);
  assert.match(source, /href="\/admin\/login"/);
  assert.doesNotMatch(source, /console\.(log|error|warn)\([^)]*newPassword/);
});

// --- UI-03: shared auth layout/branding, consistent with login/forgot-password ---

test('uses the shared AuthLayout for every rendered state (done, invalid-link, form) -- consistent with login/forgot-password', () => {
  assert.match(source, /import \{ AuthLayout,[^}]*\} from '@\/components\/admin\/AuthLayout'/);
  const matches = source.match(/<AuthLayout>/g) || [];
  assert.equal(matches.length, 3, 'expected exactly 3 render states (done, invalid-link, form) to use AuthLayout');
});

test('uses the shared primary Button component, not a hand-rolled <button>', () => {
  assert.match(source, /import \{ Button \} from '@\/components\/common\/Button'/);
});
