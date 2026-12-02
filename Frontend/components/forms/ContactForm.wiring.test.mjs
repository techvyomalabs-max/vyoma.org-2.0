// ContactForm.jsx is a client component wired to FormData/fetch submission
// -- no React-rendering harness exists in this project for full components
// (see ResourcesTable.wiring.test.mjs's own header comment). This asserts
// the exact wiring points in the real, unmodified source that TASK 4's
// form-specific success message depends on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'ContactForm.jsx'), 'utf8');

test('imports the shared success-content resolver rather than a hardcoded generic message', () => {
  assert.match(source, /import \{ resolveContactSuccessContent \} from '\.\/contactSuccessContent\.mjs'/);
  assert.doesNotMatch(source, /Thanks for reaching out/);
});

test('the success state resolves heading/description from the current subject prop', () => {
  assert.match(source, /resolveContactSuccessContent\(subject\)/);
});

test('the success state shows a confirmation icon (checkmark), consistent with ContactPageForm/CSRProjectsBoard', () => {
  assert.match(source, /<path d="M20 6L9 17l-5-5" \/>/);
});
