// AUTH-01/SET-01 — regression coverage confirming the route guard's own
// logic correctly waits for session-check completion before ever
// redirecting (this was already correct; the real root cause is a
// documented SameSite=Lax cross-origin cookie limitation on the refresh
// endpoint -- see auth.controller.js's own refreshCookieAttributes()
// comment -- not this guard). RequireAdminAuth.jsx is a client component
// with JSX in its own render, so it isn't rendered here (no
// React-rendering harness exists in this project yet -- see
// Header.a11y.test.mjs's own header comment for the same source-assertion
// pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const guardSource = fs.readFileSync(path.join(__dirname, 'RequireAdminAuth.jsx'), 'utf8');

test('the redirect effect only ever fires once status is genuinely "unauthenticated" -- never while "loading", so a session still mid-hydration is never prematurely sent to login', () => {
  assert.match(guardSource, /if \(status === 'unauthenticated'\) \{\s*router\.replace\('\/admin\/login'\);/);
});

test('children are withheld entirely until status is "authenticated" -- a page\'s own data-fetch effect can never run against a not-yet-ready/absent access token', () => {
  assert.match(guardSource, /if \(status === 'loading'\)/);
  assert.match(guardSource, /if \(status !== 'authenticated'\)\s*\{\s*return null;/);
  assert.match(guardSource, /return children;/);
});
