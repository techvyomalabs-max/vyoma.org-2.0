// TASK 5 — deeper coverage for the professional form-notification template
// (MAIL-01/02/03), beyond the escaping-focused regression suite in
// Backend/src/modules/forms/forms.notificationEscaping.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFormNotificationEmail } from './formNotification.js';
import { formatIstDateTime } from './layout.js';

test('IST date/time formatting is consistent and includes the "IST" suffix', () => {
  const d = new Date('2026-06-15T10:30:00.000Z'); // 16:00 IST
  const formatted = formatIstDateTime(d);
  assert.match(formatted, /IST$/);
  assert.match(formatted, /4:00\s*pm/i);
  assert.match(formatted, /15 Jun 2026/);
});

test('the submission timestamp passed in is used, not always "now"', () => {
  const fixed = new Date('2025-01-01T00:00:00.000Z');
  const { html, text } = buildFormNotificationEmail('contact', { name: 'A', email: 'a@example.test', message: 'hi' }, fixed);
  const expected = formatIstDateTime(fixed);
  assert.ok(html.includes(expected));
  assert.ok(text.includes(expected));
});

test('CSR enquiry renders its own distinct fields (organisation, mobile, project of interest), not the generic contact shape', () => {
  const { html } = buildFormNotificationEmail('csr-enquiry', {
    name: 'Partner Org Contact',
    email: 'partner@example.test',
    organisation: 'Example Foundation',
    mobile: '+91 98765 43210',
    projectOfInterest: 'SSS Experience Center – Vyoma HQ',
    message: 'Interested in partnering.',
  });
  assert.match(html, />Organisation</);
  assert.match(html, />Example Foundation</);
  assert.match(html, />Mobile</);
  assert.match(html, /\+91 98765 43210/);
  assert.match(html, />Project of Interest</);
  assert.match(html, /SSS Experience Center/);
});

test('CSR enquiry falls back to the "comment" field if "message" is absent', () => {
  const { html } = buildFormNotificationEmail('csr-enquiry', {
    name: 'A',
    email: 'a@example.test',
    organisation: 'Org',
    mobile: '+911234567890',
    comment: 'Only comment was provided, no message key.',
  });
  assert.match(html, /Only comment was provided/);
});

test('newsletter renders only the email field, nothing else', () => {
  const { html, subject } = buildFormNotificationEmail('newsletter', { email: 'subscriber@example.test' });
  assert.equal(subject, 'New Newsletter Subscription – Vyoma.org');
  assert.match(html, /subscriber@example\.test/);
  assert.doesNotMatch(html, />Name</);
  assert.doesNotMatch(html, />Message</);
});

test('the rendered HTML is mobile/Outlook-safe: table-based layout, inline styles only, no external resources, responsive viewport meta', () => {
  const { html } = buildFormNotificationEmail('contact', { name: 'A', email: 'a@example.test', message: 'hi' });
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1\.0">/);
  assert.match(html, /<table role="presentation"/);
  assert.doesNotMatch(html, /<link rel="stylesheet"/);
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /url\(https?:/); // no external background-image/font references
});

test('a meaningful plain-text alternative is always produced alongside the HTML', () => {
  const { html, text } = buildFormNotificationEmail('contact', {
    name: 'Jane Doe',
    email: 'jane@example.test',
    message: 'A real multi-word message body.',
  });
  assert.notEqual(text, html);
  assert.match(text, /Jane Doe/);
  assert.match(text, /A real multi-word message body\./);
  assert.doesNotMatch(text, /<[a-z]+>/i, 'plain-text alternative must contain no HTML tags');
});
