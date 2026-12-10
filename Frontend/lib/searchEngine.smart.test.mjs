import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoCorrectQuery, searchEntriesSmart } from './searchEngine.js';
import { SEARCH_REGISTRY } from './searchRegistry.js';
import {
  registryEntryToSearchEntry,
  faqGroupsToSearchEntries,
  ourWorkContentToSearchEntries,
  credibilityContentToSearchEntries,
  mediaContentToSearchEntries,
} from './searchAdapters.js';

const BASE_ENTRIES = SEARCH_REGISTRY.map(registryEntryToSearchEntry).filter(Boolean);

test('autoCorrectQuery fixes common typos against the site vocabulary', () => {
  const fixed = autoCorrectQuery(BASE_ENTRIES, 'donaton');
  assert.equal(fixed.wasCorrected, true);
  assert.equal(fixed.correctedQuery, 'donation');

  const multi = autoCorrectQuery(BASE_ENTRIES, 'anual reprt');
  assert.equal(multi.wasCorrected, true);
  assert.ok(multi.correctedQuery.includes('annual'));
});

test('searchEntriesSmart automatically recovers results for misspelled queries and records correctedFrom/correctedTo', () => {
  const res = searchEntriesSmart(BASE_ENTRIES, 'leadrship');
  assert.equal(res.correctedFrom, 'leadrship');
  assert.equal(res.correctedTo, 'leadership');
  assert.ok(res.total > 0);
  assert.ok(res.results.some((r) => r.href === '/about/leadership'));
});

test('searchEntriesSmart understands domain synonyms and natural phrases', () => {
  const res = searchEntriesSmart(BASE_ENTRIES, 'how to get 80g receipt');
  assert.ok(res.total > 0);
  assert.ok(res.results.some((r) => r.href === '/donate' || r.href === '/credibility/compliances-registrations'));
});

test('searchEntriesSmart provides helpful suggestions when no result matches', () => {
  const res = searchEntriesSmart(BASE_ENTRIES, 'zzzzqqqqx');
  assert.equal(res.total, 0);
  assert.ok(Array.isArray(res.suggestions) && res.suggestions.length > 0);
});

test('new site adapters safely extract active public items and drop FAQ internal notes', () => {
  const faqEntries = faqGroupsToSearchEntries([
    {
      group: 'Tax',
      active: true,
      items: [
        { q: 'Is my donation 80G exempt?', a: 'Yes.', note: 'INTERNAL NOTE', active: true },
        { q: 'Hidden question', a: 'Hidden', active: false },
      ],
    },
  ]);
  assert.equal(faqEntries.length, 1);
  assert.equal(faqEntries[0].href, '/faq');
  assert.ok(!JSON.stringify(faqEntries).includes('INTERNAL NOTE'));

  const ourWorkEntries = ourWorkContentToSearchEntries({
    SCHOOLS: [{ name: 'School of AI', tag: 'AI', body: 'Applied IKS', active: true }],
    CW_PLATFORMS: [{ t: 'Sanskrit From Home', d: 'Free courses', active: true }],
    CW_PROGRAMMES: [{ t: 'Bala Gurukulam', d: 'After school', active: true }],
  });
  assert.equal(ourWorkEntries.length, 3);

  const credEntries = credibilityContentToSearchEntries({
    ANNUAL_REPORTS_ITEMS: [{ title: 'Annual Report 2024-25', body: 'Financials', active: true }],
    COMPLIANCES_ITEMS: [{ title: 'IT 80G Renewal', body: 'Tax benefit', active: true }],
  });
  assert.equal(credEntries.length, 2);

  const mediaEntries = mediaContentToSearchEntries({
    PAST_EVENTS: [{ title: 'World Sanskrit Conference', type: 'Talk', date: '2025', active: true }],
    PRESS_RADIO: [{ title: 'Sanskrit Radio', active: true }],
  });
  assert.equal(mediaEntries.length, 2);
});
