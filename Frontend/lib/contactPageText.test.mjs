import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONTACT_TEXT_DEFAULTS,
  CONTACT_TEXT_FIELDS,
  resolveClosing,
  resolveClosingLink,
  resolveContactText,
  validateContactPage,
} from './contactPageText.mjs';
import { setPageTextField } from './cmsPageText.mjs';

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
// Comments may mention old wording; only code is checked.
const code = (rel) => read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('never saved: every label is exactly today\'s text', () => {
  const t = resolveContactText(undefined);
  assert.deepEqual(t, { ...CONTACT_TEXT_DEFAULTS });
  assert.equal(t.formEyebrow, 'Send a Message');
  assert.equal(t.formHeading, 'Write to our team');
  assert.equal(t.mapSubtitle, 'Nagarabhavi · Bengaluru');
  assert.equal(t.channelPhoneLabel, 'Call / SMS / WhatsApp');
  assert.equal(t.officesHeading, 'Offices & Community');
  assert.equal(t.submitLabel, 'Send Message');
  assert.equal(t.messagePlaceholder, 'How can we help?');
  assert.equal(t.responseNote, 'We typically respond within 2 business days.');
  assert.deepEqual(resolveClosingLink(undefined), { label: 'sanskritfromhome.org', url: 'https://sanskritfromhome.org', external: true });
});

test('saved empty optional text is hidden and stays hidden; text edits are shown', () => {
  let stored = setPageTextField(undefined, CONTACT_TEXT_DEFAULTS, 'formHeading', '');
  stored = setPageTextField(stored, CONTACT_TEXT_DEFAULTS, 'followUsLabel', 'Find us online');
  const t = resolveContactText(JSON.parse(JSON.stringify(stored)));
  assert.equal(t.formHeading, '');
  assert.equal(t.followUsLabel, 'Find us online');
  assert.equal(t.formEyebrow, 'Send a Message');
  assert.equal(validateContactPage({ CONTACT_TEXT: stored }), null);
});

test('required form labels cannot be saved empty', () => {
  for (const f of CONTACT_TEXT_FIELDS.filter((x) => x.required)) {
    assert.match(validateContactPage({ CONTACT_TEXT: { [f.key]: ' ' } }), /is required/, f.key);
  }
  assert.deepEqual(
    CONTACT_TEXT_FIELDS.filter((x) => x.required).map((x) => x.key).sort(),
    ['emailLabel', 'messageLabel', 'nameLabel', 'phoneLabel', 'reasonLabel', 'reasonPlaceholder', 'submitLabel'],
  );
});

test('closing link: editable, removable, unsafe addresses refused', () => {
  assert.deepEqual(resolveClosingLink({ label: 'Learn Sanskrit', url: '/our-work' }), { label: 'Learn Sanskrit', url: '/our-work', external: false });
  assert.equal(resolveClosingLink({ label: '', url: 'https://sanskritfromhome.org' }), null);
  assert.equal(resolveClosingLink({ label: 'x', url: '' }), null);
  assert.equal(resolveClosingLink({ label: 'x', url: 'javascript:alert(1)' }), null);
  assert.match(validateContactPage({ CLOSING_LINK: { label: 'x', url: 'javascript:alert(1)' } }), /must start with https:\/\//);
  assert.match(validateContactPage({ CLOSING_LINK: { label: 'x', url: 'http://example.org' } }), /must start with https:\/\//);
  assert.equal(validateContactPage({ CLOSING_LINK: { label: '', url: '' } }), null);
});

test('closing paragraph hides entirely when line and link are empty', () => {
  assert.equal(resolveClosing('', { label: '', url: '' }), null);
  assert.equal(resolveClosing('  ', { label: 'x', url: '' }), null);
  assert.deepEqual(resolveClosing('Visit', { label: '', url: '' }), { text: 'Visit', link: null });
  assert.equal(resolveClosing(undefined, undefined).link.label, 'sanskritfromhome.org');
});

test('public Contact page: labels from CONTACT_TEXT, empty elements not rendered', () => {
  const src = code('app/(public)/contact/page.js');
  assert.match(src, /resolveContactText\(CONTACT_TEXT\)/);
  assert.match(src, /<ContactPageForm reasons=\{CONTACT_REASONS\} text=\{text\} \/>/);
  for (const text of ['Send a Message', 'Write to our team', 'Working Office Location', 'Open in Maps', 'Direct Channels', 'Offices &amp; Community', 'View on Google Maps', 'Follow us', 'sanskritfromhome.org']) {
    assert.ok(!src.includes(text), `no hardcoded "${text}"`);
  }
  // Office hours and registration note render exactly as on main.
  assert.match(src, /\{OFFICE_HOURS\}/);
  assert.match(src, /\{REGISTRATION_NOTE\}/);
  assert.match(src, /\{closing && \(/);
  assert.match(src, /\{text\.formHeading && \(/);
  assert.match(src, /\{text\.channelsHeading && \(/);
  assert.match(src, /\{text\.officesHeading && <h3 /);
  // Unchanged: public email, phone link, social analytics attribute.
  assert.match(src, /href=\{`mailto:\$\{PUBLIC_CONTACT_EMAIL\}`\}/);
  assert.match(src, /data-analytics-link="social"/);
});

test('ContactPageForm: visible wording from props; validation, submission and routing unchanged', () => {
  const src = code('components/sections/contact/ContactPageForm.jsx');
  assert.match(src, /export function ContactPageForm\(\{ reasons, text \}\)/);
  for (const k of ['nameLabel', 'emailLabel', 'reasonLabel', 'reasonPlaceholder', 'messageLabel', 'submitLabel', 'responseNote']) assert.ok(src.includes(`t.${k}`), k);
  assert.ok(!src.includes("'Send Message'") && !src.includes('How can we help?') && !src.includes('2 business days'));
  assert.match(src, /submitForm\('contact', \{ values, sourceUrl: '\/contact' \}\)/);
  assert.match(src, /errors\.reason = 'Please select a reason\.'/);
  // #117: pending label 'Submitting…' and the Careers / Job Application wording stay fixed in code.
  assert.match(src, /pending \? 'Submitting…' : isCareerApplication \? 'Submit Application' : t\.submitLabel/);
  assert.match(src, /isCareerApplication \? 'Description \/ Message' : t\.messageLabel/);
});

test('admin Contact editor: Page text tab, closing link, D3 notes, composed validation', () => {
  const src = read('app/admin/content/contact/page.js');
  assert.match(src, /key: 'CONTACT_TEXT'/);
  assert.match(src, /Form: ClosingForm/);
  assert.match(src, /validate=\{validateContactPage\}/);
  assert.equal(src.match(/<NotShownNote/g)?.length, 2);
  const form = read('components/admin/cms/contact/ContactTextForm.jsx');
  assert.match(form, /onSectionChange\('CLOSING_LINK'/);
});
