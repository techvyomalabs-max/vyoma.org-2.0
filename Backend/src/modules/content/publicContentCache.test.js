// PERF-01 — unit coverage for the bounded public-content cache itself:
// hit/miss, TTL expiry, invalidation, and the hard entry-count bound (no
// unbounded memory growth).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  publicContentCacheKey,
  getCachedPublicContent,
  setCachedPublicContent,
  invalidatePublicContentCache,
  clearPublicContentCacheForTests,
  publicContentCacheSizeForTests,
  currentCacheGeneration,
  forceExpireForTests,
} from './publicContentCache.js';

beforeEach(() => {
  clearPublicContentCacheForTests();
});

test('a miss returns undefined', () => {
  assert.equal(getCachedPublicContent(publicContentCacheKey('pages/home')), undefined);
});

test('set then get returns the exact same value (a hit)', () => {
  const key = publicContentCacheKey('pages/about');
  const value = { heading: 'About us' };
  setCachedPublicContent(key, value);
  assert.deepEqual(getCachedPublicContent(key), value);
});

test('invalidating a type removes only that type\'s entry, leaving others cached', () => {
  setCachedPublicContent(publicContentCacheKey('pages/about'), { a: 1 });
  setCachedPublicContent(publicContentCacheKey('pages/impact'), { b: 2 });
  invalidatePublicContentCache('pages/about');
  assert.equal(getCachedPublicContent(publicContentCacheKey('pages/about')), undefined);
  assert.deepEqual(getCachedPublicContent(publicContentCacheKey('pages/impact')), { b: 2 });
});

test('an unexpired entry is a real, served hit (sanity check before the expiry test below)', () => {
  const key = publicContentCacheKey('pages/faq');
  setCachedPublicContent(key, { q: 'fresh' });
  assert.deepEqual(getCachedPublicContent(key), { q: 'fresh' });
  assert.equal(publicContentCacheSizeForTests(), 1);
});

test('PERF-01 verification evidence: once TTL has genuinely elapsed, getCachedPublicContent() returns a real miss (undefined) and the entry is evicted from the store -- proven through the real read path (forceExpireForTests only back-dates the stored expiry; it does not special-case the read), not by waiting out the real 60s TTL or by asserting size alone', () => {
  const key = publicContentCacheKey('pages/faq-expiring');
  setCachedPublicContent(key, { q: 'stale' });
  assert.deepEqual(getCachedPublicContent(key), { q: 'stale' }, 'sanity check: cached and servable before expiry');

  forceExpireForTests(key);

  assert.equal(getCachedPublicContent(key), undefined, 'expired entry must be treated as a miss, never served stale');
  assert.equal(publicContentCacheSizeForTests(), 0, 'expired entry must be evicted from the store on access, not merely ignored');
});

test('the cache is hard-bounded: adding more than the max entry count evicts the oldest (least-recently-set) entries first', () => {
  for (let i = 0; i < 60; i += 1) {
    setCachedPublicContent(publicContentCacheKey(`pages/synthetic-${i}`), { i });
  }
  assert.ok(publicContentCacheSizeForTests() <= 50, `cache size must never exceed its bound, got ${publicContentCacheSizeForTests()}`);
  // The earliest-inserted keys must be the ones evicted.
  assert.equal(getCachedPublicContent(publicContentCacheKey('pages/synthetic-0')), undefined);
  assert.deepEqual(getCachedPublicContent(publicContentCacheKey('pages/synthetic-59')), { i: 59 });
});

test('review follow-up: a write started before an invalidation (a stale DB read racing a publish) is dropped, not cached, once the generation it captured no longer matches', () => {
  const type = 'pages/race';
  const key = publicContentCacheKey(type);
  // Simulates the request capturing the generation BEFORE its DB read.
  const generationAtStart = currentCacheGeneration(type);
  // The publish happens while that read is still "in flight".
  invalidatePublicContentCache(type);
  // The in-flight request's own DB read now finishes and tries to cache
  // the (now known to be stale) value it read before the publish.
  setCachedPublicContent(key, { stale: true }, generationAtStart, type);
  assert.equal(getCachedPublicContent(key), undefined, 'a stale write must never populate the cache');
});

test('review follow-up: a write with no concurrent invalidation (the common case) is cached normally', () => {
  const type = 'pages/no-race';
  const key = publicContentCacheKey(type);
  const generationAtStart = currentCacheGeneration(type);
  setCachedPublicContent(key, { fresh: true }, generationAtStart, type);
  assert.deepEqual(getCachedPublicContent(key), { fresh: true });
});

test('re-setting an existing key refreshes its recency (does not get evicted ahead of older, untouched keys)', () => {
  setCachedPublicContent(publicContentCacheKey('pages/kept'), { v: 1 });
  for (let i = 0; i < 49; i += 1) {
    setCachedPublicContent(publicContentCacheKey(`pages/filler-${i}`), { i });
  }
  // Touch 'kept' again so it becomes the most-recently-used entry.
  setCachedPublicContent(publicContentCacheKey('pages/kept'), { v: 2 });
  // Push past the bound -- the oldest untouched filler entries should go
  // first, not 'kept'.
  for (let i = 49; i < 60; i += 1) {
    setCachedPublicContent(publicContentCacheKey(`pages/filler-${i}`), { i });
  }
  assert.deepEqual(getCachedPublicContent(publicContentCacheKey('pages/kept')), { v: 2 });
});
