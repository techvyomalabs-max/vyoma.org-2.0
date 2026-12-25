import { publicTypesDependingOn } from './publicContentTwins.js';
// PERF-01 — a small, bounded, in-process cache for the generic public
// content read path (GET /api/v1/public/:type). No external dependency:
// this is a plain Map used as an LRU (insertion order + delete-then-reset
// on hit) with a hard entry-count cap and a per-entry TTL, so memory use
// is always bounded regardless of how many distinct content types are
// requested. This is NOT a general-purpose cache -- only
// getPublicContentByType() may read/write it, and only for a genuinely
// published, non-preview request (never draft/preview/admin/auth/payment
// content, which never call into this module at all).
//
// Bound: at most MAX_ENTRIES (50) cached responses at once, each holding
// one content type's already-sanitized public payload (typically a few KB
// to a few hundred KB of plain JSON) -- a worst case of roughly a few MB
// total, nowhere near the memory pressure that caused the TEST backend's
// earlier out-of-memory restart (that restart is not assumed to have been
// caused by this, or by background removal -- see env.js's own
// BACKGROUND_REMOVAL_ENABLED comment; this cache is independent of that
// incident and is deliberately conservative regardless). TTL: 60 seconds,
// so even an invalidation miss (a bug elsewhere) self-heals within a
// minute rather than serving stale content indefinitely.
const MAX_ENTRIES = 50;
const TTL_MS = 60_000;

const store = new Map(); // key -> { value, expiresAt }
let contentCacheEnabled = true;

export function isContentCacheEnabled() {
  return contentCacheEnabled;
}

export function setContentCacheEnabled(enabled) {
  contentCacheEnabled = Boolean(enabled);
  if (!contentCacheEnabled) {
    clearAllPublicContentCache();
  }
}

export function clearAllPublicContentCache() {
  store.clear();
  for (const type of generations.keys()) {
    generations.set(type, currentCacheGeneration(type) + 1);
  }
}

// Review follow-up — a confirmed cache-aside race: a cache-miss request
// reads the DB, and *separately* an admin publish/unpublish/restore runs
// and invalidates the (already-empty) cache in between that read and the
// in-flight request's own setCachedPublicContent call. Without this guard,
// the in-flight request would then write its now-stale (pre-publish) data
// back into the cache, where it would be served for up to TTL_MS even
// though the invalidation already ran correctly. One generation counter
// per content `type` closes this: the caller captures the generation
// BEFORE its DB read, and the write is silently dropped if that generation
// has since advanced -- the response the caller already sent is still
// correct, only the (now known to be stale) cache write is skipped, and
// the next request simply reads fresh data and caches it normally. Content
// `type` is a small, fixed, schema-defined set (the same bound this
// module's own MAX_ENTRIES assumes), so this Map can never grow
// unboundedly.
const generations = new Map(); // type -> generation number

function now() {
  return Date.now();
}

export function currentCacheGeneration(type) {
  return generations.get(type) || 0;
}

function evictExpired(key) {
  const entry = store.get(key);
  if (entry && entry.expiresAt <= now()) {
    store.delete(key);
    return true;
  }
  return false;
}

// `type` + every relevant query parameter the response actually varies by.
// getPublicContentByType's only variable input today is previewSecret
// (handled by the caller never calling get()/set() for a preview request
// at all -- see content.controller.js), so the key is just the type
// itself; this function exists so a future caller with more parameters
// has one obvious place to extend the key, rather than inventing its own
// scheme.
export function publicContentCacheKey(type) {
  return `type:${type}`;
}

export function getCachedPublicContent(key) {
  if (!contentCacheEnabled) return undefined;
  evictExpired(key);
  const entry = store.get(key);
  if (!entry) return undefined;
  // Re-insert to mark as most-recently-used (Map preserves insertion
  // order, and insertion order is what the LRU eviction below relies on).
  store.delete(key);
  store.set(key, entry);
  return entry.value;
}

// `expectedGeneration`/`type` are optional so existing direct callers (and
// the test file) keep working; omitting them just forgoes the stale-write
// guard for that call. content.controller.js's real call site always
// passes both.
export function setCachedPublicContent(key, value, expectedGeneration, type) {
  if (!contentCacheEnabled) return;
  if (type !== undefined && expectedGeneration !== currentCacheGeneration(type)) {
    return;
  }
  store.delete(key);
  store.set(key, { value, expiresAt: now() + TTL_MS });
  while (store.size > MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    store.delete(oldestKey);
  }
}

// Called after publishContent/unpublishContent/restoreRevision for the
// affected type -- so a CMS change is visible on the public site
// immediately, never waiting out the TTL. Also advances that type's
// generation counter, so any read already in flight when this runs can
// never repopulate the cache with the data it read before this change.
// CMS-006: invalidating an authoritative record also invalidates the
// public twin served from it ('pages/media' -> 'media').
export function invalidatePublicContentCache(type) {
  for (const t of publicTypesDependingOn(type)) {
    store.delete(publicContentCacheKey(t));
    generations.set(t, currentCacheGeneration(t) + 1);
  }
}

// Test-only: full reset between test cases, and a way to inspect current
// size without exposing the Map itself.
export function clearPublicContentCacheForTests() {
  store.clear();
}

// Test-only: forces an already-cached entry into an expired state, so real
// TTL-expiry behavior (a miss, eviction from the store) can be proven
// deterministically through the real getCachedPublicContent() path, instead
// of either faking size accounting or a test that sleeps out the real 60s.
export function forceExpireForTests(key) {
  const entry = store.get(key);
  if (entry) entry.expiresAt = now() - 1;
}

export function publicContentCacheSizeForTests() {
  return store.size;
}
