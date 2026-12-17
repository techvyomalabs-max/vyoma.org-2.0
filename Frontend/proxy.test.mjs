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
const source = fs.readFileSync(path.join(__dirname, 'proxy.js'), 'utf8');

test('the lookup has a bounded timeout generous enough to survive a real network round trip (3000ms, not the too-tight 300ms a prior review round regressed to, which manual retesting proved insufficient and caused every real redirect to 404)', () => {
  assert.match(source, /AbortSignal\.timeout\(3000\)/);
  assert.doesNotMatch(source, /AbortSignal\.timeout\(300\)\)/);
});

test('any lookup failure (timeout, non-2xx, network error, malformed JSON) fails open -- normal routing always proceeds, a real page is never blocked by this check', () => {
  assert.match(source, /if \(!res\.ok\) return NextResponse\.next\(\);/);
  assert.match(source, /if \(!rule\?\.toPath\) \{\s*setCachedLookup\(pathname, null\);\s*return NextResponse\.next\(\);\s*\}/);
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

test('Next.js 16 convention: the file is proxy.js and exports proxy (middleware.js is deprecated)', () => {
  assert.match(source, /export async function proxy\(request\)/);
  assert.equal(fs.existsSync(path.join(__dirname, 'middleware.js')), false, 'middleware.js and proxy.js must not both exist');
});

test('lookups are cached per path for a short, bounded time, and only after a successful (2xx) lookup', () => {
  assert.match(source, /const LOOKUP_CACHE_TTL_MS = 60_000;/);
  assert.match(source, /const LOOKUP_CACHE_MAX_ENTRIES = 500;/);
  // the cache is consulted before any network call
  assert.ok(source.indexOf('const cached = getCachedLookup(pathname)') < source.indexOf('await fetch(lookupUrl'));
  // a failed lookup returns before anything is cached
  const afterFetch = source.slice(source.indexOf('await fetch(lookupUrl'));
  assert.ok(afterFetch.indexOf('if (!res.ok) return NextResponse.next();') < afterFetch.indexOf('setCachedLookup('));
  // the loop guard still runs before a cached redirect is served
  assert.ok(source.indexOf('if (hopCount >= REDIRECT_LOOP_LIMIT)') < source.indexOf('const cached = getCachedLookup(pathname)'));
});

test('AUTH01: all five authentication routes bypass public redirect lookups', () => {
  const paths = [
    '/api/v1/auth/login',
    '/api/v1/auth/login/mfa',
    '/api/v1/auth/mfa/enroll/verify',
    '/api/v1/auth/refresh',
    '/api/v1/auth/logout',
  ];

  // Other exact-path exceptions (e.g. /llms.txt) may sit between the /api/
  // prefix check and the static-asset check on the same line.
  const block = source.match(/if \(pathname\.startsWith\('([^']+)'\)(?: \|\| pathname === '[^']+')* \|\| STATIC_ASSET_RE\.test\(pathname\)\) \{\s*return NextResponse\.next\(\);\s*\}/);

  assert.ok(block, 'API and static asset bypass must exist');
  assert.equal(block[1], '/api/');

  for (const pathname of paths) {
    assert.ok(pathname.startsWith(block[1]), `${pathname} must bypass redirects`);
    assert.ok(`${pathname}/`.startsWith(block[1]));
  }

  const guard = source.indexOf(block[0]);
  const lookup = source.indexOf('const cached = getCachedLookup(pathname)');
  const fetchCall = source.indexOf('await fetch(lookupUrl');

  assert.ok(guard >= 0 && lookup > guard);
  assert.ok(fetchCall > guard);
});
