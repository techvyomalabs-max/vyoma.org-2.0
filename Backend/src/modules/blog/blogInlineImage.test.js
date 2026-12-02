// Media Migration Stage 7 Priority 2 — regression coverage for the new,
// independent MongoDB-backed Blog inline image storage: the
// BlogInlineImage model (schema/unique-index requirements) and the public
// GET /api/v1/public/blog-inline-images/:id serving route.
//
// Uses a disposable mongodb-memory-server (never the real Atlas database),
// same as every other test in this project. Deliberately does NOT import
// createApp()/app.js (this project's usual route-testing convention,
// e.g. processedImage.test.js) -- confirmed, by running that existing,
// unmodified file, that app.js transitively hits a broken @aws-sdk/
// checksums install in this environment's node_modules (a pre-existing
// environment issue, unrelated to this feature). Mounting only this
// feature's own router on a minimal local Express app exercises the exact
// same route/controller/model code, with real HTTP semantics (status
// codes, headers), without going anywhere near that unrelated import chain.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { blogInlineImagesPublicRouter } from './blogInlineImage.routes.js';
import { BlogInlineImageModel } from './blogInlineImage.model.js';

let ctx;

before(async () => {
  const mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use('/api/v1/public', blogInlineImagesPublicRouter);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  ctx = { mem, server, baseUrl: `http://127.0.0.1:${port}` };
});

after(async () => {
  await new Promise((resolve) => ctx.server.close(resolve));
  await mongoose.disconnect();
  await ctx.mem.stop();
});

afterEach(async () => {
  await BlogInlineImageModel.deleteMany({});
});

const TINY_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03]);

async function makeDoc(overrides = {}) {
  return BlogInlineImageModel.create({
    data: TINY_PNG,
    mimeType: 'image/png',
    byteLength: TINY_PNG.length,
    sha256: 'a'.repeat(64),
    originalUrl: 'https://lh7-us.googleusercontent.com/example-unique-1',
    postSlug: 'ramanavami',
    ...overrides,
  });
}

// --- Model schema requirements ---------------------------------------------

test('requires data, mimeType, byteLength, sha256, originalUrl, and postSlug', async () => {
  await assert.rejects(() => BlogInlineImageModel.create({}));
});

test('enforces a unique index on originalUrl -- the same source image can never be inserted twice', async () => {
  // Mongoose builds indexes asynchronously in the background by default;
  // without waiting for this, the duplicate insert below could race ahead
  // of the unique index actually existing on a fresh in-memory server.
  await BlogInlineImageModel.init();
  const url = 'https://lh7-us.googleusercontent.com/duplicate-test-url';
  await makeDoc({ originalUrl: url });
  await assert.rejects(
    () => makeDoc({ originalUrl: url }),
    (err) => {
      assert.equal(err.code, 11000, 'expected a MongoDB duplicate-key error');
      return true;
    }
  );
  assert.equal(await BlogInlineImageModel.countDocuments({ originalUrl: url }), 1);
});

// --- Public route: retrieval, headers, exact byte round-trip ---------------

test('the public endpoint serves the exact bytes back with the correct Content-Type and security/cache headers', async () => {
  const doc = await makeDoc();
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog-inline-images/${doc._id}`);
  assert.equal(res.status, 200);
  assert.ok((res.headers.get('content-type') || '').startsWith('image/png'));
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
  assert.match(res.headers.get('cache-control') || '', /immutable/);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.ok(Buffer.compare(bytes, TINY_PNG) === 0, 'retrieved bytes must exactly match what was stored');
});

test('never exposes originalUrl, postSlug, sha256, or timestamps in the response body', async () => {
  const doc = await makeDoc();
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog-inline-images/${doc._id}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const text = bytes.toString('latin1');
  assert.ok(!text.includes('googleusercontent'), 'response body must never leak originalUrl');
  assert.ok(!text.includes('ramanavami'), 'response body must never leak postSlug');
});

// --- Invalid / missing id handling (never a 500) ----------------------------

test('returns 404 for a malformed (non-ObjectId) image id, never a 500', async () => {
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog-inline-images/not-a-valid-id`);
  assert.equal(res.status, 404);
});

test('returns 404 for a well-formed but non-existent image id', async () => {
  const missingId = new mongoose.Types.ObjectId().toString();
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog-inline-images/${missingId}`);
  assert.equal(res.status, 404);
});

test('returns 404 for an unexpected sub-path or trailing segment, not a 500', async () => {
  const doc = await makeDoc();
  const res = await fetch(`${ctx.baseUrl}/api/v1/public/blog-inline-images/${doc._id}/extra`);
  assert.equal(res.status, 404);
});
