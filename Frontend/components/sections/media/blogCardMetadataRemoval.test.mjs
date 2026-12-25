// Regression coverage for BlogCard.jsx metadata and non-overlapping category badge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'BlogCard.jsx'), 'utf8');

test('author name and published date are rendered cleanly on the listing card', () => {
  assert.match(source, /formatPublishedDate\(post\.publishedAt\)/);
  assert.match(source, /<span>\{authorName\}<\/span>/);
  assert.match(source, /<time dateTime=\{new Date\(post\.publishedAt\)\.toISOString\(\)\}>\{formattedDate\}<\/time>/);
});

test('category badge sits in its own non-overlapping block above the card title rather than overlapping the cover graphic or title', () => {
  assert.doesNotMatch(source, /absolute left-3 top-3/);
  assert.match(source, /\{post\.categories\?\.\[0\] && \(/);
});

test('this single shared BlogCard is used for both the large featured card and the small feed-grid card', () => {
  assert.match(source, /Used both large \(featured post\) and small \(feed grid\)/);
  assert.match(source, /export function BlogCard\(\{ post, large = false \}\)/);
});

test('title, category, excerpt, featured image (with its BUG-03A/03B fallback), and Read More are all preserved', () => {
  assert.match(source, /<Link href=\{`\/media\/blog\/\$\{post\.slug\}`\}(?: prefetch=\{false\})?>\{post\.title\}<\/Link>/);
  assert.match(source, /\{post\.excerpt\}/);
  assert.match(source, /selectInlineImage\(post\.body, post\.slug\)/);
  assert.match(source, /Read more →/);
});

test('underlying post.author/post.publishedAt data fields are never mutated', () => {
  assert.doesNotMatch(source, /delete post\.author|post\.author = /);
});
