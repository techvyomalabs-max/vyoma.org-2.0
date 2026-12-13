// UI-10 — regression coverage for the card hover shadow/lift and the
// animated link-underline, applied to the genuinely interactive (clickable)
// public content cards: BlogCard, EventCard, PressCard, TestimonialCard
// (its video/image branches), and the donation SchemesGrid cards. None of
// these components have a React-rendering harness in this project (see
// Header.a11y.test.mjs's own header comment for the established
// source-assertion convention); this asserts the real source text of each.
//
// Deliberately out of scope, confirmed untouched by this change:
// - GalleryLightbox.jsx (its photo treatment was just fixed and must not
//   be touched again).
// - components/common/Card.jsx (used only by SchoolsGrid.jsx -- a static,
//   non-clickable informational card, not "genuinely interactive").
// - PressCard.jsx's own RadioCard export (an inline <audio> control, not a
//   navigational card).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (...p) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');

const HOVER_FRAGMENT =
  "transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)] hover:-translate-y-1";
const MOTION_REDUCE_FRAGMENT = 'motion-reduce:transition-none motion-reduce:hover:translate-y-0';

test('BlogCard: the card wrapper has the hover shadow/lift/border treatment, and "Read more" uses the animated underline (never the title Link)', () => {
  const src = read('BlogCard.jsx');
  assert.match(src, new RegExp(HOVER_FRAGMENT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  // Border colour may be a softened vyoma-blue (e.g. /45) after the redesign.
  assert.match(src, /hover:border-vyoma-blue(?:\/\d+)? hover:shadow-hover/);
  assert.match(src, new RegExp(MOTION_REDUCE_FRAGMENT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  // "Read more" keeps the animated underline (now an inline-flex link with an arrow).
  assert.match(src, /className="link-underline[^"]*font-bold text-vyoma-blue"\s*>\s*\n\s*Read more/);
  // The title Link (wrapping post.title inside the <h3>) must stay plain
  // -- it's a heading, not a "Read more"-style action link.
  assert.match(src, /<Link href=\{`\/media\/blog\/\$\{post\.slug\}`\}(?: prefetch=\{false\})?>\{post\.title\}<\/Link>/);
});

test('EventCard: the card wrapper has the hover treatment, and "More Details" uses the animated underline', () => {
  const src = read('EventCard.jsx');
  assert.match(src, /hover:-translate-y-1 hover:border-vyoma-blue hover:shadow-hover/);
  assert.match(src, /motion-reduce:transition-none motion-reduce:hover:translate-y-0/);
  assert.match(src, /className="link-underline mt-3 inline-block font-sans text-\[15px\] font-bold text-vyoma-blue">\s*\n\s*More Details/);
});

test('PressCard (not RadioCard): the clickable card wrapper has the hover treatment, and "View clipping" uses the animated underline; RadioCard (an inline audio control, not a navigational card) is untouched', () => {
  const src = read('PressCard.jsx');
  const pressCardSection = src.slice(src.indexOf('export function PressCard'), src.indexOf('export function RadioCard'));
  assert.match(pressCardSection, /hover:-translate-y-1 hover:border-vyoma-blue hover:shadow-hover/);
  assert.match(pressCardSection, /className="link-underline mt-3 font-sans text-\[15px\] font-bold text-vyoma-blue"/);
  const radioCardSection = src.slice(src.indexOf('export function RadioCard'));
  assert.doesNotMatch(radioCardSection, /hover:-translate-y-1|link-underline/);
});

test('TestimonialCard: both clickable branches (video, image) get the hover treatment; the third, purely static quote-only branch (no href, never interactive) does not', () => {
  const src = read('TestimonialCard.jsx');
  const videoBranchEnd = src.indexOf("if (item.type === 'image')");
  const imageBranchEnd = src.lastIndexOf('return (\n    <div\n      className=');
  const videoBranch = src.slice(0, videoBranchEnd);
  const imageBranch = src.slice(videoBranchEnd, imageBranchEnd);
  const staticBranch = src.slice(imageBranchEnd);

  assert.match(videoBranch, /hover:-translate-y-1 hover:border-vyoma-blue hover:shadow-hover/);
  assert.match(imageBranch, /hover:-translate-y-1 hover:border-vyoma-blue hover:shadow-hover/);
  assert.doesNotMatch(staticBranch, /hover:-translate-y-1|hover:shadow-hover/);
});

test('SchemesGrid: the donation scheme card wrapper (SchemeCard) gets the hover lift/shadow/border treatment and honours reduced motion', () => {
  // The 2026-12 redesign (DV-prasanna) replaced the old card, including its
  // gold TOP accent border, so the border-colour change no longer needs to
  // be scoped away from a top border -- a soft full-border tint is used.
  const src = read('..', 'donate', 'SchemesGrid.jsx');
  assert.match(src, new RegExp(HOVER_FRAGMENT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(src, /hover:-translate-y-1 hover:border-vyoma-blue\/40 hover:shadow-hover/);
  assert.match(src, new RegExp(MOTION_REDUCE_FRAGMENT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  // The "Donate now" action is an already button-styled Link, not a
  // "Read more"-style inline text link -- it must not get link-underline.
  assert.doesNotMatch(src, /link-underline/);
});

test('GalleryLightbox.jsx and components/common/Card.jsx (SchoolsGrid\'s static card) were not touched by this change', () => {
  const galleryLightboxSrc = read('GalleryLightbox.jsx');
  assert.doesNotMatch(galleryLightboxSrc, /hover:-translate-y-1|link-underline/);
  const commonCardSrc = read('..', '..', 'common', 'Card.jsx');
  assert.doesNotMatch(commonCardSrc, /hover:-translate-y-1|link-underline/);
  // Confirms Card.jsx's own pre-existing scale-hover (SchoolsGrid's static,
  // non-clickable card) is unchanged, not retrofitted to the new pattern.
  assert.match(commonCardSrc, /hover:scale-\[1\.04\]/);
});
