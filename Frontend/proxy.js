import { NextResponse } from 'next/server';
import { resolveApiBase } from '@/lib/apiConfig';
import { inspectEdgeRequest, applySecurityHeaders } from '@/lib/securityWaf';

// RED-01 — root cause: an enabled, correctly-saved redirect rule never
// actually applied on the public frontend. The Backend already has a real
// matching engine (Backend/src/modules/redirects/resolveRedirect.js) and
// an Express `redirectMiddleware`, but that middleware is only reachable
// in a reverse-proxy topology; the planned production topology is a
// generated CloudFront Function at the edge instead. The current TEST
// topology (this Next.js app on Vercel, the Backend on Render, as two
// separate processes with neither a reverse proxy nor CloudFront in
// front) has NO path by which a request for an undefined route ever
// reaches either of those -- Next.js's own router just renders its 404
// page first. This middleware is a third, additive consumer of the exact
// same Redirect data (via the new public GET /api/v1/public/redirects/
// resolve endpoint, which reuses the same resolveRedirect() matcher) --
// it does not replace or compete with the Express middleware or the
// planned CloudFront Function, and touches no AWS/CloudFront
// configuration at all.
// Review follow-up: the admin-side loop guard
// (Backend/src/modules/redirects/redirects.controller.js's assertNoLoop) is
// deliberately scoped to only a self-loop and a direct two-rule reversal --
// not a general graph walk. Before this middleware existed that was
// harmless: a saved 3+ rule cycle (A->B->C->A) was inert dead data, since
// nothing actually followed a redirect chain for a real browser in this
// topology. This middleware is the first thing that makes such a cycle
// live -- so it needs its own bounded safety net, independent of the admin
// validation. A short-lived, httpOnly cookie carries a hop count across
// the otherwise-stateless chain of independent requests a redirect loop
// produces; once it reaches REDIRECT_LOOP_LIMIT, this falls through to
// normal routing instead of redirecting again, so a misconfigured cycle
// can only ever bounce a browser a bounded number of times, never forever.
const REDIRECT_HOP_COOKIE = 'vyoma_redirect_hops';
const REDIRECT_LOOP_LIMIT = 5;
const STATIC_ASSET_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|map|woff2?|ttf|eot)$/i;

// PERF: a short-lived, bounded per-process cache of lookup results, so a
// page (and every navbar prefetch of it) costs one Backend round trip per
// path per minute instead of one per request. Both outcomes are cached --
// "no rule" (the overwhelmingly common case) as null -- but only from a
// successful (2xx) lookup; a failed lookup is never cached, so a Backend
// hiccup can't pin a path to "no redirect". A new or edited redirect rule
// therefore takes effect within LOOKUP_CACHE_TTL_MS.
const LOOKUP_CACHE_TTL_MS = 60_000;
const LOOKUP_CACHE_MAX_ENTRIES = 500;
const lookupCache = new Map(); // pathname -> { rule, expiresAt }

function getCachedLookup(pathname) {
  const entry = lookupCache.get(pathname);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    lookupCache.delete(pathname);
    return undefined;
  }
  return entry.rule;
}

function setCachedLookup(pathname, rule) {
  if (lookupCache.size >= LOOKUP_CACHE_MAX_ENTRIES && !lookupCache.has(pathname)) {
    lookupCache.delete(lookupCache.keys().next().value); // oldest entry first
  }
  lookupCache.set(pathname, { rule, expiresAt: Date.now() + LOOKUP_CACHE_TTL_MS });
}

function normalizeLegacyBlogDestination(toPath) {
  if (typeof toPath !== 'string') return toPath;
  return toPath.replace(/^\/media\/blog(\/|$)/, '/blog$1');
}

function redirectFor(rule, request, search, hopCount) {
  // Absolute http(s) destinations (an off-site redirect) pass through
  // as-is; a site-relative destination is resolved against this same
  // request's own origin. The query string is preserved exactly as the
  // incoming request had it -- resolveRedirect() itself never sees or
  // matches on it (same as the Express middleware/CloudFront Function),
  // so this is the one place it needs to be re-attached.
  const destination = /^https?:\/\//i.test(rule.toPath) ? rule.toPath : new URL(`${rule.toPath}${search}`, request.url);
  const redirectRes = NextResponse.redirect(destination, rule.statusCode === 302 ? 302 : 301);
  // 10s is ample for even a slow chain of a few hops to complete; short
  // enough that it never lingers as stale state in the browser afterward.
  redirectRes.cookies.set(REDIRECT_HOP_COOKIE, String(hopCount + 1), {
    maxAge: 10,
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
  });
  return redirectRes;
}

