// Department Blog Editor sessions must send a revision token on every editor
// write (draft save, slug change, publish, unpublish, restore): a missing
// token is refused with 428 PRECONDITION_REQUIRED and nothing is written (no
// post change, no revision, no audit entry); a stale token is still a 409
// CONTENT_CONFLICT; a fresh token succeeds. Core administrators keep the
// optional-token contract. The featured flag needs no token and never
// changes the token. The real blog admin router and controllers against a
// throwaway in-memory MongoDB, with the session injected directly (the same
// pattern as media.departmentAccess.test.js), so the department permission
// cap and environment verification are not involved. No network.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { blogAdminRouter } from './blog.admin.routes.js';
import { BlogPostModel } from './blogPost.model.js';
import { BlogPostRevisionModel } from './blogPostRevision.model.js';
import { postRevision } from './blogConcurrency.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  blogEditor: user('blog_editor', ['blog:dashboard', 'blog:read', 'blog:write']),
  admin: user('admin', ['blog:read', 'blog:write']),
  superAdmin: user('super_admin', ['*']),
};

let mem;
let server;
let baseUrl;
const savedSeoSync = process.env.SEO_SYNC_ENABLED;

before(async () => {
  // Publishing notifies search engines only when SEO sync is enabled; keep
  // it off so this test can never make a network call.
  process.env.SEO_SYNC_ENABLED = 'false';
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const key = req.get('x-test-user');
    if (key) req.user = USERS[key];
    next();
  });
  app.use('/api/v1/admin/blog', blogAdminRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/admin/blog`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
  if (savedSeoSync === undefined) delete process.env.SEO_SYNC_ENABLED;
  else process.env.SEO_SYNC_ENABLED = savedSeoSync;
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
});

async function call(who, method, path, payload) {
  const headers = { 'x-test-user': who };
  if (payload !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

let slugCounter = 0;
// A post with a draft ready to publish; `published` also publishes it once
// (as an administrator) so it has a revision to restore.
async function newPost({ published = false } = {}) {
  slugCounter += 1;
  const created = await call('admin', 'POST', '', { slug: `dept-rev-${slugCounter}`, title: `Post ${slugCounter}` });
  assert.equal(created.status, 201);
  const id = created.body.data._id;
  assert.equal((await call('admin', 'PUT', `/${id}`, { body: '<p>Original</p>' })).status, 200);
  if (published) assert.equal((await call('admin', 'POST', `/${id}/publish`, {})).status, 200);
  return id;
}

const stored = (id) => BlogPostModel.findById(id).lean();
const freshToken = async (id) => (await call('blogEditor', 'GET', `/${id}`)).body.data.revision;
const snapshot = async (id) => ({
  post: await stored(id),
  revisions: await BlogPostRevisionModel.countDocuments({ postId: id }),
  audits: await AuditLogModel.countDocuments({ targetId: String(id) }),
});

// Each editor write, with the extra body fields it needs and whether the
// post must already be published.
const OPERATIONS = [
  { name: 'save draft', method: 'PUT', path: (id) => `/${id}`, body: () => ({ body: '<p>Edited</p>' }) },
  { name: 'slug change', method: 'PATCH', path: (id) => `/${id}/slug`, body: () => ({ slug: `renamed-${slugCounter}` }) },
  { name: 'publish', method: 'POST', path: (id) => `/${id}/publish`, body: () => ({}) },
  { name: 'unpublish', method: 'POST', path: (id) => `/${id}/unpublish`, body: () => ({}), published: true },
  {
    name: 'restore',
    method: 'POST',
    path: (id) => `/${id}/revisions/restore`,
    body: async (id) => ({ revisionId: String((await BlogPostRevisionModel.findOne({ postId: id }).lean())._id) }),
    published: true,
  },
];

for (const op of OPERATIONS) {
  test(`Blog Editor ${op.name} without a token is refused with 428 and writes nothing`, async () => {
    const id = await newPost({ published: op.published });
    const before = await snapshot(id);
    const result = await call('blogEditor', op.method, op.path(id), await op.body(id));
    assert.equal(result.status, 428, JSON.stringify(result.body));
    assert.equal(result.body.code, 'PRECONDITION_REQUIRED');
    assert.equal(result.body.data, undefined, 'the refusal carries no post content');
    assert.deepEqual(await snapshot(id), before, 'no post change, no revision, no audit entry');
  });

  test(`Blog Editor ${op.name} with a stale token is refused with 409 and writes nothing`, async () => {
    const id = await newPost({ published: op.published });
    const stale = await freshToken(id);
    // Someone else changes the post after the editor loaded it.
    assert.equal((await call('admin', 'PUT', `/${id}`, { excerpt: 'Changed elsewhere' })).status, 200);
    const before = await snapshot(id);
    const result = await call('blogEditor', op.method, op.path(id), { ...(await op.body(id)), baseRevision: stale });
    assert.equal(result.status, 409);
    assert.equal(result.body.code, 'CONTENT_CONFLICT');
    assert.equal(result.body.fieldErrors.revision, postRevision(before.post), 'the 409 carries the current token');
    assert.deepEqual(await snapshot(id), before);
  });

  test(`Blog Editor ${op.name} with a fresh token succeeds and returns the new token`, async () => {
    const id = await newPost({ published: op.published });
    const token = await freshToken(id);
    const result = await call('blogEditor', op.method, op.path(id), { ...(await op.body(id)), baseRevision: token });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const current = await stored(id);
    assert.equal(result.body.data.revision, postRevision(current));
    assert.notEqual(result.body.data.revision, token);
  });

  for (const who of ['admin', 'superAdmin']) {
    test(`core administrator (${who}) ${op.name} without a token still succeeds`, async () => {
      const id = await newPost({ published: op.published });
      const result = await call(who, op.method, op.path(id), await op.body(id));
      assert.equal(result.status, 200, JSON.stringify(result.body));
      assert.equal(result.body.data.revision, postRevision(await stored(id)));
    });
  }
}

test('an invalid token is still a 422 for a Blog Editor, not a 428', async () => {
  const id = await newPost();
  const before = await snapshot(id);
  for (const baseRevision of ['', 42, null]) {
    const result = await call('blogEditor', 'PUT', `/${id}`, { body: '<p>x</p>', baseRevision });
    assert.equal(result.status, 422, JSON.stringify(baseRevision));
  }
  assert.deepEqual(await snapshot(id), before);
});

test('a created post returns a revision token that a Blog Editor can save against', async () => {
  const created = await call('blogEditor', 'POST', '', { slug: 'dept-rev-created', title: 'Created' });
  assert.equal(created.status, 201);
  const { _id: id, revision } = created.body.data;
  assert.equal(revision, postRevision(await stored(id)));
  const saved = await call('blogEditor', 'PUT', `/${id}`, { body: '<p>First save</p>', baseRevision: revision });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal((await stored(id)).draftData.body, '<p>First save</p>');
});

test('a Blog Editor can feature and un-feature without a token, and the editor token stays valid', async () => {
  const id = await newPost({ published: true });
  const token = await freshToken(id);
  const updatedAt = (await stored(id)).updatedAt;

  const featured = await call('blogEditor', 'PATCH', `/${id}/featured`, { featured: true });
  assert.equal(featured.status, 200, JSON.stringify(featured.body));
  assert.equal(featured.body.data.featured, true);
  assert.equal(await freshToken(id), token, 'featuring does not change the token');
  assert.deepEqual((await stored(id)).updatedAt, updatedAt, 'featuring does not change updatedAt');

  assert.equal((await call('blogEditor', 'PATCH', `/${id}/featured`, { featured: false })).status, 200);
  assert.equal(await freshToken(id), token, 'un-featuring does not change the token');

  const saved = await call('blogEditor', 'PUT', `/${id}`, { body: '<p>After featuring</p>', baseRevision: token });
  assert.equal(saved.status, 200, 'the token loaded before featuring still saves');
});
