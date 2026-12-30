import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOmantriCatalog,
  searchOmantriCatalog,
  highlightSegments,
  shortenUrl,
  sortEntriesByQuery,
} from './omantriSearch.mjs';

const SAMPLE_SERIES = [
  { key: 'A', label: 'A - Series: Universal', categories: ['A1 - Kośa', 'A2 - Encyclopedic Bhāratīya Literature'] },
  { key: 'B', label: 'B - Series: Domain Specific', categories: ['B 7 - Medical and Health sciences', 'B 10 - Performing Arts'] },
  { key: 'C', label: 'C - Series: Auxiliary Tools', categories: ['C 3 - AI Tools and Links'] },
];

const SAMPLE_CATEGORIES = [
  'A1 - Kośa',
  'A2 - Encyclopedic Bhāratīya Literature',
  'B 7 - Medical and Health sciences',
  'B 10 - Performing Arts',
  'C 3 - AI Tools and Links',
];

const SAMPLE_ROWS = {
  'A1 - Kośa': [
    { topic: 'Aggregators', title: 'https://kosha.sanskrit.today/', desc: 'Dictionary portal', link: 'https://kosha.sanskrit.today/' },
    { topic: 'Aggregators', title: 'https://sanskritkosha.com/', desc: 'Unified search', link: 'https://sanskritkosha.com/' },
    { topic: 'Amarakośa', title: 'https://example.org/amarakosha', desc: 'Classical lexicon', link: 'https://example.org/amarakosha' },
  ],
  'A2 - Encyclopedic Bhāratīya Literature': [
    { topic: 'a. Ṛgveda', title: 'https://vedicheritage.gov.in/samhitas/rigveda/?fbclid=xyz', desc: 'Vedic samhita portal', link: 'https://vedicheritage.gov.in/samhitas/rigveda/?fbclid=xyz' },
    { topic: 'a. Rāmāyaṇa', title: 'https://valmikiramayan.net/', desc: 'Epic with commentary', link: 'https://valmikiramayan.net/' },
  ],
  'B 7 - Medical and Health sciences': [
    { topic: 'Āyurveda', title: 'https://example.org/ayurveda-1', desc: 'Caraka Saṃhitā', link: 'https://example.org/ayurveda-1' },
    { topic: 'Āyurveda', title: 'https://example.org/ayurveda-2', desc: 'Suśruta Saṃhitā', link: 'https://example.org/ayurveda-2' },
    { topic: 'Yoga', title: 'https://example.org/yoga', desc: 'Patañjali', link: 'https://example.org/yoga' },
  ],
  'B 10 - Performing Arts': [
    { topic: 'Nāṭyaśāstra', title: 'https://example.org/natya', desc: 'Drama and performing arts', link: 'https://example.org/natya' },
    { topic: 'Gāndharva veda', title: 'https://example.org/gandharva', desc: 'Classical music science', link: 'https://example.org/gandharva' },
  ],
  'C 3 - AI Tools and Links': [
    { topic: 'AIKosh', title: 'https://aikosh.indiaai.gov.in/home', desc: 'India-specific AI datasets', link: 'https://aikosh.indiaai.gov.in/home' },
    { topic: 'DakshGPT', title: 'https://example.org/dakshgpt', desc: 'Sanskrit GPT tutor', link: 'https://example.org/dakshgpt' },
  ],
};

test('buildOmantriCatalog groups resources by domain + topic and exposes sorted keywords + related topics', () => {
  const catalog = buildOmantriCatalog({
    series: SAMPLE_SERIES,
    categories: SAMPLE_CATEGORIES,
    rows: SAMPLE_ROWS,
  });
  assert.deepEqual(catalog.keywords, ['a. Rāmāyaṇa', 'a. Ṛgveda', 'Aggregators', 'AIKosh', 'Amarakośa', 'Āyurveda', 'DakshGPT', 'Gāndharva veda', 'Nāṭyaśāstra', 'Yoga']);
  const ayurveda = catalog.documents.find((d) => d.topic === 'Āyurveda');
  assert.equal(ayurveda.resources.length, 2);
  assert.deepEqual(ayurveda.relatedTopics, ['Yoga']);
});

test('searchOmantriCatalog enforces precision word boundaries, directional concept aliases, and safe typo correction', () => {
  const catalog = buildOmantriCatalog({
    series: SAMPLE_SERIES,
    categories: SAMPLE_CATEGORIES,
    rows: SAMPLE_ROWS,
  });

  // Plain ASCII matches IAST Āyurveda
  const ayurveda = searchOmantriCatalog(catalog, { query: 'Ayurveda' });
  assert.equal(ayurveda.items[0].topic, 'Āyurveda');

  // Short term "ai" uses whole-word precision: never matches "Samhita" or URLs like "aitareya", and finds AIKosh/DakshGPT
  const ai = searchOmantriCatalog(catalog, { query: 'ai' });
  assert.ok(ai.items.every((d) => d.domain === 'C 3 - AI Tools and Links'));

  // "music" maps via directional concept alias to Gāndharva veda, NEVER mistyped to "medical"
  const music = searchOmantriCatalog(catalog, { query: 'music' });
  assert.ok(music.items.length >= 1);
  assert.equal(music.items[0].domain, 'B 10 - Performing Arts');

  // Spelling typo tolerance works cleanly when close
  const typo = searchOmantriCatalog(catalog, { query: 'Amaraksha' });
  assert.equal(typo.items[0].topic, 'Amarakośa');

  // Nonsense query returns 0 rather than noisy wrong correction
  const nonsense = searchOmantriCatalog(catalog, { query: 'zzzzqwerty' });
  assert.equal(nonsense.items.length, 0);

  // Keyword filter alone
  const kw = searchOmantriCatalog(catalog, { keyword: 'Aggregators' });
  assert.equal(kw.items.length, 1);
  assert.equal(kw.items[0].resources.length, 2);
});

test('sortEntriesByQuery floats entries whose description matches the query to the top', () => {
  const sorted = sortEntriesByQuery(
    [
      { href: 'https://example.org/a', desc: 'Caraka Samhita' },
      { href: 'https://example.org/b', desc: 'Susruta Samhita surgery' },
    ],
    'surgery'
  );
  assert.equal(sorted[0].href, 'https://example.org/b');
});

test('highlightSegments and shortenUrl format displays accurately', () => {
  const parts = highlightSegments('Āyurveda Portal', 'ayurveda');
  assert.equal(parts[0].text, 'Āyurveda');
  assert.equal(parts[0].match, true);
  assert.equal(shortenUrl('https://www.wisdomlib.org/hinduism/'), 'wisdomlib.org/hinduism');
});
