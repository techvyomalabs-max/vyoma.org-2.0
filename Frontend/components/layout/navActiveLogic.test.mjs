// Regression coverage for the site-wide nav dropdown duplicate-highlight
// fix: a dropdown's "<Label> Overview" link (or, for Our Work, the "Seven
// Schools" child whose href === the parent's own href) is a path-prefix of
// every sibling child route, so naive prefix matching marked BOTH it and
// the real current child as active at once. Exercises the real, unmodified
// navActiveLogic.mjs functions directly -- no rendering needed (same
// pattern as resourcesTableLogic.test.mjs) -- against the project's own,
// real NAV config, not a hand-typed duplicate, so this sweep stays correct
// if navConfig.js's routes ever change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRouteActive, getActiveSubmenuHref, isNavGroupActive } from './navActiveLogic.mjs';
import { NAV } from '../../lib/navConfig.js';

function groupByLabel(label) {
  const item = NAV.find((n) => n.label === label);
  assert.ok(item, `NAV must contain a "${label}" item`);
  return item;
}

// Mirrors NavItem's own submenuCandidates computation exactly (the real
// rendered desktop link set: the synthetic Overview link, only when the
// parent isn't already one of its own children, plus every real child).
function desktopCandidates(item) {
  const parentAlreadyLinked = item.children.some((c) => c.href === item.href);
  return [...(parentAlreadyLinked ? [] : [item.href]), ...item.children.map((c) => c.href)];
}

// Mirrors MobileNavItem's own candidate computation exactly: mobile never
// renders a separate Overview link, so its candidates are just the real
// children's hrefs.
function mobileCandidates(item) {
  return item.children.map((c) => c.href);
}

const GROUPS_WITH_CHILDREN = NAV.filter((item) => !!item.children);

// --- isRouteActive: segment-aware matching, in isolation -------------------

test('isRouteActive: exact match', () => {
  assert.equal(isRouteActive('/credibility', '/credibility'), true);
});

test('isRouteActive: nested match requires a "/" boundary, not a bare string prefix', () => {
  assert.equal(isRouteActive('/credibility/audit-reports', '/credibility'), true);
  // The exact false-positive this fix targets: an unrelated route that merely
  // starts with the same characters must never match.
  assert.equal(isRouteActive('/credibility-report', '/credibility'), false);
  assert.equal(isRouteActive('/join-us-test', '/join-us'), false);
});

test('isRouteActive: "/" (Home) only ever matches the root path exactly, never every route', () => {
  assert.equal(isRouteActive('/', '/'), true);
  assert.equal(isRouteActive('/about', '/'), false);
  assert.equal(isRouteActive('/blog/some-post-slug', '/'), false);
});

test('isRouteActive: trailing slashes on either side are normalized away', () => {
  assert.equal(isRouteActive('/about/leadership/', '/about/leadership'), true);
  assert.equal(isRouteActive('/about/leadership', '/about/leadership/'), true);
});

test('isRouteActive: an unrelated path never matches', () => {
  assert.equal(isRouteActive('/search', '/credibility'), false);
  assert.equal(isRouteActive('/donate/some-scheme', '/join-us'), false);
});

// --- getActiveSubmenuHref: desktop candidates, the exact reported bugs ----

test('reported bug 1 — /about/leadership: Leadership only under People, and About is not spuriously active', () => {
  const people = groupByLabel('People');
  const about = groupByLabel('About');
  const active = getActiveSubmenuHref('/about/leadership', desktopCandidates(people));
  assert.equal(active, '/about/leadership');
  assert.equal(isNavGroupActive(people, NAV, (href) => isRouteActive('/about/leadership', href)), true);
  assert.equal(isNavGroupActive(about, NAV, (href) => isRouteActive('/about/leadership', href)), false);
});

