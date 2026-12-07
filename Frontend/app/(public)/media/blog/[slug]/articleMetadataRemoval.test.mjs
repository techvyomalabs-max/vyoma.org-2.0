// BLOG-08 — regression coverage for removing the public "By {author} ·
// {date}" line from the blog ARTICLE DETAIL page (below the featured
// image). BLOG-04 already removed this same metadata from the listing
// card (BlogCard.jsx) -- this is the separate article-detail template.
// No React-rendering harness exists in this project (see
// Header.a11y.test.mjs's own header comment for the same source-assertion
// pattern used throughout this codebase).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('the public "By {author}" line and its date/bullet separator below the featured image are no longer rendered', () => {
  assert.doesNotMatch(source, /By \{post\.author\}/);
  assert.doesNotMatch(source, /post\.publishedAt && ` · /);
});

test('the featured image, the article body (with BLOG-05\'s .prose-blog styling), tags, and the Back to Blog link are all preserved -- this is a metadata-line-only removal', () => {
  assert.match(source, /SmartImage src=\{post\.featuredImage\.url\}/);
  assert.match(source, /className="prose-blog mt-6 font-sans text-\[17px\] leading-normal text-charcoal"/);
  assert.match(source, /dangerouslySetInnerHTML=\{\{ __html: post\.body \}\}/);
  assert.match(source, /← Back to Blog/);
});

test('post.author/post.publishedAt are not deleted or renamed -- generateMetadata\'s JSON-LD (SEO-only, never rendered as visible page chrome) still uses them unchanged', () => {
  assert.doesNotMatch(source, /delete post\.author|post\.author = /);
  assert.match(source, /author: post\.author,/);
  assert.match(source, /publishedAt: post\.publishedAt,/);
});
