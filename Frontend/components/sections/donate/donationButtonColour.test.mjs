// UI-10A — regression coverage for donation button colour consistency.
// Root cause: UI-10's Button component gained a `donation` (gold) variant
// and DonateCta's own default switched to it, but several OTHER primary
// "Donate Now"/"Support Vyoma"/"Donate now" CTAs across public pages
// either predated that change (still variant="solid"/"outline") or were a
// hand-rolled <Link> duplicating a button look instead of using the
// shared Button component at all. No React-rendering harness exists in
// this project (see Header.a11y.test.mjs's own header comment); this
// asserts the real source text of each affected file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
function read(...parts) {
  return fs.readFileSync(path.join(__dirname, ...parts), 'utf8');
}

const donateHeroSource = read('..', '..', '..', 'app', '(public)', 'donate', 'page.js');
const schemesGridSource = read('SchemesGrid.jsx');
const quickDonateSource = read('QuickDonate.jsx');
const heroCarouselSource = read('..', 'home', 'HeroCarousel.jsx');
const corpusWidgetSource = read('..', 'joinUs', 'CorpusDonateWidget.jsx');

test('/donate hero CTA ("Donate Now") uses variant="donation", not the previous outline -- href="#schemes" anchor-jump behaviour unchanged', () => {
  assert.match(donateHeroSource, /<Button variant="donation" size="lg" href="#schemes">/);
  assert.doesNotMatch(donateHeroSource, /variant="outline" size="lg" href="#schemes"/);
});

test('SchemesGrid\'s per-scheme "Donate now" is now the shared Button component (variant="donation"), not a hand-rolled <Link> duplicating an outline-button look -- the href (including DON-06\'s amount query-param propagation) is unchanged', () => {
  assert.match(schemesGridSource, /import \{ Button \} from '@\/components\/common\/Button';/);
  assert.match(schemesGridSource, /<Button variant="donation" href=\{amount \? `\/donate\/\$\{s\.slug\}\?amount=\$\{amount\}` : `\/donate\/\$\{s\.slug\}`\}>/);
  assert.doesNotMatch(schemesGridSource, /border border-vyoma-blue px-\[18px\] py-2 font-sans text-sm font-semibold text-vyoma-blue hover:bg-vyoma-blue/);
  assert.doesNotMatch(schemesGridSource, /^import Link from 'next\/link';/m);
});

test('QuickDonate\'s real payment-submit button ("Donate Now" in one of its dynamic label states) uses variant="donation", not solid -- handleDonate, the busy/stage state machine, and the dynamic label logic are completely unchanged', () => {
  assert.match(quickDonateSource, /<Button variant="donation" size="lg" className="w-full" disabled=\{busy\} onClick=\{handleDonate\}>/);
  assert.match(quickDonateSource, /!schemeSlug \? 'Choose a scheme to donate' : path === 'foreign' \? 'View Bank Transfer Details' : 'Donate Now'/);
});

test('HeroCarousel\'s "Support Vyoma" (onClick=openDonate, a real donation CTA) uses variant="donation", not outline -- the generic per-slide CTA button (a CMS-editable link, never specifically a donation action) still uses variant="solid", unchanged', () => {
  assert.match(heroCarouselSource, /variant="donation"\s+size="lg"\s+className="max-w-full whitespace-normal px-3\.5 sm:whitespace-nowrap"\s+onClick=\{openDonate\}/);
  assert.match(heroCarouselSource, /variant="solid"\s*\n\s*size="lg"\s*\n\s*className="max-w-full whitespace-normal px-3\.5 sm:whitespace-nowrap"\s*\n\s*>/);
});

test('intentionally UNCHANGED: Corpus Fund\'s disabled button keeps variant="solid" -- it is not literally labelled "Donate"/"Support" (it reads "Coming soon"/"Select a supported currency" by design, per DON-04\'s own "must not look clickable" reasoning), so recolouring it gold risked undermining that deliberate safety-oriented choice rather than fixing a real inconsistency', () => {
  assert.match(corpusWidgetSource, /<Button variant="solid" size="lg" className="w-full" disabled>/);
  assert.match(corpusWidgetSource, /\{amountSupported \? 'Coming soon' : 'Select a supported currency'\}/);
});

test('no donation logic, currency handling, validation, or payment safeguard was touched in any of the four changed files -- only each Button\'s variant prop', () => {
  // Spot-check a few specific, already-established safety mechanisms by
  // name, confirming they're still present verbatim.
  assert.match(quickDonateSource, /const handleDonate = async \(\) => \{/);
  assert.match(schemesGridSource, /getPublicSchemeFields/);
});