test('/join-us/volunteer highlights People only, and Join Us is not spuriously active', () => {
  const people = groupByLabel('People');
  const joinUs = groupByLabel('Join Us');
  assert.equal(isNavGroupActive(people, NAV, (href) => isRouteActive('/join-us/volunteer', href)), true);
  assert.equal(isNavGroupActive(joinUs, NAV, (href) => isRouteActive('/join-us/volunteer', href)), false);
});

test('reported bug 2 — /our-work/current: Current Work only, not Seven Schools', () => {
  const ourWork = groupByLabel('Our Work');
  const active = getActiveSubmenuHref('/our-work/current', desktopCandidates(ourWork));
  assert.equal(active, '/our-work/current');
});

test('reported bug 3 — /credibility/collaterals: Collaterals only, not Credibility Overview', () => {
  const credibility = groupByLabel('Credibility');
  const active = getActiveSubmenuHref('/credibility/collaterals', desktopCandidates(credibility));
  assert.equal(active, '/credibility/collaterals');
});

// Audit Reports was withdrawn from the public website (24 Dec 2026): it no
// longer has a Credibility menu item on desktop or mobile.
test('reported bug 4 — Audit Reports is no longer in the Credibility dropdown (desktop or mobile)', () => {
  const credibility = groupByLabel('Credibility');
  assert.equal(credibility.children.some((c) => c.href === '/credibility/audit-reports' || c.label === 'Audit Reports'), false);
  assert.equal(desktopCandidates(credibility).includes('/credibility/audit-reports'), false);
  assert.equal(mobileCandidates(credibility).includes('/credibility/audit-reports'), false);
});

// --- Explicit ticket-named checks ------------------------------------------

test('/about — About Overview only', () => {
  const about = groupByLabel('About');
  assert.equal(getActiveSubmenuHref('/about', desktopCandidates(about)), '/about');
});

test('/about/roadmap — Roadmap only', () => {
  const about = groupByLabel('About');
  assert.equal(getActiveSubmenuHref('/about/roadmap', desktopCandidates(about)), '/about/roadmap');
});

test('/our-work — Seven Schools only', () => {
  const ourWork = groupByLabel('Our Work');
  assert.equal(getActiveSubmenuHref('/our-work', desktopCandidates(ourWork)), '/our-work');
});

// The "Seven Schools + Current Work" (/our-work/all) menu item was removed
// from Our Work on 14 Dec 2026. The page itself still exists; when it's
// open, the closest remaining item -- Seven Schools (/our-work) -- is active.
test('/our-work/all — no menu item of its own any more; Seven Schools is active', () => {
  const ourWork = groupByLabel('Our Work');
  assert.equal(ourWork.children.some((c) => c.href === '/our-work/all'), false);
  assert.equal(getActiveSubmenuHref('/our-work/all', desktopCandidates(ourWork)), '/our-work');
});

// --- Blog promoted to primary nav + nested Media submenu ownership ---------

test('Blog (/blog) matches both /blog and nested post slugs via isRouteActive', () => {
  assert.equal(isRouteActive('/blog', '/blog'), true);
  assert.equal(isRouteActive('/blog/some-post-slug', '/blog'), true);
  assert.equal(isRouteActive('/media/press', '/blog'), false);
});

test('a nested Media submenu route (/media/press) activates Press only, never Media Overview', () => {
  const media = groupByLabel('Media');
  assert.ok(!media.children.some((c) => c.href === '/blog' || c.href === '/media/blog'), 'Blog must no longer live inside the Media submenu');
  const active = getActiveSubmenuHref('/media/press', desktopCandidates(media));
  assert.equal(active, '/media/press');
});

test('Credibility submenu excludes Annual Reports (moved to top utility bar) and Audit Reports (withdrawn)', () => {
  const credibility = groupByLabel('Credibility');
  assert.ok(
    !credibility.children.some((c) => c.href === '/credibility/annual-reports'),
    'Annual Reports must no longer duplicate the utility header link inside Credibility submenu'
  );
  assert.ok(
    !credibility.children.some((c) => c.href === '/credibility/audit-reports'),
    'Audit Reports must not appear in the Credibility submenu'
  );
});

