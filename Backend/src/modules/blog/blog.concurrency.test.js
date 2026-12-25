// Concurrent-editing protection for the blog admin endpoints
// (blogConcurrency.js + blog.admin.controller.js): revision tokens, 409
// conflicts that never overwrite, atomic conditional writes, and the
// featured flag staying outside the token. Runs against a throwaway
// in-memory MongoDB through the real app (setupTestEnv), never a real
// database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';
import { signAccessToken } from '../auth/auth.service.js';
import { RoleModel } from '../auth/role.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { BlogPostModel } from './blogPost.model.js';
import { BlogPostRevisionModel } from './blogPostRevision.model.js';
import { postRevision } from './blogConcurrency.js';

let env;
let adminRole;
let readOnlyRole;
let userCounter = 0;

before(async () => {
  env = await setupTestEnv();
  adminRole = await RoleModel.findOne({ key: 'admin' });
  readOnlyRole = await RoleModel.create({ key: 'blog_conc_read_only', name: 'Blog Read Only', permissions: ['blog:read'], mfaRequired: false });
});

after(async () => {
  await teardownTestEnv(env);
});

async function adminToken() {
  userCounter += 1;
  const user = await createTestUser({ email: `blog-conc-${userCounter}@example.test`, roleKey: 'admin' });
  return signAccessToken(user, adminRole);
}

