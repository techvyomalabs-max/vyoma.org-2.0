// Contact routing: every verified subject and /contact reason value is
// classified into the intended category on a real (in-memory) MongoDB, and
// unknown, ambiguous or malformed values stay Other/Unknown. Read-only
// classification -- no stored submission is ever modified.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { CATEGORY_KEYS, CONTACT_REASON_ALIASES, buildCategoryFilter } from './formCategoryFilter.js';
import * as contactSeed from '../../../scripts/seedData/contact.js';

let mem;
let collection;

// Every subject value the public site sends today (verified in Frontend:
// 18 ContactCta subjects, CareersBoard "Careers: <role>",
// internshipApplyLogic "Internships - <role>", the home CSR ctaSubject and
// the "General inquiry" default of ContactForm/modalContactState).
const VERIFIED_SUBJECTS = [
  ['General inquiry', 'general-inquiry'],
  ['Institutional partnership', 'institutional-partnership'],
  ['CSR partnership', 'csr-partnership'],
  ['Careers', 'careers'],
  ['Careers: Senior Sanskrit Editor', 'careers'],
  ['Corpus fund', 'corpus-fund'],
  ['Internships', 'internships'],
  ['Internships - Content Writing', 'internships'],
  ['Volunteering', 'volunteering'],
  ['Testimonial submission', 'testimonial-submission'],
  ['Press & media', 'press-media'],
];

// /contact page reasons (values.reason, no subject), from CONTACT_REASONS.
const VERIFIED_REASONS = [
  ['Donation query', 'donation-enquiry'],
  ['CSR partnership', 'csr-partnership'],
  ['Volunteering', 'volunteering'],
  ['General', 'general-inquiry'],
  ['Media & Press', 'press-media'],
];

// Values that must NOT be classified (they stay Other/Unknown).
const UNCLASSIFIED = [
  { label: 'reason-near-miss-case', formKey: 'contact', values: { reason: 'media & press' } },
  { label: 'reason-near-miss-space', formKey: 'contact', values: { reason: 'General ' } },
  { label: 'reason-substring', formKey: 'contact', values: { reason: 'General question about careers' } },
  { label: 'reason-unmapped-new-cms-value', formKey: 'contact', values: { reason: 'Payment problem' } },
  { label: 'reason-array', formKey: 'contact', values: { reason: ['Volunteering'] } },
  { label: 'reason-on-other-form', formKey: 'csr-enquiry', values: { reason: 'Volunteering' } },
  { label: 'reason-on-unknown-form', formKey: 'made-up', values: { reason: 'Donation query' } },
  { label: 'subject-alias-not-applied', formKey: 'contact', values: { subject: 'Media & Press' } },
  { label: 'subject-general-short', formKey: 'contact', values: { subject: 'General' } },
  { label: 'empty-subject-wins-over-reason', formKey: 'contact', values: { subject: '', reason: 'Volunteering' } },
  { label: 'no-subject-no-reason', formKey: 'contact', values: { name: 'x' } },
];

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  collection = mongoose.connection.collection('reason_alias_submissions');
  await collection.insertMany([
    ...VERIFIED_SUBJECTS.map(([subject, category]) => ({ label: `subject:${subject}`, expected: category, formKey: 'contact', values: { subject } })),
    ...VERIFIED_REASONS.map(([reason, category]) => ({ label: `reason:${reason}`, expected: category, formKey: 'contact', values: { reason } })),
    { label: 'subject-wins', expected: 'careers', formKey: 'contact', values: { subject: 'Careers', reason: 'Donation query' } },
    ...UNCLASSIFIED.map((doc) => ({ ...doc, expected: 'other-unknown' })),
  ]);
});

after(async () => {
  await mongoose.disconnect();
  await mem.stop();
});

async function categoriesOf(label) {
  const found = [];
  for (const category of CATEGORY_KEYS) {
    if (await collection.countDocuments({ label, ...buildCategoryFilter(category) })) found.push(category);
  }
  return found;
}

test('the alias table contains exactly the verified CONTACT_REASONS values', () => {
  assert.deepEqual(Object.keys(CONTACT_REASON_ALIASES).sort(), [...contactSeed.CONTACT_REASONS].sort());
  for (const category of Object.values(CONTACT_REASON_ALIASES)) assert.ok(CATEGORY_KEYS.includes(category), category);
});

test('every verified subject is classified into exactly its intended category', async () => {
  for (const [subject, category] of VERIFIED_SUBJECTS) {
    assert.deepEqual(await categoriesOf(`subject:${subject}`), [category], subject);
  }
});

test('every verified /contact reason is classified into exactly its intended category (Media & Press, General, Donation query ...)', async () => {
  for (const [reason, category] of VERIFIED_REASONS) {
    assert.deepEqual(await categoriesOf(`reason:${reason}`), [category], reason);
  }
});

test('a subject, when present, always wins over a reason', async () => {
  assert.deepEqual(await categoriesOf('subject-wins'), ['careers']);
});

test('unknown, near-miss, substring, malformed, non-contact and subject-alias values stay Other/Unknown', async () => {
  for (const { label } of UNCLASSIFIED) {
    assert.deepEqual(await categoriesOf(label), ['other-unknown'], label);
  }
});

test('every submission falls into exactly one category (categories stay mutually exclusive)', async () => {
  for (const doc of await collection.find({}).toArray()) {
    assert.deepEqual(await categoriesOf(doc.label), [doc.expected], doc.label);
  }
});

test('classification never modifies stored submissions', async () => {
  const before = await collection.find({}).sort({ _id: 1 }).toArray();
  for (const category of CATEGORY_KEYS) await collection.find(buildCategoryFilter(category)).toArray();
  assert.deepEqual(await collection.find({}).sort({ _id: 1 }).toArray(), before);
});
