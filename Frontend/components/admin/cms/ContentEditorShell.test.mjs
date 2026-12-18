// UI-10 — regression coverage for ContentEditorShell's conversion to the
// shared Button component. This is the single generic editor shell every
// CMS section (Home, About, Our Work, Impact, Credibility, Join Us, ...)
// reuses, so fixing its Save/Publish/Unpublish buttons here covers all of
// them at once. No React-rendering harness exists in this project (see
// Header.a11y.test.mjs's own header comment); this asserts the real
// source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'ContentEditorShell.jsx'), 'utf8');

test('Save draft, Publish, and Unpublish all use the shared Button component with the semantically-appropriate variant (solid/admin-success/admin-destructive)', () => {
  assert.match(source, /import \{ Button \} from '@\/components\/common\/Button';/);
  assert.match(source, /<Button\s*\n\s*type="button"\s*\n\s*variant="solid"\s*\n\s*disabled=\{busy === 'draft'\}/);
  assert.match(source, /<Button\s*\n\s*type="button"\s*\n\s*variant="admin-success"\s*\n\s*disabled=\{busy === 'publish'\}/);
  assert.match(source, /<Button\s*\n\s*type="button"\s*\n\s*variant="admin-destructive"\s*\n\s*disabled=\{busy === 'unpublish'\}/);
});

test('loading reuses the EXISTING busy state exactly -- no new async state variable was introduced', () => {
  assert.match(source, /loading=\{busy === 'draft'\}/);
  assert.match(source, /loading=\{busy === 'publish'\}/);
  assert.match(source, /loading=\{busy === 'unpublish'\}/);
  // The hook's async state is still just `busy` (CMS-003 added the
  // conflict/pending-draft fields, which are not loading state), and the
  // shell itself introduces no useState for loading.
  assert.match(source, /const \{\s*doc,\s*draftValue,\s*setSectionValue,\s*revisions,\s*loading,\s*error,\s*busy,\s*saveDraft,\s*publish,\s*unpublish,\s*restore,/);
  assert.doesNotMatch(source, /useState\([^)]*\)[^\n]*(loading|Loading)/);
});

test('the exact existing dynamic labels (Saving…/Publishing…/Unpublishing…) are preserved unchanged -- the loading spinner is additional feedback, not a replacement for the text change', () => {
  assert.match(source, /\{busy === 'draft' \? 'Saving…' : 'Save draft'\}/);
  assert.match(source, /\{busy === 'publish' \? 'Publishing…' : 'Publish'\}/);
  assert.match(source, /\{busy === 'unpublish' \? 'Unpublishing…' : 'Unpublish'\}/);
});

test('the onClick handlers and the Unpublish button\'s existing confirm-dialog trigger flow are unchanged', () => {
  assert.match(source, /onClick=\{\(\) => saveDraft\(validate\)\}/);
  assert.match(source, /onClick=\{\(\) => publish\(validate\)\}/);
  assert.match(source, /onClick=\{\(\) => setConfirmUnpublish\(true\)\}/);
  assert.match(source, /<ConfirmDialog\s*\n\s*open=\{confirmUnpublish\}/);
});

test('the Restore action (a compact, inline list action inside the revision-history table) is left as a plain text control, not converted to a large Button -- "preserve compact table actions" from the design spec', () => {
  const restoreButton = source.slice(source.indexOf('revisions.map'), source.indexOf('</ul>'));
  assert.match(restoreButton, /<button\b/);
  assert.doesNotMatch(restoreButton, /<Button\b/);
});
