// QA Bug 2 -- children's testimonials: approved notice, display rule,
// validation mirror and admin edit helpers, plus source-level wiring checks
// for every public testimonial display (Home, Featured, All) and the three
// admin forms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHILD_CONSENT_NOTICE, showsChildConsentNotice, childConsentFlagsError, withChildTestimonial, withParentalConsentVerified } from './childConsent.mjs';
import { validateTestimonialsContent, validateHomeTestimonialsContent } from './testimonialCms.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('the notice is exactly the management-approved wording', () => {
  assert.equal(CHILD_CONSENT_NOTICE, 'This testimonial is published with the consent of the child\u2019s parent or legal guardian.');
});

test('the notice shows only for a child testimonial with verified parental consent', () => {
  assert.equal(showsChildConsentNotice({ isChildTestimonial: true, parentalConsentVerified: true }), true);
  for (const item of [{}, null, undefined, { isChildTestimonial: true }, { isChildTestimonial: true, parentalConsentVerified: false }, { parentalConsentVerified: true }, { isChildTestimonial: 'true', parentalConsentVerified: 'true' }, { isChildTestimonial: 1, parentalConsentVerified: 1 }]) {
    assert.equal(showsChildConsentNotice(item), false, JSON.stringify(item));
  }
});

test('validation mirror: absent flags valid; consent requires the child flag; values must be booleans', () => {
  assert.equal(childConsentFlagsError({}, 'T 1'), null);
  assert.equal(childConsentFlagsError({ isChildTestimonial: true, parentalConsentVerified: true }, 'T 1'), null);
  assert.match(childConsentFlagsError({ parentalConsentVerified: true }, 'T 1'), /only be recorded for a testimonial marked as a child testimonial/);
  assert.match(childConsentFlagsError({ isChildTestimonial: 'yes' }, 'T 1'), /must be true or false/);
  assert.match(childConsentFlagsError({ isChildTestimonial: true, parentalConsentVerified: 'yes' }, 'T 1'), /must be true or false/);
});

test('admin helpers: unticking "child" clears consent; consent cannot be ticked on a non-child item; other fields kept', () => {
  const base = { id: 'x', name: 'N', quote: 'Q', active: true };
  const child = withChildTestimonial(base, true);
  assert.deepEqual(child, { ...base, isChildTestimonial: true });
  const consented = withParentalConsentVerified(child, true);
  assert.equal(consented.parentalConsentVerified, true);
  assert.deepEqual(withChildTestimonial(consented, false), { ...base, isChildTestimonial: false, parentalConsentVerified: false });
  assert.equal(withParentalConsentVerified(base, true), base);
});

test('the CMS form-side validation (testimonialCms) applies the same rule on Home, Featured and All', () => {
  const bad = { id: 'a', type: 'text', name: 'N', quote: 'Q', parentalConsentVerified: true };
  const ok = { id: 'b', type: 'text', name: 'N', quote: 'Q', isChildTestimonial: true, parentalConsentVerified: true };
  assert.match(String(validateTestimonialsContent({ TESTIMONIALS_ALL: [bad], TESTIMONIALS_FEATURED: [] }, {})), /only be recorded for a testimonial marked as a child testimonial/);
  assert.match(String(validateTestimonialsContent({ TESTIMONIALS_ALL: [], TESTIMONIALS_FEATURED: [bad] }, {})), /only be recorded/);
  assert.match(String(validateHomeTestimonialsContent({ HOME_TESTIMONIALS: [bad] }, {})), /only be recorded/);
  assert.equal(validateTestimonialsContent({ TESTIMONIALS_ALL: [ok], TESTIMONIALS_FEATURED: [ok] }, {}), null);
  assert.equal(validateHomeTestimonialsContent({ HOME_TESTIMONIALS: [{ id: 'c', type: 'text', name: 'N', quote: 'Q' }] }, {}), null);
});

test('every public testimonial display renders the shared notice component', () => {
  const card = read('components/sections/media/TestimonialCard.jsx');
  assert.equal(card.match(/<ChildConsentNotice item=\{item\}/g)?.length, 3, 'text, video and image cards (Featured + All)');
  assert.match(card, /\{\(hasInfo \|\| showConsentNotice\) && \(/, 'an image-only card still gets a text area for the notice');
  assert.match(read('app/(public)/page.js'), /<ChildConsentNotice item=\{t\} className="mt-3" \/>/, 'Home testimonials');
  assert.match(read('components/sections/media/ChildConsentNotice.jsx'), /if \(!showsChildConsentNotice\(item\)\) return null;/);
});

test('all three testimonial admin forms include the separate child and consent fields', () => {
  for (const rel of ['components/admin/cms/media/TestimonialsAllForm.jsx', 'components/admin/cms/media/TestimonialsFeaturedForm.jsx', 'components/admin/cms/home/TestimonialsForm.jsx']) {
    const src = read(rel);
    assert.match(src, /import \{ ChildConsentFields \} from '@\/components\/admin\/cms\/ChildConsentFields';/, rel);
    assert.match(src, /<ChildConsentFields item=\{item\} onItemChange=\{onItemChange\} \/>/, rel);
  }
  const fields = read('components/admin/cms/ChildConsentFields.jsx');
  assert.match(fields, /disabled=\{!isChild\}/);
  assert.match(fields, /withChildTestimonial\(item, e\.target\.checked\)/);
  assert.match(fields, /withParentalConsentVerified\(item, e\.target\.checked\)/);
});
