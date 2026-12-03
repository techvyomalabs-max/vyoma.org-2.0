// ContactPageForm.jsx is a client component wired to FormData/fetch
// submission -- no React-rendering harness exists in this project for full
// components (see ResourcesTable.wiring.test.mjs's own header comment).
// This asserts the exact wiring points in the real, unmodified source that
// TASK 4's form-specific success message depends on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'ContactPageForm.jsx'), 'utf8');

test('imports the same shared success-content resolver ContactForm.jsx uses', () => {
  assert.match(source, /import \{ resolveContactSuccessContent \} from '@\/components\/forms\/contactSuccessContent\.mjs'/);
});

test('captures the submitted reason and resolves the success message from it (not a hardcoded "2 business days" string)', () => {
  assert.match(source, /setSentReason\(values\.reason\)/);
  assert.match(source, /resolveContactSuccessContent\(sentReason\)/);
  assert.doesNotMatch(source, /Thank you — your message is on its way\./);
});

test('still shows the existing confirmation icon unchanged', () => {
  assert.match(source, /<path d="M20 6L9 17l-5-5" \/>/);
});
