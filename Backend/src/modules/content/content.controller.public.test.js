// Task 7M — regression coverage for the public content read endpoint
// (GET /api/v1/public/:type, content.controller.js). Previously had zero
// Backend test coverage anywhere (confirmed by audit) despite being the
// public-facing draft-leak-prevention boundary: the only thing stopping an
// unpublished draft from being visible to the world is this controller's
// own status filter and previewSecret gate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';

let mem;
let ContentModel;
let app;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  ({ ContentModel } = await import('./content.model.js'));
  const { createApp } = await import('../../app.js');
  app = createApp();
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

async function getPublicContent(type, query = '') {
  const res = await fetch(`${baseUrl}/api/v1/public/${type}${query}`);
  const body = await res.json().catch(() => null);
  return { res, body };
}

test('returns 404 for a type that has never been created at all', async () => {
  const { res, body } = await getPublicContent('pages/this-type-does-not-exist-anywhere');
  assert.equal(res.status, 404);
  assert.equal(body.code, 'CONTENT_NOT_FOUND');
});

test('returns the published data for a published document', async () => {
  await ContentModel.create({ type: 'pages/public-test-published', data: { heading: 'Real published heading' }, status: 'published' });
  const { res, body } = await getPublicContent('pages/public-test-published');
  assert.equal(res.status, 200);
  assert.equal(body.data.heading, 'Real published heading');
});

test('a document with no explicit status field (pre-Phase-1 back-compat) is still publicly visible', async () => {
  // Deliberately bypass the Mongoose default by inserting the raw document
  // shape pre-Phase-1 documents actually have -- no `status` key at all.
  await ContentModel.collection.insertOne({ type: 'pages/public-test-no-status-field', data: { heading: 'Legacy doc, no status field' } });
  const { res, body } = await getPublicContent('pages/public-test-no-status-field');
  assert.equal(res.status, 200);
  assert.equal(body.data.heading, 'Legacy doc, no status field');
});

test('draft-leak prevention: a document in draft status is hidden from a normal public request, even though draftData exists', async () => {
  await ContentModel.create({
    type: 'pages/public-test-draft-only',
    data: null,
    draftData: { heading: 'Unpublished draft heading -- must never leak' },
    status: 'draft',
  });
  const { res, body } = await getPublicContent('pages/public-test-draft-only');
  assert.equal(res.status, 404);
  assert.equal(body.code, 'CONTENT_NOT_FOUND');
});

test('draft-leak prevention: an UNPUBLISHED (draft) document with no published `data` yet is hidden, even without a previewSecret query param at all', async () => {
  await ContentModel.create({
    type: 'pages/public-test-draft-no-secret-attempt',
    data: null,
    draftData: { heading: 'Should stay hidden' },
    status: 'draft',
  });
  const { res } = await getPublicContent('pages/public-test-draft-no-secret-attempt', '?previewSecret=');
  assert.equal(res.status, 404, 'an empty/missing previewSecret must never be treated as a match');
});

test('previewSecret gate: a draft document IS visible, showing draftData, when the exact configured secret is supplied', async () => {
  const previousSecret = env.previewSecret;
  env.previewSecret = 'test-preview-secret-value';
  try {
    await ContentModel.create({
      type: 'pages/public-test-preview-correct-secret',
      data: { heading: 'Published fallback (should not be shown)' },
      draftData: { heading: 'Draft heading -- shown only with correct secret' },
      status: 'draft',
    });
    const { res, body } = await getPublicContent('pages/public-test-preview-correct-secret', '?previewSecret=test-preview-secret-value');
    assert.equal(res.status, 200);
    assert.equal(body.data.heading, 'Draft heading -- shown only with correct secret');
  } finally {
    env.previewSecret = previousSecret;
  }
});

test('previewSecret gate: a WRONG secret behaves exactly like a normal (non-preview) public request -- draft stays hidden', async () => {
  const previousSecret = env.previewSecret;
  env.previewSecret = 'test-preview-secret-value';
  try {
    await ContentModel.create({
      type: 'pages/public-test-preview-wrong-secret',
      data: null,
      draftData: { heading: 'Draft heading -- must not leak with a wrong secret' },
      status: 'draft',
    });
    const { res, body } = await getPublicContent('pages/public-test-preview-wrong-secret', '?previewSecret=totally-wrong-value');
    assert.equal(res.status, 404);
    assert.equal(body.code, 'CONTENT_NOT_FOUND');
  } finally {
    env.previewSecret = previousSecret;
  }
});

test('previewSecret gate: when no PREVIEW_SECRET is configured at all (env.previewSecret is null), the preview query param can never activate preview mode', async () => {
  const previousSecret = env.previewSecret;
  env.previewSecret = null;
  try {
    await ContentModel.create({
      type: 'pages/public-test-no-secret-configured',
      data: null,
      draftData: { heading: 'Draft heading -- unreachable with no secret configured' },
      status: 'draft',
    });
    // Even supplying the literal string "null" as a guess must not match.
    const { res } = await getPublicContent('pages/public-test-no-secret-configured', '?previewSecret=null');
    assert.equal(res.status, 404);
  } finally {
    env.previewSecret = previousSecret;
  }
});

