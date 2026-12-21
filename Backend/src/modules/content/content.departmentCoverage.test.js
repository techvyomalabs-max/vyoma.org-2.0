// GET /admin/content/types/coverage: configured department CMS ownership
// (CMS_SECTION_OWNERSHIP, the same source as the department dashboard's
// "owned sections") set against the page documents that actually exist.
// Missing documents are reported as not available instead of the
// department appearing to own nothing. Read-only; the existing /types
// response is unchanged.
//
// Test-only harness: the REAL content admin router and error handler behind
// a stub that sets req.user. Throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { contentAdminRouter } from './content.admin.routes.js';
import { ContentModel } from './content.model.js';
import { clearPublicContentCacheForTests } from './publicContentCache.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { CMS_SECTION_OWNERSHIP } from '../auth/departmentScopes.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['content:read', 'content:write']),
  finance: user('finance_admin', ['finance:dashboard', 'cms:finance:edit', 'cms:finance:publish']),
  marketing: user('marketing_admin', ['marketing:dashboard', 'cms:marketing:edit', 'cms:marketing:publish']),
  hr: user('hr_admin', ['hr:dashboard', 'cms:hr:edit']),
  hrDashboardOnly: user('hr_admin', ['hr:dashboard']),
  blog: user('blog_editor', ['blog:dashboard', 'blog:read', 'blog:write']),
};

// Deliberately partial: pages/donate (Finance) and most Marketing pages are
// missing, as in the local QA database.
const SEED = {
  'pages/about': { BOARD: ['b0'] },
  'pages/privacy': { TITLE: 'Privacy', BODY: '<p>v1</p>', EFFECTIVE_DATE: '2026-01-01' },
};

function configuredFor(department) {
  const out = {};
  for (const [type, sections] of Object.entries(CMS_SECTION_OWNERSHIP)) {
    for (const [section, rule] of Object.entries(sections)) {
      if (rule.owner === department) (out[type] ||= []).push(section);
    }
  }
  return out;
}

let mem;
let baseUrl;
let server;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const key = req.get('x-test-user');
    if (key) req.user = USERS[key];
    next();
  });
  app.use('/api/v1/admin/content', contentAdminRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  assert.equal(String(mongoose.connection.port), new URL(mem.getUri()).port);
  await mongoose.connection.dropDatabase();
  await ContentModel.createIndexes();
  clearPublicContentCacheForTests();
  for (const [type, data] of Object.entries(SEED)) await ContentModel.create({ type, data, draftData: null, status: 'published' });
});

async function call(who, path) {
  const res = await fetch(`${baseUrl}${path}`, { headers: { 'x-test-user': who } });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const coverage = (who) => call(who, '/admin/content/types/coverage');
const snapshot = () => mongoose.connection.collection('contents').find({}).sort({ type: 1 }).toArray();

test('Finance: the configured donate page is reported as not available when its document is missing', async () => {
  const res = await coverage('finance');
  assert.equal(res.status, 200);
  const configured = configuredFor('finance');
  assert.deepEqual(res.body.data.pages.map((p) => p.type), Object.keys(configured).sort());
  assert.ok(res.body.data.pages.every((p) => p.available === false));
  assert.equal(res.body.data.configuredSections, Object.values(configured).flat().length);
  assert.equal(res.body.data.availableSections, 0);
  // The existing list of editable pages is unchanged: empty.
  assert.deepEqual((await call('finance', '/admin/content/types')).body.data, []);
});

test('the configured count is the dashboard\'s owned-section count, split into available and missing', async () => {
  for (const who of ['finance', 'marketing', 'hr']) {
    const department = USERS[who].roleKey.replace(/_admin$/, '');
    const configured = configuredFor(department);
    const { data } = (await coverage(who)).body;
    assert.equal(data.configuredSections, Object.values(configured).flat().length, who);
    for (const page of data.pages) {
      assert.deepEqual([...page.editableSections, ...page.approvalSections].sort(), [...configured[page.type]].sort(), `${who} ${page.type}`);
      assert.equal(page.available, Object.prototype.hasOwnProperty.call(SEED, page.type), `${who} ${page.type}`);
    }
    const available = data.pages.filter((p) => p.available).map((p) => p.type);
    assert.deepEqual((await call(who, '/admin/content/types')).body.data, available, `${who}: /types lists exactly the available pages`);
    assert.equal(data.availableSections, data.pages.filter((p) => p.available).reduce((n, p) => n + p.editableSections.length + p.approvalSections.length, 0));
  }
});

test('approval-controlled sections are listed separately from directly editable ones', async () => {
  const { data } = (await coverage('hr')).body;
  const privacy = data.pages.find((p) => p.type === 'pages/privacy');
  assert.ok(privacy && privacy.available);
  for (const section of privacy.approvalSections) assert.equal(CMS_SECTION_OWNERSHIP['pages/privacy'][section].changeControl, 'approval');
  for (const section of privacy.editableSections) assert.notEqual(CMS_SECTION_OWNERSHIP['pages/privacy'][section].changeControl, 'approval');
});

test('coverage never creates, seeds or changes content documents', async () => {
  const before = await snapshot();
  for (const who of ['finance', 'marketing', 'hr']) await coverage(who);
  assert.deepEqual(await snapshot(), before);
});

test('authorisation: department cms permission required; core roles are told it does not apply', async () => {
  assert.equal((await coverage('hrDashboardOnly')).status, 403);
  assert.equal((await coverage('blog')).status, 403);
  const superRes = await coverage('super');
  assert.equal(superRes.status, 404);
  assert.equal(superRes.body.code, 'NOT_APPLICABLE');
  assert.equal((await coverage('admin')).status, 404);
  // Core /types behaviour is unchanged.
  assert.deepEqual((await call('super', '/admin/content/types')).body.data, Object.keys(SEED).sort());
});
