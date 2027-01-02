// BUG-03: branded 404 page (app/not-found.js). Next.js renders this file for
// any unmatched URL and for notFound() calls, with the real 404 status.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'not-found.js'), 'utf8');

test('shows the Vyoma logo, a "Page not found" heading and a working Back to Home link', () => {
  assert.match(source, /src="\/images\/Vyoma_logo\.png"/);
  assert.match(source, /alt="Vyoma home"/);
  assert.match(source, /<h1[^>]*>Page not found<\/h1>/);
  assert.match(source, /<Button variant="solid" size="lg" href="\/">\s*Back to Home\s*<\/Button>/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'images', 'Vyoma_logo.png')));
});

test('never redirects (keeps the real 404) and is not indexed', () => {
  assert.doesNotMatch(source, /redirect\(|permanentRedirect\(|router\.push|window\.location/);
  assert.match(source, /robots: \{ index: false, follow: false \}/);
  assert.match(source, /title: 'Page not found'/);
});