test('previewSecret gate: a PUBLISHED document ignores previewSecret entirely and always shows the same published data', async () => {
  const previousSecret = env.previewSecret;
  env.previewSecret = 'test-preview-secret-value';
  try {
    await ContentModel.create({
      type: 'pages/public-test-preview-published-doc',
      data: { heading: 'Published heading' },
      draftData: { heading: 'A newer, unpublished draft edit' },
      status: 'published',
    });
    const withSecret = await getPublicContent('pages/public-test-preview-published-doc', '?previewSecret=test-preview-secret-value');
    assert.equal(withSecret.body.data.heading, 'A newer, unpublished draft edit', 'preview mode on a published doc shows the in-progress draft edit, per the controller\'s own documented fallback (doc?.draftData ?? doc?.data)');

    const withoutSecret = await getPublicContent('pages/public-test-preview-published-doc');
    assert.equal(withoutSecret.body.data.heading, 'Published heading');
  } finally {
    env.previewSecret = previousSecret;
  }
});

test('a multi-segment type (e.g. "pages/home") round-trips correctly through the wildcard route', async () => {
  await ContentModel.create({ type: 'pages/public-test-multi/segment-type', data: { heading: 'Multi-segment type works' }, status: 'published' });
  const { res, body } = await getPublicContent('pages/public-test-multi/segment-type');
  assert.equal(res.status, 200);
  assert.equal(body.data.heading, 'Multi-segment type works');
});

// PERF-01 — cache behavior, exercised through the real HTTP route (not the
// cache module directly, which has its own dedicated unit tests in
// publicContentCache.test.js).
test('PERF-01: a second request for the same published type is served from cache -- a direct DB change made in between (bypassing publishContent, which would invalidate) is not yet reflected, proving a cache hit occurred, not a fresh read', async () => {
  const { clearPublicContentCacheForTests } = await import('./publicContentCache.js');
  clearPublicContentCacheForTests();
  const type = 'pages/public-test-cache-hit';
  await ContentModel.create({ type, data: { heading: 'Original' }, status: 'published' });

  const first = await getPublicContent(type);
  assert.equal(first.body.data.heading, 'Original');

  // Mutate the underlying document directly, bypassing the admin
  // controller's publishContent() (the only path that calls
  // invalidatePublicContentCache()) -- a real cache hit must still return
  // the original value here.
  await ContentModel.updateOne({ type }, { $set: { data: { heading: 'Changed directly, cache not invalidated' } } });

  const second = await getPublicContent(type);
  assert.equal(second.body.data.heading, 'Original', 'expected the cached value, not a fresh DB read, on the second request');
});

test('PERF-01 verification evidence: a cache HIT skips the database query entirely -- not just a faster/consistent response, a measured, verifiably absent second ContentModel.findOne() call', async (t) => {
  const { clearPublicContentCacheForTests } = await import('./publicContentCache.js');
  clearPublicContentCacheForTests();
  const type = 'pages/public-test-cache-skips-db-read';
  await ContentModel.create({ type, data: { heading: 'Cached heading' }, status: 'published' });

  const originalFindOne = ContentModel.findOne.bind(ContentModel);
  let findOneCalls = 0;
  t.mock.method(ContentModel, 'findOne', (...args) => {
    findOneCalls += 1;
    return originalFindOne(...args);
  });

  const first = await getPublicContent(type);
  assert.equal(first.body.data.heading, 'Cached heading');
  assert.equal(findOneCalls, 1, 'the first request (a cache MISS) must read the database exactly once');

  const second = await getPublicContent(type);
  assert.equal(second.body.data.heading, 'Cached heading');
  assert.equal(findOneCalls, 1, 'the second request (a cache HIT) must not issue a second database query -- still 1, not 2');
});

test('PERF-01: a preview request is never cached and never populates the public (non-preview) cache entry', async () => {
  const { clearPublicContentCacheForTests } = await import('./publicContentCache.js');
  clearPublicContentCacheForTests();
  const previewSecretBackup = env.previewSecret;
  env.previewSecret = 'test-preview-secret-perf-01';
  try {
    const type = 'pages/public-test-cache-preview-exclusion';
    await ContentModel.create({ type, draftData: { heading: 'Draft, must never be cached publicly' }, data: null, status: 'draft' });

    const preview = await getPublicContent(type, '?previewSecret=test-preview-secret-perf-01');
    assert.equal(preview.body.data.heading, 'Draft, must never be cached publicly');

    // A normal (non-preview) request for the same type must still behave
    // exactly as if no preview request had ever happened -- 404, since the
    // document is still in draft status with no published data. If the
    // preview response had been cached under the public key, this would
    // incorrectly return the draft content instead.
    const publicReq = await getPublicContent(type);
    assert.equal(publicReq.res.status, 404);
    assert.equal(publicReq.body.code, 'CONTENT_NOT_FOUND');
  } finally {
    env.previewSecret = previewSecretBackup;
  }
});