async function call(token, method, path, payload) {
  const headers = { authorization: `Bearer ${token}` };
  if (payload !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${env.baseUrl}/api/v1/admin/blog${path}`, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

const getPost = (token, id) => call(token, 'GET', `/${id}`);
const saveDraft = (token, id, payload) => call(token, 'PUT', `/${id}`, payload);
const publish = (token, id, payload = {}) => call(token, 'POST', `/${id}/publish`, payload);
const unpublish = (token, id, payload = {}) => call(token, 'POST', `/${id}/unpublish`, payload);
const restore = (token, id, payload) => call(token, 'POST', `/${id}/revisions/restore`, payload);
const changeSlug = (token, id, payload) => call(token, 'PATCH', `/${id}/slug`, payload);
const setFeatured = (token, id, featured) => call(token, 'PATCH', `/${id}/featured`, { featured });

let slugCounter = 0;
async function newPost(token, { body = '<p>Original body</p>', published = false } = {}) {
  slugCounter += 1;
  const created = await call(token, 'POST', '', { slug: `conc-post-${slugCounter}`, title: `Post ${slugCounter}` });
  assert.equal(created.status, 201);
  const id = created.body.data._id;
  assert.equal((await saveDraft(token, id, { body })).status, 200);
  if (published) assert.equal((await publish(token, id)).status, 200);
  return id;
}

const stored = (id) => BlogPostModel.findById(id).lean();
const revisionCount = (id) => BlogPostRevisionModel.countDocuments({ postId: id });

function assertConflict(result, currentDoc) {
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'CONTENT_CONFLICT');
  assert.equal(result.body.fieldErrors.revision, postRevision(currentDoc), 'the 409 carries the current token');
  assert.equal(result.body.data, undefined, 'a conflict response carries no post content');
}

test('GET, create and every write return a revision token matching the stored state', async () => {
  const token = await adminToken();
  const created = await call(token, 'POST', '', { slug: 'conc-token-shape', title: 'Token shape' });
  assert.equal(typeof created.body.data.revision, 'string');
  const id = created.body.data._id;
  const read = await getPost(token, id);
  assert.equal(read.body.data.revision, postRevision(await stored(id)));
  assert.equal(read.body.data.revision, created.body.data.revision);
  const saved = await saveDraft(token, id, { body: '<p>b</p>', baseRevision: read.body.data.revision });
  assert.equal(saved.status, 200);
  assert.notEqual(saved.body.data.revision, read.body.data.revision, 'a content change produces a new token');
  assert.equal(saved.body.data.revision, postRevision(await stored(id)));
});

test('two editors read the same version: the first save wins, the second gets 409 and overwrites nothing', async () => {
  const token = await adminToken();
  const editorB = await adminToken();
  const id = await newPost(token);
  const a = (await getPost(token, id)).body.data.revision;
  const b = (await getPost(editorB, id)).body.data.revision;
  assert.equal(a, b);
  const revisionsBefore = await revisionCount(id);

  const first = await saveDraft(token, id, { title: 'Editor A title', body: '<p>Editor A body</p>', baseRevision: a });
  assert.equal(first.status, 200);
  const auditsBefore = await AuditLogModel.countDocuments({ action: 'blogPost.draft_saved', targetId: id });

  const second = await saveDraft(editorB, id, { title: 'Editor B title', body: '<p>Editor B body</p>', baseRevision: b });
  const current = await stored(id);
  assertConflict(second, current);
  assert.equal(current.draftData.title, 'Editor A title', 'title unchanged by the refused save');
  assert.equal(current.draftData.body, '<p>Editor A body</p>', 'body unchanged by the refused save');
  assert.equal(await revisionCount(id), revisionsBefore, 'no revision written for the refused save');
  assert.equal(await AuditLogModel.countDocuments({ action: 'blogPost.draft_saved', targetId: id }), auditsBefore, 'a refused save is not audited as saved');

  // The second editor deliberately saves against the latest token.
  const retried = await saveDraft(editorB, id, { title: 'Editor B title', body: '<p>Editor B body</p>', baseRevision: second.body.fieldErrors.revision });
  assert.equal(retried.status, 200);
  assert.equal((await stored(id)).draftData.body, '<p>Editor B body</p>');
});

test('publish, unpublish, restore and slug change with a stale token are refused without any write', async () => {
  const token = await adminToken();
  const id = await newPost(token, { published: true });
  const revisions = (await call(token, 'GET', `/${id}/revisions`)).body.data;
  const stale = (await getPost(token, id)).body.data.revision;
  assert.equal((await saveDraft(token, id, { body: '<p>Someone else</p>' })).status, 200);
  const before = await stored(id);
  const count = await revisionCount(id);

  assertConflict(await publish(token, id, { baseRevision: stale }), before);
  assertConflict(await unpublish(token, id, { baseRevision: stale }), before);
  assertConflict(await restore(token, id, { revisionId: revisions[0]._id, baseRevision: stale }), before);
  const after = await stored(id);
  assert.deepEqual(after, before, 'the post is byte-for-byte unchanged');
  assert.equal(await revisionCount(id), count, 'no revision written by any refused write');

  const draftId = await newPost(token);
  const staleDraft = (await getPost(token, draftId)).body.data.revision;
  assert.equal((await saveDraft(token, draftId, { excerpt: 'changed' })).status, 200);
  const slugResult = await changeSlug(token, draftId, { slug: 'conc-renamed-stale', baseRevision: staleDraft });
  assertConflict(slugResult, await stored(draftId));
  assert.notEqual((await stored(draftId)).slug, 'conc-renamed-stale');
});

test('publish, unpublish, restore and slug change with a fresh token succeed and return the next token', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  let rev = (await getPost(token, id)).body.data.revision;
  const slugged = await changeSlug(token, id, { slug: `conc-fresh-slug-${id}`, baseRevision: rev });
  assert.equal(slugged.status, 200);
  rev = slugged.body.data.revision;
  const published = await publish(token, id, { baseRevision: rev });
  assert.equal(published.status, 200);
  assert.equal(published.body.data.status, 'published');
  const firstRevision = (await call(token, 'GET', `/${id}/revisions`)).body.data[0];
  assert.equal(firstRevision.version, 1);
  const unpublished = await unpublish(token, id, { baseRevision: published.body.data.revision });
  assert.equal(unpublished.status, 200);
  assert.equal(unpublished.body.data.status, 'draft');
  const restored = await restore(token, id, { revisionId: firstRevision._id, baseRevision: unpublished.body.data.revision });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.data.status, 'published');
  assert.equal(restored.body.data.revision, postRevision(await stored(id)));
  const versions = (await call(token, 'GET', `/${id}/revisions`)).body.data.map((r) => `${r.version}:${r.action}`);
  assert.deepEqual(versions, ['2:restore', '1:publish']);
});

test('featuring or un-featuring a post never invalidates a pending editor token, and saves keep the flag', async () => {
  const token = await adminToken();
  const id = await newPost(token, { published: true });
  const editorRev = (await getPost(token, id)).body.data.revision;
  const updatedAtBefore = (await stored(id)).updatedAt;

  assert.equal((await setFeatured(token, id, true)).status, 200);
  const featuredDoc = await stored(id);
  assert.equal(featuredDoc.featured, true);
  assert.equal(featuredDoc.updatedAt.getTime(), updatedAtBefore.getTime(), 'the featured toggle still does not touch updatedAt');
  assert.equal(postRevision(featuredDoc), editorRev, 'the token is unchanged by the featured toggle');

  const saved = await saveDraft(token, id, { body: '<p>After feature</p>', baseRevision: editorRev });
  assert.equal(saved.status, 200, 'the pending editor saves without a conflict');
  assert.equal(saved.body.data.featured, true, 'saving a draft keeps the featured flag');
  const published = await publish(token, id, { baseRevision: saved.body.data.revision });
  assert.equal(published.status, 200);
  assert.equal(published.body.data.featured, true, 'publishing keeps the featured flag');

  assert.equal((await setFeatured(token, id, false)).status, 200);
  const again = await saveDraft(token, id, { excerpt: 'after unfeature', baseRevision: published.body.data.revision });
  assert.equal(again.status, 200, 'un-featuring does not invalidate the token either');
});

test('truly concurrent saves with the same token: exactly one wins and its content is what is stored', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  const rev = (await getPost(token, id)).body.data.revision;
  const editors = await Promise.all([1, 2, 3, 4, 5, 6].map(() => adminToken()));
  const results = await Promise.all(
    editors.map((editor, i) => saveDraft(editor, id, { body: `<p>Concurrent ${i}</p>`, title: `Concurrent ${i}`, baseRevision: rev }))
  );
  const winners = results.map((r, i) => ({ r, i })).filter(({ r }) => r.status === 200);
  assert.equal(winners.length, 1, `exactly one save wins (statuses: ${results.map((r) => r.status).join(',')})`);
  for (const r of results) if (r.status !== 200) assert.equal(r.body.code, 'CONTENT_CONFLICT');
  const current = await stored(id);
  assert.equal(current.draftData.body, `<p>Concurrent ${winners[0].i}</p>`);
  assert.equal(current.draftData.title, `Concurrent ${winners[0].i}`, 'title and body come from the same winning save');
});

test('truly concurrent publishes with the same token: exactly one wins and exactly one revision is written', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  const rev = (await getPost(token, id)).body.data.revision;
  const results = await Promise.all([1, 2, 3, 4].map(() => publish(token, id, { baseRevision: rev })));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(await revisionCount(id), 1);
});

test('concurrent publishes without a token never reuse a revision version', async () => {
  const token = await adminToken();
  const id = await newPost(token, { published: true });
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => publish(token, id)));
  assert.ok(results.every((r) => r.status === 200 || r.body?.code === 'CONTENT_CONFLICT'), 'only successes or conflicts');
  const versions = (await BlogPostRevisionModel.find({ postId: id }).lean()).map((r) => r.version);
  assert.equal(new Set(versions).size, versions.length, `versions are unique: ${versions.join(',')}`);
});

test('a concurrent save and publish with the same token: one wins, the other is refused', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  const rev = (await getPost(token, id)).body.data.revision;
  const [save, pub] = await Promise.all([saveDraft(token, id, { body: '<p>Late edit</p>', baseRevision: rev }), publish(token, id, { baseRevision: rev })]);
  assert.deepEqual([save.status, pub.status].sort(), [200, 409]);
  const current = await stored(id);
  if (pub.status === 200) {
    assert.equal(current.data.body, '<p>Original body</p>', 'the published content is what the publisher read');
    assert.equal(current.draftData, null);
  } else {
    assert.equal(current.draftData.body, '<p>Late edit</p>');
    assert.equal(current.status, 'draft');
    assert.equal(await revisionCount(id), 0);
  }
});

test('without a token the existing contract is kept: partial saves merge onto the latest state', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  await Promise.all([saveDraft(token, id, { title: 'Merged title' }), saveDraft(token, id, { excerpt: 'Merged excerpt' })]);
  const current = await stored(id);
  assert.equal(current.draftData.title, 'Merged title', 'neither concurrent partial save loses the other');
  assert.equal(current.draftData.excerpt, 'Merged excerpt');
  assert.equal((await publish(token, id)).status, 200);
  assert.equal((await unpublish(token, id)).status, 200);
});

test('an invalid baseRevision is rejected with 422 before anything is written', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  const before = await stored(id);
  for (const baseRevision of ['', 42, null, { $ne: 'x' }]) {
    const result = await saveDraft(token, id, { body: '<p>x</p>', baseRevision });
    assert.equal(result.status, 422, `baseRevision ${JSON.stringify(baseRevision)}`);
  }
  assert.equal((await publish(token, id, { baseRevision: 7 })).status, 422);
  assert.deepEqual(await stored(id), before);
});

test('a read-only role cannot write even with a valid token', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  const rev = (await getPost(token, id)).body.data.revision;
  const user = await createTestUser({ email: 'blog-conc-readonly@example.test', roleKey: 'blog_conc_read_only' });
  const readOnly = signAccessToken(user, readOnlyRole);
  assert.equal((await getPost(readOnly, id)).status, 200);
  assert.equal((await saveDraft(readOnly, id, { body: '<p>nope</p>', baseRevision: rev })).status, 403);
  assert.equal((await publish(readOnly, id, { baseRevision: rev })).status, 403);
  assert.equal((await stored(id)).draftData.body, '<p>Original body</p>');
});

test('a structural-loss refusal still applies with a token and does not change the token', async () => {
  const token = await adminToken();
  const id = await newPost(token, { body: '<table><tbody><tr><td>a</td></tr></tbody></table>' });
  const rev = (await getPost(token, id)).body.data.revision;
  const refused = await saveDraft(token, id, { body: '<p>no table</p>', baseRevision: rev });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'STRUCTURAL_CONTENT_LOSS');
  const confirmed = await saveDraft(token, id, { body: '<p>no table</p>', baseRevision: rev, confirmStructuralChange: true });
  assert.equal(confirmed.status, 200);
});

test('the slug lock still holds and a slug clash is still reported', async () => {
  const token = await adminToken();
  const published = await newPost(token, { published: true });
  const rev = (await getPost(token, published)).body.data.revision;
  const locked = await changeSlug(token, published, { slug: 'conc-locked-rename', baseRevision: rev });
  assert.equal(locked.status, 409);
  assert.equal(locked.body.code, 'SLUG_LOCKED');
  const draft = await newPost(token);
  const clash = await changeSlug(token, draft, { slug: (await stored(published)).slug });
  assert.equal(clash.status, 409);
  assert.equal(clash.body.code, 'SLUG_IN_USE');
});

test('revision numbering continues from existing revisions on posts that predate the counter', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  await BlogPostRevisionModel.create({ postId: id, version: 5, data: { title: 'Old', body: '<p>Old</p>' }, action: 'publish' });
  assert.equal((await stored(id)).revisionCounter, undefined);
  assert.equal((await publish(token, id)).status, 200);
  const versions = (await BlogPostRevisionModel.find({ postId: id }).sort({ version: -1 }).lean()).map((r) => r.version);
  assert.deepEqual(versions, [6, 5]);
});

test('a 404 and an unknown revision are still reported as before', async () => {
  const token = await adminToken();
  const missing = '507f1f77bcf86cd799439011';
  assert.equal((await saveDraft(token, missing, { body: '<p>x</p>', baseRevision: 'abc' })).status, 404);
  assert.equal((await publish(token, missing, { baseRevision: 'abc' })).status, 404);
  const id = await newPost(token, { published: true });
  const unknown = await restore(token, id, { revisionId: missing, baseRevision: 'abc' });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.code, 'REVISION_NOT_FOUND');
});

test('the public blog API shape is unchanged by the token and counter', async () => {
  const token = await adminToken();
  const id = await newPost(token, { published: true });
  const slug = (await stored(id)).slug;
  const res = await fetch(`${env.baseUrl}/api/v1/public/blog/${slug}`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.data.revision, undefined);
  assert.equal(body.data.revisionCounter, undefined);
  assert.equal(body.data.draftData, undefined);
});

// Deterministic interleaving: a competing write is injected after the
// request has read (and token-checked) the post but before its conditional
// write runs, proving the check and the write are one atomic operation.
async function withInterleavedWrite(competingWrite, fn) {
  const collection = BlogPostModel.collection;
  const original = collection.findOneAndUpdate;
  let injected = false;
  collection.findOneAndUpdate = async function interleaved(...args) {
    if (!injected) {
      injected = true;
      await competingWrite();
    }
    return original.apply(this, args);
  };
  try {
    return await fn();
  } finally {
    collection.findOneAndUpdate = original;
  }
}

test('a change landing between the read and the write is never overwritten (with a token: 409)', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  const rev = (await getPost(token, id)).body.data.revision;
  const result = await withInterleavedWrite(
    () => BlogPostModel.collection.updateOne({ _id: BlogPostModel.castObject({ _id: id })._id }, { $set: { 'draftData.body': '<p>Competing</p>' } }),
    () => saveDraft(token, id, { body: '<p>Mine</p>', baseRevision: rev })
  );
  const current = await stored(id);
  assertConflict(result, current);
  assert.equal(current.draftData.body, '<p>Competing</p>', 'the competing change survives');
});

test('a change landing between the read and the write is never overwritten (publish: no revision written)', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  const rev = (await getPost(token, id)).body.data.revision;
  const result = await withInterleavedWrite(
    () => BlogPostModel.collection.updateOne({ _id: BlogPostModel.castObject({ _id: id })._id }, { $set: { 'draftData.body': '<p>Competing</p>' } }),
    () => publish(token, id, { baseRevision: rev })
  );
  assert.equal(result.status, 409);
  const current = await stored(id);
  assert.equal(current.status, 'draft');
  assert.equal(current.draftData.body, '<p>Competing</p>');
  assert.equal(await revisionCount(id), 0);
});

test('without a token an interleaved change is retried and merged, never dropped', async () => {
  const token = await adminToken();
  const id = await newPost(token);
  const result = await withInterleavedWrite(
    () => BlogPostModel.collection.updateOne({ _id: BlogPostModel.castObject({ _id: id })._id }, { $set: { 'draftData.title': 'Competing title' } }),
    () => saveDraft(token, id, { excerpt: 'My excerpt' })
  );
  assert.equal(result.status, 200);
  const current = await stored(id);
  assert.equal(current.draftData.title, 'Competing title');
  assert.equal(current.draftData.excerpt, 'My excerpt');
});
