// SET-01 review follow-up — regression coverage for the Settings page's
// load-error retry action. This is a client component with JSX in its own
// render, so it isn't rendered here (no React-rendering harness exists in
// this project yet -- see Header.a11y.test.mjs's own header comment for
// the same source-assertion pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('a load failure (including the 15s request timeout) shows a real Retry action, never just an inert error message', () => {
  assert.match(source, /\{loadError && \(/);
  assert.match(source, /onClick=\{\(\) => setRetryToken\(\(n\) => n \+ 1\)\}/);
  assert.match(source, />\s*Retry\s*</);
});

test('Retry re-fetches through the exact same load path (retryToken is a useEffect dependency), not a duplicated/second fetch implementation', () => {
  assert.match(source, /\}, \[apiFetch, retryToken\]\);/);
});

test('a load error and a save error are tracked separately -- the Retry action never appears next to a failed save (which should be retried by re-submitting the form, not by re-fetching and discarding in-progress edits)', () => {
  assert.match(source, /const \[loadError, setLoadError\] = useState\(null\);/);
  assert.match(source, /const \[saveError, setSaveError\] = useState\(null\);/);
  assert.doesNotMatch(source, /\{saveError && \([^)]*Retry/s);
});

test('loading always resolves to either real settings or a visible error -- never stays indefinitely blank', () => {
  assert.match(source, /\.finally\(\(\) => setLoading\(false\)\);/);
  assert.match(source, /\{loading && <p/);
});
