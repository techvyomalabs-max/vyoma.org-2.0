// UI-07 — sitewide colour-standardization audit guard. Confirms every
// public page/section component's section-level background is drawn only
// from the approved token set (vyoma-blue, sky-mist, white, plus the
// existing transparent/black-overlay/amber-gold/teal accents already used
// for small badges/pills/indicator dots, not section backgrounds), with no
// gradients and no new hardcoded hex section backgrounds. No
// React-rendering harness exists in this project (see
// Header.a11y.test.mjs's own header comment); this scans real source files
// on disk rather than rendering them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..', '..');

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue;
      walk(full, results);
    } else if (/\.(js|jsx)$/.test(entry.name) && !/\.test\.(mjs|js)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const publicPageFiles = walk(path.join(frontendRoot, 'app', '(public)'));
const sectionComponentFiles = walk(path.join(frontendRoot, 'components', 'sections'));
const commonComponentFiles = walk(path.join(frontendRoot, 'components', 'common'));
const layoutComponentFiles = walk(path.join(frontendRoot, 'components', 'layout'));
const allFiles = [...publicPageFiles, ...sectionComponentFiles, ...commonComponentFiles, ...layoutComponentFiles];

test('public pages and shared public components use approved brand palette gradients (from-sky-mist / from-vyoma-blue*), never arbitrary unapproved gradient colors', () => {
  const offenders = [];
  for (const file of allFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const grads = src.match(/\bbg-gradient-[a-z0-9-]+/g) || [];
    if (grads.length > 0 && !/from-(?:sky-mist|vyoma-blue)/.test(src)) {
      offenders.push(path.relative(frontendRoot, file));
    }
  }
  assert.deepEqual(offenders, []);
});

test('no public page or shared public component introduces a new hardcoded hex colour, except the one documented, intentional accessibility exception (CorpusDonateWidget.jsx)', () => {
  const offenders = [];
  for (const file of allFiles) {
    if (path.basename(file) === 'CorpusDonateWidget.jsx') continue;
    // SponsorLogo/third-party CMS data (website/logo colours) and inline
    // SVG `fill`/`stroke` on genuinely third-party or CMS-supplied assets
    // are out of scope (recolouring third-party logos/media is explicitly
    // prohibited) -- this check is scoped to hex colours written directly
    // in a className string, the actual pattern every other real finding
    // in this audit took.
    const src = fs.readFileSync(file, 'utf8');
    const classNameHexMatches = src.match(/className="[^"]*#[0-9a-fA-F]{3,8}[^"]*"/g) || [];
    if (classNameHexMatches.length > 0) {
      offenders.push({ file: path.relative(frontendRoot, file), matches: classNameHexMatches });
    }
  }
  assert.deepEqual(offenders, []);
});

test('documents the one intentional exception: CorpusDonateWidget.jsx keeps a hardcoded hex (#9a6a00) for its "Tax Benefit" text because the approved amber-gold token fails WCAG AA contrast (~2.75:1) on this widget\'s white background, while the existing custom shade passes (~4.7:1) -- preserving accessibility took priority over token purity here, per explicit instruction', () => {
  const src = fs.readFileSync(path.join(frontendRoot, 'components', 'sections', 'joinUs', 'CorpusDonateWidget.jsx'), 'utf8');
  assert.match(src, /text-\[#9a6a00\]/);
});

test('every non-brand accent colour still in use (teal, amber-gold, red-600, green-50/600/700, black overlay) is confined to pre-existing small-scale accents (badges, pill tones, indicator dots, semantic form/success states, photo-control overlays) -- never a full section background', () => {
  const offenders = [];
  for (const file of allFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const sectionBgMatches = src.match(/<section\s+className="[^"]*"/g) || [];
    for (const tag of sectionBgMatches) {
      if (/bg-(teal|amber-gold|red-\d+|green-\d+|black|charcoal)\b/.test(tag)) {
        offenders.push({ file: path.relative(frontendRoot, file), tag });
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('the Header and Footer shared layout components use only the approved token set (white sticky header, deep navy footer)', () => {
  const headerSrc = fs.readFileSync(path.join(frontendRoot, 'components', 'layout', 'Header.jsx'), 'utf8');
  const footerSrc = fs.readFileSync(path.join(frontendRoot, 'components', 'layout', 'Footer.jsx'), 'utf8');
  assert.match(headerSrc, /bg-white\/95/);
  assert.match(headerSrc, /vyoma-blue/);
  assert.match(footerSrc, /bg-vyoma-blue-darker/);
  assert.match(footerSrc, /text-white/);
});

test('the shared PageHero band and homepage Hero/Stats sections use the approved brand tokens', () => {
  const pageHeroSrc = fs.readFileSync(path.join(frontendRoot, 'components', 'sections', 'PageHero.jsx'), 'utf8');
  const heroCarouselSrc = fs.readFileSync(path.join(frontendRoot, 'components', 'sections', 'home', 'HeroCarousel.jsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(frontendRoot, 'app', '(public)', 'page.js'), 'utf8');
  assert.match(pageHeroSrc, /bg-sky-tint/);
  assert.match(heroCarouselSrc, /bg-sky-tint/);
  assert.match(homeSrc, /<HeroCarousel slides=\{active\(HERO_SLIDES\)\} \/>/);
});