// Next.js 16 renamed the "middleware" file convention to "proxy"
// (middleware.js still ran, with a deprecation warning).
export async function proxy(request) {
  const { pathname, search } = request.nextUrl;

  const wafVerdict = inspectEdgeRequest(pathname, search);
  if (wafVerdict.blocked) {
    return applySecurityHeaders(
      NextResponse.json(
        { success: false, code: wafVerdict.reason, message: 'Forbidden security probe blocked.' },
        { status: 403 }
      )
    );
  }

  // Skip this app's own API routes, GEO manifests, and static file extensions (e.g. /icon.png).
  // Router prefetches are deliberately NOT skipped: a prefetch that skipped
  // the lookup would cache the un-redirected page, and the later click would
  // then never redirect. The lookup cache keeps prefetches cheap.
  if (pathname.startsWith('/api/') || pathname === '/llms.txt' || pathname === '/llms-full.txt' || STATIC_ASSET_RE.test(pathname)) {
    return NextResponse.next();
  }

  try {
    const hopCount = Number(request.cookies.get(REDIRECT_HOP_COOKIE)?.value) || 0;
    if (hopCount >= REDIRECT_LOOP_LIMIT) {
      return NextResponse.next();
    }

    const apiBase = resolveApiBase(
      { NODE_ENV: process.env.NODE_ENV, NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL },
      'http://localhost:4000/api/v1'
    );
    // Root-cause correction: an earlier review round cut this to 300ms to
    // protect ordinary page loads from a slow lookup, but that is too tight
    // to survive a real network round trip -- manual retesting confirmed a
    // correctly-saved, enabled redirect rule returned a 404 instead of
    // redirecting, with the Backend endpoint itself verified working
    // end-to-end (direct HTTP test against an isolated DB: both 301 and 302
    // rules resolved correctly). 300ms left no margin at all once real
    // latency (not just a same-machine loopback) was involved, so the fetch
    // aborted before a response ever arrived and silently fell open to a
    // normal 404 every time. 3000ms is a deliberate middle ground: generous
    // enough for a real same-region round trip plus ordinary Backend
    // processing jitter, while still bounded so a genuinely unreachable
    // Backend cannot hang a page indefinitely. A full Render free-tier cold
    // start (which can run tens of seconds) is a separate, infra-level
    // concern no per-request timeout here can respond to without harming
    // every ordinary page load during that same window -- see this cycle's
    // report for that as a flagged external dependency (keeping the TEST
    // Backend warm, or an always-on tier, is an operator/hosting decision,
    // not a code fix). This TEST-topology stopgap is explicitly temporary
    // (see the header comment); the planned CloudFront Function replaces it
    // in production with an edge-local check that has no origin round trip
    // at all on a cache hit.
    const cached = getCachedLookup(pathname);
    if (cached !== undefined) {
      if (cached && normalizeLegacyBlogDestination(cached.toPath) === pathname) {
        return NextResponse.next();
      }
      return cached ? redirectFor(cached, request, search, hopCount) : NextResponse.next();
    }

    const lookupUrl = `${apiBase}/public/redirects/resolve?path=${encodeURIComponent(pathname)}`;
    const res = await fetch(lookupUrl, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return NextResponse.next();

    const body = await res.json();
    const rule = body?.data;
    if (!rule?.toPath) {
      setCachedLookup(pathname, null);
      return NextResponse.next();
    }
    const normalizedRule = { toPath: normalizeLegacyBlogDestination(rule.toPath), statusCode: rule.statusCode };
    if (normalizedRule.toPath === pathname) {
      setCachedLookup(pathname, null);
      return NextResponse.next();
    }
    setCachedLookup(pathname, normalizedRule);
    return redirectFor(normalizedRule, request, search, hopCount);
  } catch {
    // A lookup failure (timeout, Backend unreachable, malformed response)
    // must never block a real page from rendering -- fall through to
    // normal routing exactly as if no rule existed.
    return NextResponse.next();
  }
}

// Excludes static assets, Next.js internals, and the Backend-proxied API
// routes this app doesn't have (none today) -- every other path, including
// one that will turn out to be a real page, still gets the lookup -- at
// most one Backend round trip per path per LOOKUP_CACHE_TTL_MS (see the
// cache above); a miss then proceeds to normal routing unchanged.
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|images/|manifest.webmanifest|robots.txt|sitemap.xml).*)'],
};
