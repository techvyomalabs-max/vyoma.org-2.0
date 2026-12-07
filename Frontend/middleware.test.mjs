// RED-01 review follow-up — regression coverage for the redirect-lookup
// middleware's safety/latency properties. No Edge Middleware test harness
// exists in this project (a real `middleware()` invocation needs the
// `next/server` Edge runtime, not available under plain `node --test`);
// this asserts the real source text, the same convention used throughout
// this codebase for files with no rendering/runtime harness (see
// Header.a11y.test.mjs's own header comment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'middleware.js'), 'utf8');

test('the lookup has a bounded timeout generous enough to survive a real network round trip (3000ms, not the too-tight 300ms a prior review round regressed to, which manual retesting proved insufficient and caused every real redirect to 404)', () => {
  assert.match(source, /AbortSignal\.timeout\(3000\)/);
  assert.doesNotMatch(source, /AbortSignal\.timeout\(300\)\)/);
});

test('any lookup failure (timeout, non-2xx, network error, malformed JSON) fails open -- normal routing always proceeds, a real page is never blocked by this check', () => {
  assert.match(source, /if \(!res\.ok\) return NextResponse\.next\(\);/);
  assert.match(source, /if \(!rule\?\.\btoPath\) return NextResponse\.next\(\);/);
  assert.match(source, /\} catch \{[\s\S]*return NextResponse\.next\(\);[\s\S]*\}/);
});

test('static assets and Next.js internals are excluded from the matcher -- the lookup never fires for them', () => {
  assert.match(source, /matcher: \['\/\(\(\?!_next\/static\|_next\/image\|favicon\.ico\|images\/\|manifest\.webmanifest\|robots\.txt\|sitemap\.xml\)\.\*\)'\]/);
});

test('the original incoming query string is preserved on a site-relative redirect (never dropped)', () => {
  assert.match(source, /new URL\(`\$\{rule\.toPath\}\$\{search\}`, request\.url\)/);
});

test('review follow-up: a bounded, cookie-based hop counter caps redirect chains -- a multi-rule cycle the admin-side loop guard does not reject (it only rejects a self-loop and a direct two-rule reversal) can never bounce a browser forever', () => {
  assert.match(source, /const REDIRECT_LOOP_LIMIT = 5;/);
  assert.match(source, /if \(hopCount >= REDIRECT_LOOP_LIMIT\) \{\s*return NextResponse\.next\(\);\s*\}/);
  assert.match(source, /request\.cookies\.get\(REDIRECT_HOP_COOKIE\)/);
});

test('review follow-up: the hop cookie is short-lived and httpOnly -- it never lingers as visible or persistent browser state', () => {
  assert.match(source, /redirectRes\.cookies\.set\(REDIRECT_HOP_COOKIE, String\(hopCount \+ 1\), \{/);
  assert.match(source, /maxAge: 10,/);
  assert.match(source, /httpOnly: true,/);
});