// --- Exhaustive, navConfig-driven sweep (not a hand-typed route count) -----
// For every dropdown group, and every real desktop candidate href in it,
// visiting that candidate's own page must activate exactly itself and
// nothing else in the same dropdown -- covers every configured About,
// Our Work, Credibility, Media and Join Us route directly from the real
// NAV data, so this stays correct if navConfig.js ever changes.
for (const group of GROUPS_WITH_CHILDREN) {
  const candidates = desktopCandidates(group);
  for (const href of candidates) {
    test(`desktop candidate sweep — "${group.label}" at ${href}: exactly that href is active`, () => {
      assert.equal(getActiveSubmenuHref(href, candidates), href);
    });
  }
}

// --- Mobile: no separate Overview link, so only Our Work can still collide -

test('mobile Our Work — /our-work/current activates Current Work only (no Overview link exists on mobile, but Seven Schools shares the parent href)', () => {
  const ourWork = groupByLabel('Our Work');
  const active = getActiveSubmenuHref('/our-work/current', mobileCandidates(ourWork));
  assert.equal(active, '/our-work/current');
});

test('mobile Our Work — /our-work/all (menu item removed) activates Seven Schools', () => {
  const ourWork = groupByLabel('Our Work');
  const active = getActiveSubmenuHref('/our-work/all', mobileCandidates(ourWork));
  assert.equal(active, '/our-work');
});

test('mobile — groups with no Overview link (About/Credibility/Media/Join Us) never had the duplicate bug, confirmed still exactly one match', () => {
  for (const label of ['About', 'People', 'Credibility', 'Media', 'Join Us']) {
    const item = groupByLabel(label);
    for (const href of mobileCandidates(item)) {
      assert.equal(getActiveSubmenuHref(href, mobileCandidates(item)), href, `"${label}" at ${href} (mobile)`);
    }
  }
});

// --- Unrelated routes and false-positive guards ----------------------------

test('an unrelated route never activates any submenu item in an unrelated dropdown', () => {
  const credibility = groupByLabel('Credibility');
  assert.equal(getActiveSubmenuHref('/search', desktopCandidates(credibility)), null);
  assert.equal(getActiveSubmenuHref('/donate/some-scheme', desktopCandidates(credibility)), null);
});

test('a similar route-name prefix never produces a false match', () => {
  // Synthetic candidates deliberately chosen to look like real routes with a
  // trailing-character collision, proving the segment-aware boundary (not
  // the real navConfig, which has no such pair today) actually holds.
  assert.equal(getActiveSubmenuHref('/credibility-archive', ['/credibility', '/credibility/audit-reports']), null);
});

// --- Query parameters -------------------------------------------------------
// Next.js's usePathname() never includes a query string or hash by its own
// documented contract -- Header.jsx only ever passes it a clean path, so
// there is nothing for this function to strip. This test documents that
// guarantee at the pure-function level: even a (contract-violating) pathname
// that somehow carried a "?" would simply fail to match (safely, as "no
// highlight") rather than silently matching the wrong, or an extra, item.
test('a pathname carrying a query string (which usePathname() never actually produces) still yields exactly one result, never a duplicate', () => {
  const about = groupByLabel('About');
  const active = getActiveSubmenuHref('/about/roadmap?ref=newsletter', desktopCandidates(about));
  // Documented limitation, not a new runtime guard: this function assumes
  // `pathname` is already a clean path with no query string, exactly what
  // usePathname() guarantees Header.jsx always passes it. Given a
  // (contract-violating) dirty pathname, the raw "?ref=..." suffix means
  // "/about/roadmap" no longer matches exactly, so this degrades to the
  // next-best segment-bounded match ("/about") -- safely, as a single
  // result, never as a duplicate of both Overview and Roadmap at once.
  assert.equal(active, '/about');
});
