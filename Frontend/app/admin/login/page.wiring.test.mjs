// FP-01/FP-02 — source-assertion coverage for the admin login page's new
// "Forgot password?" link and PasswordInput wiring. No React-rendering
// harness exists in this project for full client components (see
// ResourcesTable.wiring.test.mjs's own header comment). Existing
// login/MFA/enrollment behavior is NOT re-tested here -- only the two new
// additions, to confirm they were wired in without disturbing anything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('imports and uses the shared PasswordInput for the login password field', () => {
  assert.match(source, /import \{ PasswordInput \} from '@\/components\/admin\/PasswordInput'/);
  assert.match(source, /<PasswordInput\s[\s\S]*?autoComplete="current-password"/);
});

test('a "Forgot password?" link to /admin/forgot-password exists inside the login form', () => {
  const formIndex = source.indexOf('<form onSubmit={handleLogin}');
  const linkIndex = source.indexOf('href="/admin/forgot-password"');
  const formCloseIndex = source.indexOf('</form>', formIndex);
  assert.ok(formIndex !== -1 && linkIndex !== -1 && formCloseIndex !== -1);
  assert.ok(formIndex < linkIndex && linkIndex < formCloseIndex, 'the link must be inside the login form, not elsewhere on the page');
  assert.match(source, /Forgot password\?/);
});

test('the existing login submission logic (email\/password state, handleLogin, MFA/enrollment flows) is untouched', () => {
  assert.match(source, /const result = await login\(email, password\);/);
  assert.match(source, /result\.mfaRequired/);
  assert.match(source, /result\.mfaEnrollmentRequired/);
});
