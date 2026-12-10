import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  searchPublicContent,
  SEARCH_INDEX_TTL_MS,
  __resetSearchIndexCacheForTests,
} from './searchAggregate.js';

const here = dirname(fileURLToPath(import.meta.url));

function countingServices() {
  const calls = { blog: 0 };
  return {
    calls,
    services: {
      fetchBlogPosts: async () => {
        calls.blog += 1;
        return { items: [], meta: { total: 0 } };
      },
      fetchSchemes: async () => [],
      fetchJoinUsContent: async () => ({}),
      fetchAboutContent: async () => ({}),
    },
  };
}

test('custom services (tests/callers) always rebuild the index -- never served from the shared cache', async () => {
  __resetSearchIndexCacheForTests();
  const { calls, services } = countingServices();
  await searchPublicContent('donate', { services });
  await searchPublicContent('donate', { services });
  assert.ok(calls.blog >= 2, `expected a fresh build per call, got ${calls.blog} blog fetch rounds`);
});

test('default services: repeated searches reuse one cached index and return identical results', async () => {
  __resetSearchIndexCacheForTests();
  const a = await searchPublicContent('donate');
  const b = await searchPublicContent('donat');
  const c = await searchPublicContent('donate');
  assert.deepEqual(c.results, a.results);
  assert.equal(typeof b.total, 'number');
});

test('the cache is bounded in time and never pins a partial (failed-source) index', () => {
  assert.ok(SEARCH_INDEX_TTL_MS > 0 && SEARCH_INDEX_TTL_MS <= 5 * 60_000);
  const src = readFileSync(join(here, 'searchAggregate.js'), 'utf8');
  assert.match(src, /if \(value\.sourceErrors\.length === 0\) \{\s*cachedIndex = /);
});
