import { NextResponse } from 'next/server';
import { resolveApiBase } from '@/lib/apiConfig';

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
const REDIRECT_CACHE_TTL_MS = 15_000;
const REDIRECT_CACHE_MAX = 500;
const STATIC_ASSET_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|map|woff2?|ttf|eot)$/i;
const redirectCache = new Map();

function getCachedRedirect(key) {
  const entry = redirectCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    redirectCache.delete(key);
    return undefined;
  }
  return entry.rule;
}

function setCachedRedirect(key, rule) {
  if (redirectCache.size >= REDIRECT_CACHE_MAX) {
    const oldestKey = redirectCache.keys().next().value;
    if (oldestKey !== undefined) redirectCache.delete(oldestKey);
  }
  redirectCache.set(key, { rule, expiresAt: Date.now() + REDIRECT_CACHE_TTL_MS });
}

export async function middleware(request) {
  const { pathname, search } = request.nextUrl;

  // Skip API routes, static file extensions (e.g. /icon.png), and router prefetches
  if (
    pathname.startsWith('/api/') ||
    STATIC_ASSET_RE.test(pathname) ||
    request.headers.get('purpose') === 'prefetch' ||
    request.headers.get('next-router-prefetch') === '1'
  ) {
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
    const cacheKey = `${apiBase}:${pathname}`;
    let rule = getCachedRedirect(cacheKey);
    if (rule === undefined) {
      const lookupUrl = `${apiBase}/public/redirects/resolve?path=${encodeURIComponent(pathname)}`;
      const res = await fetch(lookupUrl, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) return NextResponse.next();

      const body = await res.json();
      rule = body?.data || null;
      setCachedRedirect(cacheKey, rule);
    }
    if (!rule?.toPath) return NextResponse.next();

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
  } catch {
    // A lookup failure (timeout, Backend unreachable, malformed response)
    // must never block a real page from rendering -- fall through to
    // normal routing exactly as if no rule existed.
    return NextResponse.next();
  }
}

// Excludes static assets, Next.js internals, and the Backend-proxied API
// routes this app doesn't have (none today) -- every other path, including
// one that will turn out to be a real page, still gets the one lookup
// call; a miss (the overwhelmingly common case) costs one fast network
// round-trip and then proceeds to normal routing unchanged.
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|images/|manifest.webmanifest|robots.txt|sitemap.xml).*)'],
};
