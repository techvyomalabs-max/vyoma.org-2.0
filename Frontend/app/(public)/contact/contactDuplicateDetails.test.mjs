// QA regression: the Contact page showed the email and phone twice -- as
// pill badges beside "How can we connect?" and again in the "Contact
// details" card. The badges are removed; the card stays the single place
// these channels appear, with the contact form untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('the email and phone each appear exactly once (in the Contact details card)', () => {
  assert.equal(source.match(/href=\{`mailto:/g)?.length, 1);
  assert.equal(source.match(/href=\{`tel:\$\{PHONE\}`\}/g)?.length, 1);
  assert.match(source, />Contact details</);
});

test('the removed pill-badge markup is gone from the heading row', () => {
  assert.doesNotMatch(source, /rounded-full border border-vyoma-blue\/15 bg-white px-3\.5 py-1\.5/);
});

test('the contact form, phone hours and office details are still rendered', () => {
  assert.match(source, /<ContactPageForm reasons=\{CONTACT_REASONS\} \/>/);
  assert.match(source, /\{OFFICE_HOURS\}/);
  assert.match(source, /Call \/ SMS \/ WhatsApp/);
  assert.match(source, /Registered Office/);
});
