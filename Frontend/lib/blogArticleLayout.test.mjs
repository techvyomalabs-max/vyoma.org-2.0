import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareBlogArticleContent } from './blogArticleLayout.mjs';

test('extracts normalized multi-author grid out of body into structured authors list', () => {
  const html =
    '<div class="blog-authors-grid">' +
    '<div class="blog-author-card blog-author-card--stacked"><img src="https://vyoma.org/SKR.png" alt="Dr. Sowmya" class="blog-author-avatar" /><div class="blog-author-meta"><strong class="blog-author-name">Dr. Sowmya</strong><span class="blog-author-role">CLO</span></div></div>' +
    '<div class="blog-author-card blog-author-card--stacked"><img src="https://vyoma.org/Venkat-sir.png" alt="Dr. Venkat" class="blog-author-avatar" /><div class="blog-author-meta"><strong class="blog-author-name">Dr. Venkat</strong><span class="blog-author-role">COO</span></div></div>' +
    '</div><p>Article paragraph text.</p>';

  const result = prepareBlogArticleContent(html, { fallbackAuthor: 'Vyoma' });
  assert.equal(result.authors.length, 2);
  assert.deepEqual(result.authors[0], {
    name: 'Dr. Sowmya',
    role: 'CLO',
    avatarUrl: 'https://vyoma.org/SKR.png',
    avatarAlt: 'Dr. Sowmya',
  });
  assert.equal(result.body, '<p>Article paragraph text.</p>');
});

test('extracts arbitrary admin-uploaded portrait author block even when filename is generic', () => {
  const html =
    '<figure><img src="https://cdn.example.com/team-photo-final.jpg" alt="Prof. Sharma" /></figure>' +
    '<p><strong>Prof. R. Sharma</strong></p>' +
    '<p><em>Sanskrit Scholar, Vyoma Linguistic Labs Foundation</em></p>' +
    '<p>Body starts here.</p>';

  const result = prepareBlogArticleContent(html);
  assert.equal(result.authors.length, 1);
  assert.equal(result.authors[0].name, 'Prof. R. Sharma');
  assert.equal(result.authors[0].avatarUrl, 'https://cdn.example.com/team-photo-final.jpg');
  assert.equal(result.body, '<p>Body starts here.</p>');
});

test('extracts Research and Guidance credits when no portrait image exists', () => {
  const html =
    '<p>Closing paragraph.</p>' +
    '<p><strong>Research</strong> – Dr. Leena R. Doshi<br /><strong>Guidance</strong> – Dr. Sowmya Krishnapur</p>';

  const result = prepareBlogArticleContent(html);
  assert.equal(result.authors.length, 2);
  assert.equal(result.authors[0].name, 'Dr. Leena R. Doshi');
  assert.equal(result.authors[0].role, 'Research Author');
  assert.equal(result.authors[1].name, 'Dr. Sowmya Krishnapur');
  assert.equal(result.body, '<p>Closing paragraph.</p>');
});

test('removes duplicate leading figure when inline image serves as hero cover and calculates reading time', () => {
  const html =
    '<div><figure><img src="https://vyoma.org/wp-content/uploads/2023/09/Ganesha.png" alt="" /></figure><div><h1></h1><p></p></div></div>' +
    '<p>' +
    'word '.repeat(390) +
    '</p>';

  const result = prepareBlogArticleContent(html, {
    coverUrl: 'https://vyoma.org/wp-content/uploads/2023/09/Ganesha.png',
    fallbackAuthor: 'Vyoma',
  });
  assert.ok(!result.body.includes('Ganesha.png'), 'duplicate leading cover image should be removed from body');
  assert.equal(result.authors[0].name, 'Vyoma Editorial Team');
  assert.equal(result.readTimeMinutes, 2);
});
