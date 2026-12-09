// NAV-01 — regression coverage for the dropdown height-cap/scroll fix
// (reported against the Media dropdown, which has the most children, but
// the fix is in the one shared NavItem dropdown panel every multi-child
// nav item uses). Header.jsx is a client component wired to Next.js
// routing and a modal context provider, so it isn't rendered here (no
// React-rendering harness exists in this project yet -- see
// Header.a11y.test.mjs's own header comment for the same source-assertion
// pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'Header.jsx'), 'utf8');

test('the dropdown panel is height-capped to 6 complete rows (262px) and scrolls internally (overflow-y-auto) in both open and closed states', () => {
  assert.match(source, /'dropdown-scroll absolute left-0 top-\[calc\(100%\+10px\)\] z-30 max-h-\[262px\] min-w-\[236px\] overflow-y-auto rounded-xl border border-\[var\(--border-subtle\)\] bg-white\/95 py-2 shadow-hover ring-1 ring-vyoma-blue\/5 backdrop-blur-md transition-all duration-\[var\(--duration-fast\)\]'/);
  assert.match(source, /'dropdown-scroll invisible pointer-events-none absolute left-0 top-\[calc\(100%\+10px\)\] z-30 max-h-\[262px\] min-w-\[236px\] translate-y-1 overflow-y-auto rounded-xl border border-\[var\(--border-subtle\)\] bg-white\/95 py-2 opacity-0 shadow-hover ring-1 ring-vyoma-blue\/5 backdrop-blur-md transition-all duration-\[var\(--duration-fast\)\]'/);
});

test('the Media dropdown\'s rows 2-6 (in navConfig.js\'s own declared order, row 1 being the synthetic "Media Overview" link NavItem renders from item.href since Media\'s own href isn\'t one of its children\'s hrefs) are exactly Blog/Press/Events/Testimonials/Newsletter, matching the operator\'s required initial-visibility list -- Gallery (the 6th real child = row 7) and everything after it are reachable only by scrolling', () => {
  const navConfigSource = fs.readFileSync(path.join(__dirname, '..', '..', 'lib', 'navConfig.js'), 'utf8');
  const mediaBlock = navConfigSource.slice(navConfigSource.indexOf("label: 'Media'"), navConfigSource.indexOf("label: 'Join Us'"));
  const labels = [...mediaBlock.matchAll(/label: '([^']+)'/g)].map((m) => m[1]).filter((l) => l !== 'Media');
  assert.deepEqual(labels.slice(0, 5), ['Blog', 'Press', 'Events', 'Testimonials', 'Newsletter']);
  assert.equal(labels[5], 'Gallery', 'Gallery must be the first item requiring a scroll (row 7 overall), not visible initially');
});

test('this applies to every multi-child nav item\'s dropdown generically (NavItem is one shared component, not duplicated per label)', () => {
  assert.match(source, /function NavItem\(\{ item, isActive, activeSubmenuHref, openItem, setOpenItem \}\)/);
  const navItemMatches = source.match(/function NavItem\(/g) || [];
  assert.equal(navItemMatches.length, 1, 'expected exactly one shared NavItem definition, not a per-label duplicate');
});

test('the existing outside-click/Escape close handling, hover-to-open, and z-30 stacking are all unchanged -- this is a height/scroll-only fix', () => {
  assert.match(source, /function handleOutsideClick\(e\) \{/);
  assert.match(source, /if \(e\.key === 'Escape'\) setOpenItem\(null\);/);
  assert.match(source, /onMouseEnter=\{\(\) => setOpenItem\(item\.label\)\}/);
});

test('`header` establishes its own stacking context (explicit z-40)', () => {
  assert.match(source, /<header className="sticky top-0 z-40">/);
});

test('the Media nav item still has all 9 of its children configured -- nothing was removed to work around the overflow instead of fixing it', () => {
  const navConfigSource = fs.readFileSync(path.join(__dirname, '..', '..', 'lib', 'navConfig.js'), 'utf8');
  const mediaBlock = navConfigSource.slice(navConfigSource.indexOf("label: 'Media'"), navConfigSource.indexOf("label: 'Join Us'"));
  const childCount = (mediaBlock.match(/\{ label: '/g) || []).length;
  assert.equal(childCount, 9);
});

test('UI-10 Dropdown Option A: every row reserves its 3px left-indicator space unconditionally (border-l-[3px], always present -- transparent by default, blue on hover/focus/active) so the indicator appearing never shifts any row\'s text', () => {
  const dropdownSection = source.slice(source.indexOf('function NavItem('), source.indexOf('function NavLink('));
  const rowMatches = dropdownSection.match(/className=\{`[^`]*border-l-\[3px\] px-4 py-2[^`]*`\}/g) || [];
  assert.equal(rowMatches.length, 2, 'expected both the synthetic Overview row and the real-children row to reserve the indicator space');
  for (const cls of rowMatches) {
    assert.match(cls, /border-l-transparent/);
    assert.match(cls, /hover:border-l-vyoma-blue/);
  }
});

test('UI-10 Dropdown Option A: hover and focus-visible both apply the identical soft-blue background/text treatment -- keyboard users get the same feedback as mouse users, never only :hover', () => {
  const dropdownSection = source.slice(source.indexOf('function NavItem('), source.indexOf('function NavLink('));
  assert.match(dropdownSection, /hover:bg-dropdown-hover hover:text-dropdown-hover-text/);
  assert.match(dropdownSection, /focus-visible:bg-dropdown-hover focus-visible:text-dropdown-hover-text/);
});

test('UI-10: the dropdown panel itself has a subtle border in addition to its existing shadow-hover', () => {
  assert.match(source, /rounded-xl border border-\[var\(--border-subtle\)\] bg-white\/95 py-2 shadow-hover/);
});

test('UI-10: the active (current-page) row is distinguished by both bold text AND a permanent blue left-indicator, not text weight alone', () => {
  const dropdownSection = source.slice(source.indexOf('function NavItem('), source.indexOf('function NavLink('));
  assert.match(dropdownSection, /activeHref === item\.href\s*\n?\s*\? 'border-l-vyoma-blue bg-sky-tint\/70 font-bold text-vyoma-blue'/);
});
