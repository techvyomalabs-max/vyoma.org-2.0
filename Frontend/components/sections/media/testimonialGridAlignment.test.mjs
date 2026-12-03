// BUG-04 — regression coverage for the "large empty white area below
// image-only testimonials" fix. TestimonialCard.jsx already correctly
// omits the text container entirely for an image-only card with no
// name/role/quote (`hasInfo` gate) -- the actual bug was CSS Grid's own
// default `align-items: stretch`, which stretched every card's outer
// bordered box to match the tallest sibling in its row regardless of its
// own content height. No React-rendering harness exists in this project
// (see Header.a11y.test.mjs's own header comment); this asserts the real
// source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const gridSource = fs.readFileSync(path.join(__dirname, 'TestimonialsAllGrid.jsx'), 'utf8');
const cardSource = fs.readFileSync(path.join(__dirname, 'TestimonialCard.jsx'), 'utf8');

test('the All Testimonials grid uses items-start so each card sizes to its own content height, not CSS Grid\'s default stretch-to-row-height', () => {
  assert.match(gridSource, /<div className="grid items-start gap-6" style=\{\{ gridTemplateColumns: 'repeat\(auto-fit,minmax\(280px,1fr\)\)' \}\}>/);
});

test('TestimonialCard already correctly omits the entire text container for an image-only testimonial with no name/role/quote -- confirms the fix target was grid alignment, not card content', () => {
  assert.match(cardSource, /const hasInfo = Boolean\(item\.name \|\| item\.role \|\| item\.quote\);/);
  assert.match(cardSource, /\{hasInfo && \(/);
});

test('image-only cards still show the complete, uncropped photo (SmartImage\'s default fit="contain") -- unchanged by this fix', () => {
  assert.match(cardSource, /<SmartImage src=\{usableImageUrl\} alt=\{item\.testimonialImage\?\.alt \|\| item\.name \|\| 'Testimonial'\} \/>/);
  assert.doesNotMatch(cardSource, /fit="cover"/);
});

test('text and video testimonial rendering (the big serif quote mark, the play-button overlay, hasPlayableVideo gating) are unchanged -- this is a grid-alignment-only fix', () => {
  assert.match(cardSource, /&ldquo;/);
  assert.match(cardSource, /hasPlayableVideo &&/);
  assert.match(cardSource, /resolveVideoTestimonialMedia\(item\)/);
});

test('all 86 migrated records are still read through the same unfiltered items prop -- no record was dropped to fix this presentation issue', () => {
  assert.doesNotMatch(gridSource, /\.filter\(|\.slice\(0/);
  assert.match(gridSource, /const visible = getVisibleItems\(items, visibleCount\);/);
});
