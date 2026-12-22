// Scoped search on the department form and media list APIs: scope applied
// before search, count and pagination; escaped literal matching on approved
// fields only; operator / malformed input refused; legacy media isolation and
// explicit Blog sharing preserved; core APIs unchanged. Stub users carry
// PROPOSED (fixture) permissions; throwaway in-memory MongoDB.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { formsAdminRouter } from './forms.admin.routes.js';
import { mediaAdminRouter } from '../media/media.admin.routes.js';
import { MAX_SEARCH_LENGTH } from '../../utils/searchQuery.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  admin: user('admin', ['forms:read', 'forms:write', 'media:read', 'media:write']),
  finance: user('finance_admin', ['forms:finance:read', 'media:department:read']),
  marketing: user('marketing_admin', ['forms:marketing:read', 'media:department:read']),
  hr: user('hr_admin', ['forms:hr:read', 'media:department:read']),
  blog: user('blog_editor', ['media:department:read', 'media:shared-images:read']),
};

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  app.use('/api/v1/admin/forms', formsAdminRouter);
  app.use('/api/v1/admin/media', mediaAdminRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

const owner = new mongoose.Types.ObjectId();
const media = (filename, extra) => ({ filename, mimeType: 'image/png', size: 10, kind: 'image', storageKey: `k/${filename}`, url: `https://cdn.example/${filename}`, altText: '', uploadedBy: owner, uploadedByEmail: 'a@example.test', ...extra });

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  const at = new Date();
  await mongoose.connection.collection('formsubmissions').insertMany([
    { formKey: 'contact', values: { name: 'Ravi Kumar', email: 'ravi@corp.example', subject: 'Corpus fund', message: 'zebra' }, status: 'new', submittedAt: at },
    { formKey: 'contact', values: { name: 'Meera Ravi', email: 'meera@example.test', reason: 'Donation query', message: 'hello', organization: 'Ravi Trust' }, status: 'new', submittedAt: at },
    { formKey: 'contact', values: { name: 'Anil', email: 'anil@example.test', reason: 'Donation query', message: 'Ravi mentioned only in the message' }, status: 'new', submittedAt: at },
    // Same search term, outside the Finance scope.
    { formKey: 'contact', values: { name: 'Ravi General', email: 'g@example.test', subject: 'General inquiry', message: 'x' }, status: 'new', submittedAt: at },
    { formKey: 'contact', values: { name: 'Ravi Press', email: 'p@example.test', subject: 'Press & media', message: 'x' }, status: 'new', submittedAt: at },
    { formKey: 'csr-enquiry', values: { name: 'Ravi CSR', email: 'c@example.test', message: 'x' }, status: 'new', submittedAt: at },
    { formKey: 'contact', values: { name: { $gt: '' }, email: ['someone@array.example'], subject: 'Corpus fund', message: 'x' }, status: 'new', submittedAt: at },
  ]);
  await mongoose.connection.collection('media').insertMany([
    media('logo-marketing.png', { department: 'marketing', visibility: 'public' }),
    media('logo-finance.png', { department: 'finance', visibility: 'public', altText: 'Annual report logo' }),
    media('logo-legacy.png'),
    media('logo-shared.png', { visibility: 'public', sharedWithDepartments: ['blog'] }),
    media('banner-blog.png', { department: 'blog', visibility: 'public', altText: 'logo banner' }),
  ]);
});

async function get(who, path) {
  const res = await fetch(`${baseUrl}${path}`, { headers: { 'x-test-user': who } });
  return { status: res.status, body: await res.json() };
}

// --- Forms ------------------------------------------------------------------------------------------

test('form search applies the department scope first: matches outside the scope are never returned or counted', async () => {
  const res = await get('finance', '/admin/forms?q=ravi');
  assert.equal(res.status, 200);
  const names = res.body.data.map((d) => d.values.name).sort();
  assert.deepEqual(names, ['Meera Ravi', 'Ravi Kumar'], 'name and organization matches in scope only; message text is not searched');
  assert.equal(res.body.meta.total, 2, 'count is scoped');
  assert.equal((await get('finance', '/admin/forms?q=ravi&limit=1&page=2')).body.data.length, 1, 'pagination is after scope and search');
  assert.equal((await get('marketing', '/admin/forms?q=ravi')).body.meta.total, 1, 'Marketing sees only its press enquiry');
  assert.equal((await get('hr', '/admin/forms?q=ravi')).body.meta.total, 0);
  assert.equal((await get('finance', '/admin/forms?q=CORP.EXAMPLE')).body.meta.total, 1, 'email, case-insensitive');
  assert.equal((await get('finance', '/admin/forms?q=zebra')).body.meta.total, 0, 'message body is not a search field');
});

