import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeBlogTitle,
  normalizeCategoryName,
  resolveCategories,
  resolveFeaturedImage,
  normalizeBlogBody,
} from './blogPresentation.js';

test('normalizeBlogTitle removes stray whitespace before question marks', () => {
  assert.equal(normalizeBlogTitle('How Saṃskṛtam\u00a0?'), 'How Saṃskṛtam?');
  assert.equal(normalizeBlogTitle('Why Saṃskṛtam ?'), 'Why Saṃskṛtam?');
});

test('resolveCategories assigns Festivals to Raksha Bandhan article and fixes Guru- purnima typo', () => {
  assert.deepEqual(
    resolveCategories(
      { slug: 'raksha-bandhan-gift-a-year-of-sanskrit' },
      { categories: ['Digital-Sanskrit', 'Festivals'] }
    ),
    ['Festivals']
  );
  assert.equal(normalizeCategoryName('Guru- purnima'), 'Guru Pūrṇimā');
  assert.deepEqual(
    resolveCategories({ slug: 'guru-purnima' }, { categories: ['Guru- purnima'] }),
    ['Guru Pūrṇimā']
  );
  assert.deepEqual(resolveCategories({ slug: 'how-samskrtam' }, { categories: [] }), ['IKS']);
});

test('resolveFeaturedImage returns only the CMS cover image (no per-slug fallbacks in code)', () => {
  const existing = { url: 'https://d212p1v4mp4t9l.cloudfront.net/media/cover.jpg', alt: 'Custom' };
  assert.deepEqual(resolveFeaturedImage({ slug: 'ramanavami' }, { featuredImage: existing }), existing);
  for (const slug of ['yoga-day', 'ramanavami', 'mahasivaratri', 'unveiling-the-mysteries-of-ganapati']) {
    assert.equal(resolveFeaturedImage({ slug }, { featuredImage: null }), null);
    assert.equal(resolveFeaturedImage({ slug }, { featuredImage: { url: '', alt: 'x' } }), null);
  }
});

test('normalizeBlogBody removes empty anchors, repairs broken WP links, rewrites /media/blog links to /blog, and auto-links bare URLs', () => {
  const raw =
    '<h3><a rel="noopener noreferrer" target="_blank"></a>Heading</h3>' +
    '<p>Watch – https://shorturl.at/kqsvP and visit www.ayurtimes.com.</p>' +
    '<p><a href="https://www.vyoma.org/new-letter/" target="_blank"><strong>https://www.vyoma.org/new-letter/</strong></a></p>' +
    '<p><a href="/media/blog/raksha-bandhan-gift-a-year-of-sanskrit">Raksha Bandhan</a></p>';

  const cleaned = normalizeBlogBody(raw);
  assert.doesNotMatch(cleaned, /<a[^>]*>\s*<\/a>/);
  assert.match(cleaned, /<a href="https:\/\/shorturl\.at\/kqsvP" target="_blank" rel="noopener noreferrer">https:\/\/shorturl\.at\/kqsvP<\/a>/);
  assert.match(cleaned, /<a href="https:\/\/www\.ayurtimes\.com" target="_blank" rel="noopener noreferrer">www\.ayurtimes\.com<\/a>/);
  assert.match(cleaned, /<a href="\/media\/newsletter"><strong>Vyoma Newsletter<\/strong><\/a>/);
  assert.match(cleaned, /<a href="\/blog\/raksha-bandhan-gift-a-year-of-sanskrit">Raksha Bandhan<\/a>/);
});

test('normalizeBlogBody groups standalone and split author bio blocks into .blog-author-card and removes empty spacers', () => {
  const singleAuthor =
    '<figure><img src="https://vyoma.org/wp-content/uploads/2026/08/SKR.png" alt="Dr. Sowmya" /></figure>' +
    '<p><strong>Dr. Sowmya Krishnapur</strong></p>' +
    '<p><em>Chief Learning Officer</em></p>' +
    '<p></p>';
  const outSingle = normalizeBlogBody(singleAuthor);
  assert.match(outSingle, /class="blog-author-card"/);
  assert.match(outSingle, /<strong class="blog-author-name">Dr\. Sowmya Krishnapur<\/strong>/);
  assert.match(outSingle, /<span class="blog-author-role">Chief Learning Officer<\/span>/);
  assert.doesNotMatch(outSingle, /<p><\/p>/);

  const splitAuthor =
    '<p><strong>Name </strong>– Vinay C (Sharma)</p>' +
    '<figure><img src="https://vyoma.org/wp-content/uploads/2023/09/author.jpg" alt="" /></figure>' +
    '<p><strong>Designation </strong>– Linguist</p>' +
    '<p><strong>Qualification and Specialization</strong> – M.A Sanskrit</p>';
  const outSplit = normalizeBlogBody(splitAuthor);
  assert.match(outSplit, /class="blog-author-card"/);
  assert.match(outSplit, /alt="Vinay C \(Sharma\)"/);
  assert.match(outSplit, /Linguist · M\.A Sanskrit/);

  const multiTable =
    '<figure><table><tbody>' +
    '<tr><td><img src="https://vyoma.org/a/Vishwanathan.png" alt="Dr. Vishwanathan" /></td><td><img src="https://vyoma.org/a/SKR.png" alt="Dr. Sowmya" /></td></tr>' +
    '<tr><td><strong>Dr. Vishwanathan</strong><br /><em>CEO</em></td><td><strong>Dr. Sowmya</strong><br /><em>CLO</em></td></tr>' +
    '</tbody></table></figure>';
  const outMulti = normalizeBlogBody(multiTable);
  assert.match(outMulti, /class="blog-authors-grid"/);
  assert.doesNotMatch(outMulti, /<table>/);
  assert.match(outMulti, /Dr\. Sowmya/);
});
