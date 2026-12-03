// CSRProjectsBoard.jsx is a client component with no React-rendering
// harness in this project (see ResourcesTable.wiring.test.mjs's own header
// comment). This asserts the exact wiring points in the real, unmodified
// source for TASK 4's CSR-specific success message and icon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'CSRProjectsBoard.jsx'), 'utf8');

test('the success state shows the approved CSR-specific heading and description, not the old generic line', () => {
  assert.match(source, /Thank you for your CSR enquiry!/);
  assert.match(
    source,
    /Your enquiry has been received successfully\. Our team will connect with you to discuss potential CSR/
  );
  assert.doesNotMatch(source, /we&apos;ve received your enquiry and will be in touch/);
});

test('the success state shows a confirmation icon, consistent with ContactForm/ContactPageForm', () => {
  assert.match(source, /<path d="M20 6L9 17l-5-5" \/>/);
});