test('search terms are literal: regex metacharacters never widen the match', async () => {
  for (const q of ['.*', '^', 'R.vi', '(', '[a-z]+', '\\', '$where', '$gt']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await get('finance', `/admin/forms?q=${encodeURIComponent(q)}`);
    assert.equal(res.status, 200, q);
    assert.equal(res.body.meta.total, 0, q);
  }
});

test('operator-shaped, oversized and malformed search input is refused', async () => {
  for (const path of [
    '/admin/forms?q[$ne]=x',
    '/admin/forms?q[$regex]=.*',
    '/admin/forms?q=a&q=b',
    `/admin/forms?q=${'a'.repeat(MAX_SEARCH_LENGTH + 1)}`,
    `/admin/forms?q=${encodeURIComponent('ravi\u0000')}`,
    '/admin/forms?search=ravi',
  ]) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await get('finance', path)).status, 422, path);
  }
  assert.equal((await get('finance', `/admin/forms?q=${'a'.repeat(MAX_SEARCH_LENGTH)}`)).status, 200, 'the maximum length is accepted');
  assert.equal((await get('finance', '/admin/forms?q=')).body.meta.total, 4, 'an empty term is no search');
  assert.equal((await get('finance', '/admin/forms?q=array.example')).body.meta.total, 1, 'a stored operator-shaped value is data, never an operator');
});

test('the donation-enquiry category is part of the filtering contract and stays inside the scope', async () => {
  const res = await get('finance', '/admin/forms?category=donation-enquiry');
  assert.equal(res.status, 200);
  assert.equal(res.body.meta.total, 2);
  assert.equal((await get('finance', '/admin/forms?category=donation-enquiry&q=meera')).body.meta.total, 1);
  assert.equal((await get('marketing', '/admin/forms?category=donation-enquiry')).body.meta.total, 0, 'another department gets nothing');
  assert.equal((await get('admin', '/admin/forms?category=donation-enquiry')).body.meta.total, 2, 'core filter accepts it too');
});

test('the core forms list API is unchanged (it has no search parameter)', async () => {
  const all = await get('admin', '/admin/forms');
  assert.equal(all.status, 200);
  assert.equal(all.body.meta.total, 7);
});

// --- Media ------------------------------------------------------------------------------------------

test('media search stays inside the department scope; legacy media is never matched', async () => {
  const names = async (who, q) => (await get(who, `/admin/media?q=${encodeURIComponent(q)}`)).body.data.map((m) => m.filename).sort();
  assert.deepEqual(await names('marketing', 'logo'), ['logo-marketing.png']);
  assert.deepEqual(await names('finance', 'logo'), ['logo-finance.png']);
  assert.deepEqual(await names('finance', 'annual report'), ['logo-finance.png'], 'alt text is searched');
  assert.deepEqual(await names('hr', 'logo'), []);
  assert.deepEqual(await names('blog', 'logo'), ['banner-blog.png', 'logo-shared.png'], 'own uploads plus explicitly shared images only');
  assert.equal((await get('marketing', '/admin/media?q=logo')).body.meta.total, 1);
  assert.equal((await get('marketing', '/admin/media?q=.*')).body.meta.total, 0);
});

test('media search refuses operator-shaped and oversized input; the core media list is unchanged', async () => {
  for (const path of ['/admin/media?q[$ne]=x', `/admin/media?q=${'a'.repeat(MAX_SEARCH_LENGTH + 1)}`, '/admin/media?filename=logo']) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await get('marketing', path)).status, 422, path);
  }
  const core = await get('admin', '/admin/media');
  assert.equal(core.status, 200);
  assert.equal(core.body.data.length, 5, 'core list returns every item as before');
});
