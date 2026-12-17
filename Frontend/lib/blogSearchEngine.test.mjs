import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  phoneticFold,
  autoCorrectBlogQuery,
  predictBlogQueries,
  recommendBlogPosts,
  searchBlogPostsSmart,
  suggestBlogSearch,
} from './blogSearchEngine.js';

const SAMPLE_POSTS = [
  {
    slug: 'why-sanskrit-is-not-finished-it-is-alive',
    title: 'Why Sanskrit Is Not Finished',
    excerpt: 'Explore why Sanskrit continues to live as a spoken and computational language.',
    categories: ['Digital-Sanskrit'],
    tags: ['digitalsanskrit.com'],
    featuredImage: '/uploads/sanskrit.jpg',
    body: '<p>Sanskrit is alive across schools and digital classrooms.</p>',
  },
  {
    slug: 'why-the-amarakosha-was-written-to-be-sung',
    title: 'Why the Amarakosha Was Written to Be Sung',
    excerpt: 'Discover how rhythmic chanting turns Sanskrit vocabulary into effortless memory.',
    categories: ['Digital-Sanskrit'],
    tags: ['amarakosha'],
    featuredImage: '/uploads/amarakosha.jpg',
    body: '<p>The Amarakosha thesaurus is structured in anushtup meter for effortless recall.</p>',
  },
  {
    slug: 'how-panchatantra-teaches-without-teaching',
    title: 'How the Panchatantra Teaches Without Teaching',
    excerpt: 'Stories for children that nurture practical wisdom and ethical clarity.',
    categories: ['Digital-Sanskrit'],
    tags: ['Panchatantra', 'Sanskrit stories for kids'],
    featuredImage: '/uploads/panchatantra.jpg',
    body: '<p>Young learners absorb timeless values through interactive storytelling.</p>',
  },
  {
    slug: 'bhishma-ashtami',
    title: 'Venerating the Warrior of Virtue: Bhīṣma-aṣṭamī and Its Significance',
    excerpt: 'Reflecting on duty, devotion, and Bhīṣma Pitāmaha.',
    categories: ['Bhīṣma-aṣṭamī and Its Significance'],
    tags: [],
    featuredImage: null,
    body: '<p>Bhishma stood as a pillar of dharma on the battlefield of Kurukshetra.</p>',
  },
  {
    slug: 'mahasivaratri',
    title: 'Don’t Miss this ‘High-Impact, less-time-effort-’ occasion: Mahāśivarātri',
    excerpt: 'Understanding stillness, meditation, and the sacred night of Shiva.',
    categories: ['Mahashivaratri'],
    tags: [],
    featuredImage: null,
    body: '<p>Sacred vigilance and chanting during Mahashivaratri uplift the mind.</p>',
  },
  {
    slug: 'medicinal-value-of-21-kinds-of-leaves-offered-in-ganesa-puja',
    title: 'Medicinal Value of 21 Kinds of Leaves that are offered in Gaṇeśa-pūjā',
    excerpt: 'Ayurvedic botanical wisdom woven into traditional Vināyaka Chaturthī worship.',
    categories: ['Ganapathi'],
    tags: ['ganapati', 'Ganeshachaturthi'],
    featuredImage: '/uploads/leaves.jpg',
    body: '<p>Each herb and leaf in the twenty-one patra puja carries healing properties.</p>',
  },
  {
    slug: 'dhanurveda-the-science-of-warfare-and-wisdom-in-indian-knowledge-systems',
    title: 'Dhanurveda: The Science of Warfare and Wisdom in Indian Knowledge Systems',
    excerpt: 'Disciplined archery, inner poise, and ancient Indian strategic knowledge.',
    categories: ['IKS'],
    tags: ['IKS'],
    featuredImage: '/uploads/dhanurveda.jpg',
    body: '<p>True martial mastery combines focus and ethical restraint.</p>',
  },
  {
    slug: 'gandharvaveda-the-science-of-music-and-dance-in-indian-knowledge-systems',
    title: 'Gāndharvaveda: The Science of Music and Dance in Indian Knowledge Systems',
    excerpt: 'Harmony, raga, and expressive movement in classical Indian performing arts.',
    categories: ['IKS'],
    tags: ['IKS'],
    featuredImage: '/uploads/gandharva.jpg',
    body: '<p>Classical music and dance elevate human consciousness.</p>',
  },
];

const CATEGORIES = [
  'Digital-Sanskrit',
  'Bhīṣma-aṣṭamī and Its Significance',
  'Mahashivaratri',
  'Ganapathi',
  'IKS',
];

