// Featured blog posts (PATCH /api/v1/admin/blog/:id/featured): an editorial
// flag that never changes a post's content, publishing state, revisions or
// update time, is limited to published posts and blog:write, is audited, and
// is not exposed by the public blog API (its layout is unchanged). The real
// app against a throwaway in-memory MongoDB.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';
import { signAccessToken } from '../auth/auth.service.js';
import { RoleModel } from '../auth/role.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { BlogPostModel } from './blogPost.model.js';
import { BlogPostRevisionModel } from './blogPostRevision.model.js';
import { buildDepartmentDashboard } from '../dashboards/departmentDashboards.service.js';

let env;
let adminToken;
let readOnlyToken;
let noPermsToken;
let blogEditorToken;
const savedRollout = process.env.DEPARTMENT_ADMIN_ROLLOUT;

before(async () => {
  env = await setupTestEnv();
  const adminRole = await RoleModel.findOne({ key: 'admin' });
  const readOnlyRole = await RoleModel.create({ key: 'featured_read_only_role', name: 'Read Only', permissions: ['blog:read'], mfaRequired: false });
  const noPermsRole = await RoleModel.create({ key: 'featured_no_perms_role', name: 'No Perms', permissions: ['forms:read'], mfaRequired: false });
  adminToken = signAccessToken(await createTestUser({ email: 'featured-admin@example.test', roleKey: 'admin' }), adminRole);
  readOnlyToken = signAccessToken(await createTestUser({ email: 'featured-ro@example.test', roleKey: 'featured_read_only_role' }), readOnlyRole);
  noPermsToken = signAccessToken(await createTestUser({ email: 'featured-none@example.test', roleKey: 'featured_no_perms_role' }), noPermsRole);
  // A Blog Editor whose stored role holds blog:write: the approved
  // dashboard-only limit still removes it.
  process.env.DEPARTMENT_ADMIN_ROLLOUT = 'enabled';
  await RoleModel.updateOne({ key: 'blog_editor' }, { $set: { permissions: ['blog:dashboard', 'blog:read', 'blog:write'] } });
  const blogRole = await RoleModel.findOne({ key: 'blog_editor' }).lean();
  blogEditorToken = signAccessToken(await createTestUser({ email: 'featured-blog-editor@example.test', roleKey: 'blog_editor' }), blogRole);
});

after(async () => {
  if (savedRollout === undefined) delete process.env.DEPARTMENT_ADMIN_ROLLOUT;
  else process.env.DEPARTMENT_ADMIN_ROLLOUT = savedRollout;
  await teardownTestEnv(env);
});

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${env.baseUrl}/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const feature = (id, featured, token = adminToken) => call('PATCH', `/admin/blog/${id}/featured`, { token, body: { featured } });

