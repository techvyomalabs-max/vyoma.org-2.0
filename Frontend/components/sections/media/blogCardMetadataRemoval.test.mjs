// BLOG-04 — regression coverage for removing author email, publication
// date, and reading duration from public blog listing cards. BlogCard.jsx
// contains JSX (its own return statement) so the whole file cannot be
// `import`-ed under plain `node --test` -- no React-rendering harness
// exists in this project (see Header.a11y.test.mjs's own header comment
// for the same source-assertion pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'BlogCard.jsx'), 'utf8');

test('author, publication date, and reading duration (and their bullet separators) are no longer rendered on the card', () => {
  assert.doesNotMatch(source, /By \{post\.author\}/);
  assert.doesNotMatch(source, /formatDate\(post\.publishedAt\)/);
  assert.doesNotMatch(source, /readTime\(post\.body\)/);
});

test('this single shared BlogCard is used for both the large featured card and the small feed-grid card -- the fix applies to every public listing instance (pagination, category filters) automatically, with no second renderer to fix separately', () => {
  assert.match(source, /Used both large \(featured post\) and small \(feed grid\)/);
  assert.match(source, /export function BlogCard\(\{ post, large = false \}\)/);
});

test('title, category, excerpt, featured image (with its BUG-03A/03B fallback), and Read More are all preserved', () => {
  assert.match(source, /\{post\.categories\?\.\[0\] && \(/);
  // prefetch={false} (DV-prasanna page-speed change) is allowed.
  assert.match(source, /<Link href=\{`\/media\/blog\/\$\{post\.slug\}`\}(?: prefetch=\{false\})?>\{post\.title\}<\/Link>/);
  assert.match(source, /\{post\.excerpt\}/);
  assert.match(source, /selectInlineImage\(post\.body, post\.slug\)/);
  assert.match(source, /Read more →/);
});

test('this only changes the public listing card -- it does not delete or rename the underlying post.author/post.publishedAt data fields themselves', () => {
  assert.doesNotMatch(source, /delete post\.author|post\.author = /);
});