test('phoneticFold normalizes IAST diacritics and common Indian-English spellings', () => {
  assert.equal(phoneticFold('Bhīṣma-aṣṭamī'), phoneticFold('Bheeshma Ashtami'));
  assert.equal(phoneticFold('Gaṇeśa-pūjā'), phoneticFold('Ganesha Pooja'));
  assert.ok(phoneticFold('Saṃskṛtam').startsWith(phoneticFold('Sanskrit')));
});

test('autoCorrectBlogQuery fixes single and multi-word spelling mistakes accurately', () => {
  const fix1 = autoCorrectBlogQuery(SAMPLE_POSTS, 'snaskrit');
  assert.equal(fix1.wasCorrected, true);
  assert.equal(fix1.correctedQuery, 'sanskrit');

  const fix2 = autoCorrectBlogQuery(SAMPLE_POSTS, 'amarkosa');
  assert.equal(fix2.wasCorrected, true);
  assert.equal(fix2.correctedQuery, 'amarakosha');

  const fix3 = autoCorrectBlogQuery(SAMPLE_POSTS, 'panchtantr');
  assert.equal(fix3.wasCorrected, true);
  assert.equal(fix3.correctedQuery, 'panchatantra');

  const fix4 = autoCorrectBlogQuery(SAMPLE_POSTS, 'maha shivratri');
  assert.equal(fix4.wasCorrected, true);
  assert.equal(fix4.correctedQuery, 'mahasivaratri');
});

test('searchBlogPostsSmart automatically turns wrong searches into accurate results', () => {
  const res = searchBlogPostsSmart(SAMPLE_POSTS, 'amarkosa');
  assert.equal(res.autoCorrected, true);
  assert.equal(res.correctedFrom, 'amarkosa');
  assert.equal(res.correctedTo, 'amarakosha');
  assert.ok(res.items.length >= 1);
  assert.equal(res.items[0].slug, 'why-the-amarakosha-was-written-to-be-sung');

  // Explicit literal flag bypasses auto-correction
  const raw = searchBlogPostsSmart(SAMPLE_POSTS, 'amarkosa', { literal: true });
  assert.equal(raw.autoCorrected, false);
});

test('searchBlogPostsSmart handles IAST/phonetic queries and AI intent synonyms', () => {
  const bheeshma = searchBlogPostsSmart(SAMPLE_POSTS, 'bheeshma ashtami');
  assert.ok(bheeshma.items.some((p) => p.slug === 'bhishma-ashtami'));

  const ganesha = searchBlogPostsSmart(SAMPLE_POSTS, 'ganesha pooja');
  assert.ok(ganesha.items.some((p) => p.slug.includes('ganesa-puja')));

  const kids = searchBlogPostsSmart(SAMPLE_POSTS, 'kids');
  assert.ok(kids.items.some((p) => p.slug.includes('panchatantra')));

  const herbs = searchBlogPostsSmart(SAMPLE_POSTS, 'ayurvedic herbs');
  assert.ok(herbs.items.some((p) => p.slug.includes('medicinal-value')));
});

test('searchBlogPostsSmart ranks title matches above body-only matches', () => {
  const ranked = searchBlogPostsSmart(SAMPLE_POSTS, 'sanskrit');
  assert.equal(ranked.items[0].slug, 'why-sanskrit-is-not-finished-it-is-alive');
});

test('predictBlogQueries shows what user is about to search as they type', () => {
  const preds = predictBlogQueries(SAMPLE_POSTS, CATEGORIES, 'gan');
  assert.ok(preds.some((p) => p.text.toLowerCase().includes('ganap')));

  const typoPreds = predictBlogQueries(SAMPLE_POSTS, CATEGORIES, 'snask');
  assert.ok(typoPreds.some((p) => p.type === 'correction' || p.text.toLowerCase().includes('sanskrit')));
});

test('suggestBlogSearch and recommendBlogPosts provide AI recommendations even on zero hits', () => {
  const s = suggestBlogSearch(SAMPLE_POSTS, CATEGORIES, 'sanskrit', { category: 'IKS' });
  assert.ok(s.unfilteredCount >= 1);

  const snaskSuggest = suggestBlogSearch(SAMPLE_POSTS, CATEGORIES, 'snask');
  assert.equal(snaskSuggest.autoCorrected, true);
  assert.equal(snaskSuggest.correctedTo, 'sanskrit');
  assert.ok(snaskSuggest.articles.length >= 1);

  const emptyRecs = recommendBlogPosts(SAMPLE_POSTS, { query: 'music', matchedPosts: [], limit: 3 });
  assert.equal(emptyRecs.length, 3);
  assert.ok(emptyRecs[0].slug.includes('gandharvaveda'));

  const zeroQuery = suggestBlogSearch(SAMPLE_POSTS, CATEGORIES, '');
  assert.ok(zeroQuery.predictions.length >= 4);
  assert.ok(zeroQuery.articles.length >= 3);
});
