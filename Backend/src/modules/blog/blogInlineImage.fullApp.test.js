// Media Migration Stage 7 Priority 2 — full-application wiring regression:
// confirms the new Blog inline image route is correctly mounted inside the
// REAL createApp() (not a minimal standalone app, unlike
// blogInlineImage.test.js's own faster unit-level tests), that the generic
// /api/v1/public/:type content wildcard does not intercept it, and that
// existing Blog public APIs remain unaffected by this feature's addition.
//
// Same established backend test convention as processedImage.test.js: a
// real Express app via createApp() + a disposable mongodb-memory-server.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { setupTestEnv, teardownTestEnv } from '../auth/authTestHelpers.js';
import { BlogInlineImageModel } from './blogInlineImage.model.js';
import { BlogPostModel } from './blogPost.model.js';
import { BlogCategoryModel } from './blogCategory.model.js';

let ctx;

before(async () => {
  ctx = await setupTestEnv();
});

after(async () => {
  await teardownTestEnv(ctx);
});

afterEach(async () => {
  await BlogInlineImageModel.deleteMany({});
  await BlogPostModel.deleteMany({});
  await BlogCategoryModel.deleteMany({});
});

const TINY_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03]);

test('the Blog inline image route is mounted on the real app and serves real bytes', async () => {
  const doc = await BlogInlineImageModel.create({
    data: TINY_PNG,
    mimeType: 'image/png',
    byteLength: TINY_PNG.length,
    sha256: 'a'.repeat(64),
    originalUrl: 'https://lh7-us.googleusercontent.com/full-app-test-1',
    postSlug: 'ramanavami',
  });
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog-inline-images/${doc._id}`);
  assert.equal(res.status, 200);
  assert.ok((res.headers.get('content-type') || '').startsWith('image/png'));
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.ok(Buffer.compare(bytes, TINY_PNG) === 0);
});

test('the generic /api/v1/public/:type content wildcard does NOT intercept the blog-inline-images path -- it returns raw image bytes, never the {success,data} JSON content envelope', async () => {
  const doc = await BlogInlineImageModel.create({
    data: TINY_PNG,
    mimeType: 'image/png',
    byteLength: TINY_PNG.length,
    sha256: 'b'.repeat(64),
    originalUrl: 'https://lh7-us.googleusercontent.com/full-app-test-2',
    postSlug: 'guru-purnima',
  });
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog-inline-images/${doc._id}`);
  assert.equal(res.status, 200);
  assert.ok(!(res.headers.get('content-type') || '').includes('application/json'), 'must never be routed to the generic JSON content wildcard');
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.ok(Buffer.compare(bytes, TINY_PNG) === 0, 'must be the exact raw PNG bytes, not a JSON envelope');
});

test('a missing blog-inline-image id still returns a plain 404, never falling through to the generic content wildcard\'s own 404 shape', async () => {
  const missingId = new mongoose.Types.ObjectId().toString();
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog-inline-images/${missingId}`);
  assert.equal(res.status, 404);
  const contentType = res.headers.get('content-type') || '';
  assert.ok(!contentType.includes('application/json'), 'the dedicated route\'s own plain 404 must be used, not the generic content route\'s JSON 404 body');
});

test('existing Blog public APIs are unaffected -- GET /api/v1/public/blog still works normally alongside the new route', async () => {
  await BlogCategoryModel.create({ name: 'Stories' });
  await BlogPostModel.create({
    slug: 'full-app-smoke-test-post',
    status: 'published',
    publishedAt: new Date(),
    data: { title: 'Smoke Test Post', excerpt: 'x', body: '<p>x</p>', author: 'Tester', categories: ['Stories'], tags: [], seo: {} },
  });
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.ok(Array.isArray(body.data));
  assert.ok(body.data.some((p) => p.slug === 'full-app-smoke-test-post'));
});

test('existing GET /api/v1/public/blog/:slug still works normally alongside the new route', async () => {
  await BlogCategoryModel.create({ name: 'Stories' });
  await BlogPostModel.create({
    slug: 'full-app-smoke-test-post-2',
    status: 'published',
    publishedAt: new Date(),
    data: { title: 'Smoke Test Post 2', excerpt: 'x', body: '<p>x</p>', author: 'Tester', categories: ['Stories'], tags: [], seo: {} },
  });
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog/full-app-smoke-test-post-2`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.title, 'Smoke Test Post 2');
});