async function publishedPost(slug) {
  const created = await call('POST', '/admin/blog', { token: adminToken, body: { slug, title: `Title ${slug}` } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.data._id;
  // Publishing requires a title and a body.
  const saved = await call('PUT', `/admin/blog/${id}`, { token: adminToken, body: { title: `Title ${slug}`, body: '<p>Body</p>' } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const published = await call('POST', `/admin/blog/${id}/publish`, { token: adminToken });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  return id;
}

test('featuring a published post sets only the flag: content, status, publish date, revisions and update time are unchanged; audited', async () => {
  const id = await publishedPost('featured-one');
  const before = await BlogPostModel.findById(id).lean();
  const revisionsBefore = await BlogPostRevisionModel.countDocuments({ postId: id });
  const res = await feature(id, true);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.featured, true);
  assert.equal(res.body.data.featuredBy, 'featured-admin@example.test');
  const after = await BlogPostModel.findById(id).lean();
  for (const field of ['data', 'draftData', 'status', 'publishedAt', 'slug', 'updatedAt']) assert.deepEqual(after[field], before[field], field);
  assert.equal(await BlogPostRevisionModel.countDocuments({ postId: id }), revisionsBefore, 'no revision created');
  const audit = await AuditLogModel.findOne({ action: 'blogPost.featured_changed', targetId: String(id) }).lean();
  assert.deepEqual(audit.details, { slug: 'featured-one', featured: true });
  const removed = await feature(id, false);
  assert.equal(removed.body.data.featured, false);
  assert.equal(removed.body.data.featuredBy, null);
});

test('only published posts can be featured; removing the flag is always allowed', async () => {
  const draft = await call('POST', '/admin/blog', { token: adminToken, body: { slug: 'featured-draft', title: 'Draft' } });
  const draftId = draft.body.data._id;
  const res = await feature(draftId, true);
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'NOT_PUBLISHED');
  assert.equal((await BlogPostModel.findById(draftId).lean()).featured, false);
  const id = await publishedPost('featured-then-unpublished');
  assert.equal((await feature(id, true)).status, 200);
  assert.equal((await call('POST', `/admin/blog/${id}/unpublish`, { token: adminToken })).status, 200, 'unpublishing is unchanged');
  assert.equal((await feature(id, true)).status, 409, 'an unpublished post cannot be featured again');
  assert.equal((await feature(id, false)).status, 200, 'but the flag can always be removed');
});

test('publishing again and restoring a revision keep the flag', async () => {
  const id = await publishedPost('featured-lifecycle');
  await feature(id, true);
  assert.equal((await call('PUT', `/admin/blog/${id}`, { token: adminToken, body: { title: 'Edited title' } })).status, 200);
  assert.equal((await call('POST', `/admin/blog/${id}/publish`, { token: adminToken })).status, 200);
  assert.equal((await BlogPostModel.findById(id).lean()).featured, true);
  const revisions = (await call('GET', `/admin/blog/${id}/revisions`, { token: adminToken })).body.data;
  const oldest = revisions[revisions.length - 1];
  assert.equal((await call('POST', `/admin/blog/${id}/revisions/restore`, { token: adminToken, body: { revisionId: oldest._id } })).status, 200);
  assert.equal((await BlogPostModel.findById(id).lean()).featured, true);
});

test('validation: a boolean only, no other fields, a valid existing post', async () => {
  const id = await publishedPost('featured-validation');
  for (const body of [{}, { featured: 'true' }, { featured: 1 }, { featured: null }, { featured: true, status: 'draft' }, { featured: true, data: {} }]) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call('PATCH', `/admin/blog/${id}/featured`, { token: adminToken, body })).status, 422, JSON.stringify(body));
  }
  assert.equal((await feature('not-an-id', true)).status, 422);
  assert.equal((await feature('64b000000000000000000000', true)).status, 404);
  const doc = await BlogPostModel.findById(id).lean();
  assert.equal(doc.featured, false);
  assert.equal(doc.status, 'published', 'no other field was accepted');
});

test('blog:write is required: read-only, unrelated and dashboard-only Blog Editor sessions are refused', async () => {
  const id = await publishedPost('featured-permissions');
  assert.equal((await feature(id, true, readOnlyToken)).status, 403);
  assert.equal((await feature(id, true, noPermsToken)).status, 403);
  assert.equal((await feature(id, true, blogEditorToken)).status, 403, 'the approved limit keeps Blog Editors at dashboard only');
  assert.equal((await feature(id, true, null)).status, 401);
  assert.equal((await BlogPostModel.findById(id).lean()).featured, false);
});

test('the public blog API is unchanged: it never exposes the flag', async () => {
  const id = await publishedPost('featured-public');
  await feature(id, true);
  const single = await call('GET', '/public/blog/featured-public');
  assert.equal(single.status, 200);
  assert.ok(!JSON.stringify(single.body).includes('"featured"'), 'single post');
  const list = await call('GET', '/public/blog');
  assert.ok(!JSON.stringify(list.body).includes('"featured"'), 'post list');
});

test('the Blog dashboard counts featured published posts', async () => {
  const total = await BlogPostModel.countDocuments({ status: 'published', featured: true });
  const dashboard = await buildDepartmentDashboard('blog');
  assert.deepEqual(dashboard.metrics.featuredPosts, { status: 'available', featured: total });
});
