// Display titles for submissions without a subject whose category or form
// type is known: donation and press enquiries from the /contact page's
// reason field, and newsletter sign-ups. Display only -- the mapping is
// checked against the server's own classification table so the two cannot
// drift apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subjectLabel, fallbackTitle, CONTACT_REASON_CATEGORIES, CATEGORY_TITLE_LABELS } from './submissionDisplay.mjs';
import { DEPARTMENT_FORM_FILTERS } from '../../../lib/adminAccess.js';
import { CONTACT_REASON_ALIASES, CATEGORY_KEYS } from '../../../../Backend/src/modules/forms/formCategoryFilter.js';

test('the original subject is always kept when present', () => {
  assert.equal(subjectLabel({ formKey: 'newsletter', values: { subject: 'Hello' } }), 'Hello');
  assert.equal(subjectLabel({ formKey: 'contact', values: { subject: 'Press & media', reason: 'Donation query' } }), 'Press & media');
});

test('donation, press and other verified /contact reasons get their category label', () => {
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: 'Donation query' } }), 'Donation enquiry');
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: 'Media & Press' } }), 'Press & media');
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: 'Volunteering' } }), 'Volunteering');
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: 'CSR partnership', subject: null } }), 'CSR partnership');
});

test('newsletter sign-ups get the form-type label', () => {
  assert.equal(subjectLabel({ formKey: 'newsletter', values: { email: 'a@example.test' } }), 'Newsletter sign-up');
  assert.equal(subjectLabel({ formKey: 'newsletter', values: { subject: '   ' } }), 'Newsletter sign-up');
});

test('the reason alias applies exactly as the server applies it, otherwise "No subject"', () => {
  // Not the contact form.
  assert.equal(subjectLabel({ formKey: 'csr-enquiry', values: { reason: 'Donation query' } }), 'No subject');
  // A string subject (even empty) wins on the server, so the reason is not used.
  assert.equal(subjectLabel({ formKey: 'contact', values: { subject: '', reason: 'Donation query' } }), 'No subject');
  // Exact equality only.
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: 'donation query' } }), 'No subject');
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: 'Donation query ' } }), 'No subject');
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: ['Donation query'] } }), 'No subject');
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: 'Something new' } }), 'No subject');
  // Prototype keys never resolve.
  assert.equal(subjectLabel({ formKey: '__proto__', values: {} }), 'No subject');
  assert.equal(subjectLabel({ formKey: 'contact', values: { reason: 'constructor' } }), 'No subject');
  assert.equal(fallbackTitle(null), null);
});

test('the reason table mirrors the server table exactly, and every category has a label', () => {
  assert.deepEqual({ ...CONTACT_REASON_CATEGORIES }, { ...CONTACT_REASON_ALIASES });
  for (const category of Object.values(CONTACT_REASON_CATEGORIES)) {
    assert.ok(CATEGORY_KEYS.includes(category), category);
    assert.ok(CATEGORY_TITLE_LABELS[category], category);
  }
});

test('labels reuse the department filter labels where those exist', () => {
  const filterLabels = Object.fromEntries(Object.values(DEPARTMENT_FORM_FILTERS).flatMap((c) => c.categories.map((x) => [x.value, x.label])));
  assert.equal(CATEGORY_TITLE_LABELS['donation-enquiry'], filterLabels['donation-enquiry']);
  assert.equal(CATEGORY_TITLE_LABELS['press-media'], filterLabels['press-media']);
});
