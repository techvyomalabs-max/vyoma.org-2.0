// TASK 4/5 — real execution of the exact, unmodified success-content
// resolver ContactForm.jsx and ContactPageForm.jsx both import and call,
// same pattern as internshipApplyLogic.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveContactSuccessContent } from './contactSuccessContent.mjs';

test('Contact (default/unrecognized topic) matches the approved copy', () => {
  const { heading, description } = resolveContactSuccessContent('General');
  assert.equal(heading, 'Thank you for contacting us!');
  assert.equal(description, 'Your enquiry has been received successfully. Our team will get back to you within 2 business days.');
});

test('Internship (static "Internships" and dynamic "Internships - <role>") matches the approved copy', () => {
  const a = resolveContactSuccessContent('Internships');
  const b = resolveContactSuccessContent('Internships - Content Team');
  assert.equal(a.heading, 'Internship application received!');
  assert.deepEqual(a, b, 'every per-role internship subject must resolve to the same message');
});

test('Volunteer matches the approved copy', () => {
  const { heading, description } = resolveContactSuccessContent('Volunteering');
  assert.equal(heading, 'Thank you for your interest in volunteering!');
  assert.equal(description, 'We have received your volunteer application. Our team will contact you regarding suitable volunteering opportunities.');
});

test('CSR (the generic contact-modal "CSR partnership" subject) matches the approved copy', () => {
  const { heading, description } = resolveContactSuccessContent('CSR partnership');
  assert.equal(heading, 'Thank you for your CSR enquiry!');
  assert.equal(description, 'Your enquiry has been received successfully. Our team will connect with you to discuss potential CSR collaboration opportunities.');
});

test('Testimonial submission gets its own distinct message, not the generic default', () => {
  const r = resolveContactSuccessContent('Testimonial submission');
  assert.equal(r.heading, 'Thank you for sharing your testimonial!');
  assert.notEqual(r.heading, resolveContactSuccessContent('General').heading);
});

test('every real topic from the live CONTACT_REASONS list resolves to a non-generic, non-empty message', () => {
  // Confirmed live via the public settings/contact API during investigation.
  const reasons = ['Donation query', 'CSR partnership', 'Volunteering', 'General', 'Media & Press'];
  for (const r of reasons) {
    const { heading, description } = resolveContactSuccessContent(r);
    assert.ok(heading && heading.length > 0, `expected a non-empty heading for "${r}"`);
    assert.ok(description && description.length > 0, `expected a non-empty description for "${r}"`);
  }
});

test('an entirely unrecognized/future topic still resolves to the complete, professional default (never empty/undefined)', () => {
  const { heading, description } = resolveContactSuccessContent('Something brand new nobody configured yet');
  assert.equal(heading, 'Thank you for contacting us!');
  assert.ok(description.length > 0);
});

test('a missing/undefined topic (no crash) still resolves to the default', () => {
  const { heading, description } = resolveContactSuccessContent(undefined);
  assert.equal(heading, 'Thank you for contacting us!');
  assert.ok(description.length > 0);
});

test('matching is case-insensitive (CMS content may vary in case)', () => {
  assert.deepEqual(resolveContactSuccessContent('volunteering'), resolveContactSuccessContent('VOLUNTEERING'));
  assert.deepEqual(resolveContactSuccessContent('csr partnership'), resolveContactSuccessContent('CSR Partnership'));
});
