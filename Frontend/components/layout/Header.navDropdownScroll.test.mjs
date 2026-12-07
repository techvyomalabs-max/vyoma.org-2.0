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

test('the dropdown panel is height-capped to the viewport (max-h-[70vh]) and scrolls internally (overflow-y-auto) in both its open and closed states, so a long dropdown (e.g. Media\'s 9 children) can never run off the bottom edge', () => {
  assert.match(source, /'absolute right-0 top-\[calc\(100%\+10px\)\] z-30 max-h-\[70vh\] min-w-\[220px\] overflow-y-auto rounded-sm bg-white py-2 shadow-hover transition-opacity duration-\[var\(--duration-fast\)\]'/);
  assert.match(source, /'invisible absolute right-0 top-\[calc\(100%\+10px\)\] z-30 max-h-\[70vh\] min-w-\[220px\] overflow-y-auto rounded-sm bg-white py-2 shadow-hover opacity-0 transition-opacity duration-\[var\(--duration-fast\)\]'/);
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

test('manual-retest follow-up (Gallery page): `nav` itself establishes its own stacking context (explicit z-40), so the whole header -- including every dropdown, not just Media\'s -- is guaranteed to paint above ordinary page content regardless of that page\'s own z-index usage, instead of relying on the dropdown\'s z-30 bubbling up into whatever stacking context happens to contain it', () => {
  assert.match(source, /<nav className="relative z-40 flex items-center/);
});

test('the Media nav item still has all 9 of its children configured -- nothing was removed to work around the overflow instead of fixing it', () => {
  const navConfigSource = fs.readFileSync(path.join(__dirname, '..', '..', 'lib', 'navConfig.js'), 'utf8');
  const mediaBlock = navConfigSource.slice(navConfigSource.indexOf("label: 'Media'"), navConfigSource.indexOf("label: 'Join Us'"));
  const childCount = (mediaBlock.match(/\{ label: '/g) || []).length;
  assert.equal(childCount, 9);
});
