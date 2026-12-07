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

export async function middleware(request) {
  const { pathname, search } = request.nextUrl;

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
    const lookupUrl = `${apiBase}/public/redirects/resolve?path=${encodeURIComponent(pathname)}`;
    const res = await fetch(lookupUrl, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return NextResponse.next();

    const body = await res.json();
    const rule = body?.data;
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
