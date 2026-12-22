// Section-level CMS authorisation for department administrators.
//
// Test-only harness: the REAL content admin router, public content router
// and error handler, mounted behind a stub that sets req.user from a test
// fixture. This exercises the proposed department cms permissions without
// approving or activating them and without touching the production
// permission cap (verified separately in content.departmentCap.test.js).
// Throwaway in-memory MongoDB owned by this file only.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { contentAdminRouter } from './content.admin.routes.js';
import { contentRouter } from './content.routes.js';
import { ContentModel } from './content.model.js';
import { ContentRevisionModel } from './contentRevision.model.js';
import { clearPublicContentCacheForTests } from './publicContentCache.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const BASELINE_ADMIN_PERMISSIONS = [
  'content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write',
  'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write',
];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', BASELINE_ADMIN_PERMISSIONS),
  hr: user('hr_admin', ['hr:dashboard', 'cms:hr:edit', 'cms:hr:publish']),
  hr2: user('hr_admin', ['hr:dashboard', 'cms:hr:edit', 'cms:hr:publish']),
  hrEditOnly: user('hr_admin', ['hr:dashboard', 'cms:hr:edit']),
  hrDashboardOnly: user('hr_admin', ['hr:dashboard']),
  hrWithCorePermissions: user('hr_admin', ['content:read', 'content:write']),
  marketing: user('marketing_admin', ['marketing:dashboard', 'cms:marketing:edit', 'cms:marketing:publish']),
  finance: user('finance_admin', ['finance:dashboard', 'cms:finance:edit', 'cms:finance:publish']),
  blog: user('blog_editor', ['blog:dashboard', 'blog:read', 'blog:write']),
  customRoleWithDeptPermission: user('legacy_reviewer', ['cms:hr:edit', 'cms:hr:publish']),
};

const SEED = {
  'pages/about': { BOARD: ['b0'], CORE_TEAMS: ['c0'], TIMELINE_FULL: ['t0'], PATRON_CATEGORIES: ['p0'], SEO: { title: 'About' }, PATRON_TIERS: ['legacy'] },
  'pages/media': { PAST_EVENTS: ['e0'], RESOURCE_ROWS: ['r0'], MEDIA_SECTIONS: ['m0'] },
  'pages/donate': { BANK_TRANSFER: { heading: 'Bank' }, HERO: { title: 'Give' }, OTHER_WAYS: { csrHeading: 'CSR' }, SEO: { title: 'Donate' } },
  'pages/privacy': { TITLE: 'Privacy', BODY: '<p>v1</p>', EFFECTIVE_DATE: '2026-01-01', SEO: { title: 'Privacy' } },
  'pages/contact': { HERO: 'Contact us', CONTACT_REASONS: ['General'], REGISTRATION_NOTE: 'Registered', SEO: { title: 'Contact' } },
  'pages/impact': { IMPACT: [1], INPUT: [2], OUTPUT: [3], SEO: {} },
  'pages/join-us': { CAREER_ROLES: [], INTERNSHIP_OPENINGS: [{ role: 'Intern', skill: 'Sanskrit' }], VOLUNTEER_APPLY_URL: null, CSR_PROJECTS: ['csr'], SEO: {} },
  media: { PAST_EVENTS: ['dup'] },
};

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
  app.use('/api/v1/public', contentRouter);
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
  await mongoose.connection.dropDatabase();
  await ContentModel.createIndexes();
  clearPublicContentCacheForTests();
  for (const [type, data] of Object.entries(SEED)) {
    await ContentModel.create({ type, data, draftData: null, status: 'published' });
  }
  await ContentRevisionModel.create({
    contentType: 'pages/about', version: 1, data: SEED['pages/about'], action: 'publish',
    publishedBy: new mongoose.Types.ObjectId(), publishedByEmail: 'someone-else@example.test', details: { note: 'initial' },
  });
});

async function call(who, method, path, body) {
  const headers = { 'x-test-user': who };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
const get = (who, type) => call(who, 'GET', `/admin/content?type=${encodeURIComponent(type)}`);
const put = (who, body) => call(who, 'PUT', '/admin/content', body);
const publish = (who, type) => call(who, 'POST', '/admin/content/publish', { type });
const rawDoc = (type) => mongoose.connection.collection('contents').findOne({ type });
const publicGet = async (type) => {
  const res = await fetch(`${baseUrl}/public/${type}`);
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
};
async function tokenFor(who, type) {
  return (await get(who, type)).body.data.baseRevision;
}

// --- Page access -----------------------------------------------------------------

test('department type lists contain only existing pages the role owns sections in', async () => {
  assert.deepEqual((await call('hr', 'GET', '/admin/content/types')).body.data, ['pages/about', 'pages/join-us', 'pages/media', 'pages/privacy']);
  assert.deepEqual((await call('marketing', 'GET', '/admin/content/types')).body.data, ['pages/about', 'pages/contact', 'pages/media']);
  assert.deepEqual((await call('finance', 'GET', '/admin/content/types')).body.data, ['pages/donate']);
});

test('pages outside the role\'s ownership, proposed-inactive pages, the duplicate media type and unknown types are refused', async () => {
  const cases = [
    ['hr', 'pages/donate'], ['hr', 'pages/contact'], ['marketing', 'pages/impact'], ['finance', 'pages/impact'],
    ['marketing', 'media'], ['hr', 'media'], ['hr', 'pages/new-page'], ['hr', '__proto__'], ['finance', 'pages/about'],
  ];
  for (const [who, type] of cases) {
    const res = await get(who, type);
    assert.equal(res.status, 403, `${who} ${type}`);
    assert.equal(res.body.code, 'CONTENT_TYPE_FORBIDDEN', `${who} ${type}`);
  }
});

test('roles without a cms permission are refused on every CMS endpoint', async () => {
  for (const who of ['blog', 'hrDashboardOnly', 'hrWithCorePermissions', 'customRoleWithDeptPermission']) {
    for (const [method, path, body] of [
      ['GET', '/admin/content/types'], ['GET', '/admin/content?type=pages/about'], ['GET', '/admin/content/preview?type=pages/about'],
      ['GET', '/admin/content/revisions?type=pages/about'], ['PUT', '/admin/content', { type: 'pages/about', data: {} }],
      ['POST', '/admin/content/publish', { type: 'pages/about' }],
    ]) {
      const res = await call(who, method, path, body);
      assert.equal(res.status, 403, `${who} ${method} ${path}`);
    }
  }
});

// --- Reads -------------------------------------------------------------------------

test('reads return only the role\'s own sections and no document metadata', async () => {
  const res = await get('hr', 'pages/about');
  assert.equal(res.status, 200);
  const view = res.body.data;
  assert.deepEqual(Object.keys(view).sort(), ['approvalSections', 'baseRevision', 'data', 'draftData', 'editableSections', 'exists', 'status', 'type']);
  assert.deepEqual(view.data, { BOARD: ['b0'], CORE_TEAMS: ['c0'], TIMELINE_FULL: ['t0'] });
  assert.equal(view.draftData, null);
  assert.match(view.baseRevision, /^[0-9a-f]{64}$/);
  const marketing = (await get('marketing', 'pages/about')).body.data;
  assert.deepEqual(marketing.data, { PATRON_CATEGORIES: ['p0'] });
  const contact = (await get('marketing', 'pages/contact')).body.data;
  assert.deepEqual(contact.data, { HERO: 'Contact us' }, 'CONTACT_REASONS, REGISTRATION_NOTE and SEO are never returned');
});

test('draft and preview responses are filtered too', async () => {
  await put('admin', { type: 'pages/about', data: { ...SEED['pages/about'], BOARD: ['admin draft'], PATRON_CATEGORIES: ['mkt draft'], SEO: { title: 'secret draft' } } });
  const view = (await get('hr', 'pages/about')).body.data;
  assert.deepEqual(view.draftData, { BOARD: ['admin draft'], CORE_TEAMS: ['c0'], TIMELINE_FULL: ['t0'] });
  const preview = (await call('hr', 'GET', '/admin/content/preview?type=pages/about')).body.data;
  assert.deepEqual(preview, { type: 'pages/about', previewing: 'draft', data: { BOARD: ['admin draft'], CORE_TEAMS: ['c0'], TIMELINE_FULL: ['t0'] } });
});

test('revision history is filtered to the role\'s sections and carries no publisher metadata', async () => {
  const res = await call('hr', 'GET', '/admin/content/revisions?type=pages/about');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 1);
  const revision = res.body.data[0];
  assert.deepEqual(Object.keys(revision).sort(), ['_id', 'action', 'contentType', 'createdAt', 'data', 'version']);
  assert.deepEqual(revision.data, { BOARD: ['b0'], CORE_TEAMS: ['c0'], TIMELINE_FULL: ['t0'] });
  assert.ok(!JSON.stringify(res.body).includes('someone-else@example.test'));
  assert.ok(!JSON.stringify(res.body).includes('PATRON'));
});

// --- Draft saves -----------------------------------------------------------------

test('a department saves only its own changed section; every other section and the published data are preserved', async () => {
  const baseRevision = await tokenFor('hr', 'pages/about');
  const res = await put('hr', { type: 'pages/about', data: { BOARD: ['hr edit'] }, baseRevision });
  assert.equal(res.status, 200);
  const doc = await rawDoc('pages/about');
  assert.deepEqual(doc.draftData, { ...SEED['pages/about'], BOARD: ['hr edit'] });
  assert.deepEqual(doc.data, SEED['pages/about'], 'published data is untouched by a draft save');
  assert.equal(doc.status, 'published');
  assert.deepEqual(res.body.data.draftData, { BOARD: ['hr edit'], CORE_TEAMS: ['c0'], TIMELINE_FULL: ['t0'] });
});

test('changes to another department\'s, core-only or unknown sections are refused and nothing is written', async () => {
  const baseRevision = await tokenFor('hr', 'pages/about');
  const before = await rawDoc('pages/about');
  for (const data of [
    { PATRON_CATEGORIES: ['x'] },
    { SEO: { title: 'x' } },
    { PATRON_TIERS: ['x'] },
    { NEW_FUTURE_SECTION: ['x'] },
    { BOARD: ['ok'], PATRON_CATEGORIES: null },
    { PATRON_CATEGORIES: null },
  ]) {
    const res = await put('hr', { type: 'pages/about', data, baseRevision });
    assert.equal(res.status, 403, JSON.stringify(data));
    assert.equal(res.body.code, 'SECTION_FORBIDDEN');
  }
  assert.deepEqual(await rawDoc('pages/about'), before);
});

test('omitting sections never deletes them, and echoing unchanged foreign sections is accepted', async () => {
  const baseRevision = await tokenFor('hr', 'pages/about');
  const res = await put('hr', { type: 'pages/about', data: { BOARD: ['b1'], PATRON_CATEGORIES: ['p0'], SEO: { title: 'About' } }, baseRevision });
  assert.equal(res.status, 200);
  const doc = await rawDoc('pages/about');
  assert.deepEqual(Object.keys(doc.draftData).sort(), Object.keys(SEED['pages/about']).sort());
  assert.deepEqual(doc.draftData.PATRON_CATEGORIES, ['p0']);
});

test('request manipulation of the content type, body fields or parameters is refused', async () => {
  const baseRevision = await tokenFor('hr', 'pages/about');
  const mismatch = await call('hr', 'PUT', '/admin/content?type=pages/about', { type: 'pages/donate', data: { BOARD: ['x'] }, baseRevision });
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.body.code, 'TYPE_MISMATCH');
  const arrayType = await call('hr', 'GET', '/admin/content?type=pages/about&type=pages/donate');
  assert.equal(arrayType.status, 422);
  for (const extra of [{ draftData: {} }, { status: 'published' }, { data2: {} }]) {
    const res = await put('hr', { type: 'pages/about', data: { BOARD: ['x'] }, baseRevision, ...extra });
    assert.equal(res.status, 422, JSON.stringify(extra));
  }
  const nonObject = await put('hr', { type: 'pages/about', data: ['BOARD'], baseRevision });
  assert.equal(nonObject.status, 422);
  const prototypeShaped = await call('hr', 'PUT', '/admin/content', JSON.parse(`{"type":"pages/about","baseRevision":"${baseRevision}","data":{"__proto__":{"x":1}}}`));
  assert.equal(prototypeShaped.status, 403);
  assert.deepEqual((await rawDoc('pages/about')).draftData, null);
});

test('approval-controlled sections cannot be changed directly (bank transfer, legal pages, volunteer application URL)', async () => {
  const cases = [
    ['finance', 'pages/donate', { BANK_TRANSFER: { heading: 'Changed bank' } }],
    ['hr', 'pages/privacy', { BODY: '<p>v2</p>' }],
    ['hr', 'pages/privacy', { EFFECTIVE_DATE: '2027-01-01' }],
    ['hr', 'pages/join-us', { VOLUNTEER_APPLY_URL: 'https://example.test/apply' }],
  ];
  for (const [who, type, data] of cases) {
    const before = await rawDoc(type);
    const res = await put(who, { type, data, baseRevision: await tokenFor(who, type) });
    assert.equal(res.status, 403, `${who} ${type}`);
    assert.equal(res.body.code, 'APPROVAL_REQUIRED');
    assert.deepEqual(await rawDoc(type), before);
  }
  const otherDonate = await put('finance', { type: 'pages/donate', data: { OTHER_WAYS: { csrHeading: 'x' } }, baseRevision: await tokenFor('finance', 'pages/donate') });
  assert.equal(otherDonate.status, 403);
  assert.equal(otherDonate.body.code, 'SECTION_FORBIDDEN', 'proposed Finance ownership of OTHER_WAYS is not active');
});

test('the existing join-us validation also applies to department saves', async () => {
  const res = await put('hr', { type: 'pages/join-us', data: { INTERNSHIP_OPENINGS: [{ role: '', skill: '' }] }, baseRevision: await tokenFor('hr', 'pages/join-us') });
  assert.equal(res.status, 422);
});

// --- Optimistic concurrency ----------------------------------------------------------

test('a save without a base revision is refused (428) and a stale base revision is refused (409)', async () => {
  assert.equal((await put('hr', { type: 'pages/about', data: { BOARD: ['x'] } })).status, 428);
  const res = await put('hr', { type: 'pages/about', data: { BOARD: ['x'] }, baseRevision: '0'.repeat(64) });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'CONTENT_CONFLICT');
  assert.match(res.body.fieldErrors.baseRevision, /^[0-9a-f]{64}$/);
});

test('sequential edits by different departments do not conflict or overwrite each other', async () => {
  const hrToken = await tokenFor('hr', 'pages/about');
  const marketingToken = await tokenFor('marketing', 'pages/about');
  assert.equal((await put('hr', { type: 'pages/about', data: { BOARD: ['hr'] }, baseRevision: hrToken })).status, 200);
  assert.equal((await put('marketing', { type: 'pages/about', data: { PATRON_CATEGORIES: ['mkt'] }, baseRevision: marketingToken })).status, 200);
  const doc = await rawDoc('pages/about');
  assert.deepEqual(doc.draftData.BOARD, ['hr']);
  assert.deepEqual(doc.draftData.PATRON_CATEGORIES, ['mkt']);
});

test('simultaneous edits by different departments both succeed without overwriting each other', async () => {
  for (let round = 0; round < 5; round += 1) {
    await mongoose.connection.collection('contents').updateOne({ type: 'pages/about' }, { $set: { draftData: null } });
    const [hrToken, marketingToken] = await Promise.all([tokenFor('hr', 'pages/about'), tokenFor('marketing', 'pages/about')]);
    const [hr, marketing] = await Promise.all([
      put('hr', { type: 'pages/about', data: { BOARD: [`hr-${round}`] }, baseRevision: hrToken }),
      put('marketing', { type: 'pages/about', data: { PATRON_CATEGORIES: [`mkt-${round}`] }, baseRevision: marketingToken }),
    ]);
    assert.equal(hr.status, 200, `round ${round}`);
    assert.equal(marketing.status, 200, `round ${round}`);
    const doc = await rawDoc('pages/about');
    assert.deepEqual(doc.draftData.BOARD, [`hr-${round}`]);
    assert.deepEqual(doc.draftData.PATRON_CATEGORIES, [`mkt-${round}`]);
    assert.deepEqual(doc.draftData.SEO, { title: 'About' });
  }
});

test('simultaneous edits to the same section: exactly one wins, the other gets a conflict, nothing is lost silently', async () => {
  for (let round = 0; round < 5; round += 1) {
    await mongoose.connection.collection('contents').updateOne({ type: 'pages/about' }, { $set: { draftData: null } });
    const token = await tokenFor('hr', 'pages/about');
    const results = await Promise.all([
      put('hr', { type: 'pages/about', data: { BOARD: ['first'] }, baseRevision: token }),
      put('hr2', { type: 'pages/about', data: { BOARD: ['second'] }, baseRevision: token }),
    ]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 409], `round ${round}`);
    const winner = results.find((r) => r.status === 200);
    assert.deepEqual((await rawDoc('pages/about')).draftData.BOARD, winner.body.data.draftData.BOARD);
  }
});

test('an edit based on a stale view of the role\'s own sections is refused even if it touches a different own section', async () => {
  const token = await tokenFor('hr', 'pages/about');
  assert.equal((await put('hr', { type: 'pages/about', data: { BOARD: ['b1'] }, baseRevision: token })).status, 200);
  const stale = await put('hr2', { type: 'pages/about', data: { CORE_TEAMS: ['c1'] }, baseRevision: token });
  assert.equal(stale.status, 409);
  assert.deepEqual((await rawDoc('pages/about')).draftData.CORE_TEAMS, ['c0']);
});

// --- Publishing --------------------------------------------------------------------

test('a department publishes only its own sections; other departments\' pending changes stay unpublished', async () => {
  await put('hr', { type: 'pages/about', data: { BOARD: ['hr new'] }, baseRevision: await tokenFor('hr', 'pages/about') });
  await put('marketing', { type: 'pages/about', data: { PATRON_CATEGORIES: ['mkt pending'] }, baseRevision: await tokenFor('marketing', 'pages/about') });
  assert.deepEqual((await publicGet('pages/about')).body.data.BOARD, ['b0'], 'warm the public cache before publishing');

  const res = await publish('hr', 'pages/about');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.publishedSections, ['BOARD']);
  const doc = await rawDoc('pages/about');
  assert.deepEqual(doc.data, { ...SEED['pages/about'], BOARD: ['hr new'] });
  assert.deepEqual(doc.draftData.PATRON_CATEGORIES, ['mkt pending'], 'marketing draft remains pending');
  assert.equal(doc.status, 'published');

  const pub = (await publicGet('pages/about')).body.data;
  assert.deepEqual(pub.BOARD, ['hr new'], 'public content reflects the authorised publish (cache invalidated)');
  assert.deepEqual(pub.PATRON_CATEGORIES, ['p0'], 'other department\'s pending change is not public');

  const revisions = await ContentRevisionModel.find({ contentType: 'pages/about' }).sort({ version: -1 }).lean();
  assert.equal(revisions.length, 2, 'existing history is preserved and one revision is added');
  assert.deepEqual(revisions[0].data, doc.data, 'the new revision is a full snapshot for core restore');
  assert.deepEqual(revisions[0].details, { scope: 'sections', department: 'hr', sections: ['BOARD'] });
});

test('public content does not change on a department draft save', async () => {
  await put('hr', { type: 'pages/about', data: { BOARD: ['draft only'] }, baseRevision: await tokenFor('hr', 'pages/about') });
  clearPublicContentCacheForTests();
  assert.deepEqual((await publicGet('pages/about')).body.data.BOARD, ['b0']);
});

test('publishing with nothing of the role\'s own pending, or with an edit-only permission, is refused', async () => {
  await put('admin', { type: 'pages/about', data: { ...SEED['pages/about'], PATRON_CATEGORIES: ['changed by admin'] } });
  const nothing = await publish('hr', 'pages/about');
  assert.equal(nothing.status, 400);
  assert.equal(nothing.body.code, 'NOTHING_TO_PUBLISH');
  await put('hr', { type: 'pages/about', data: { BOARD: ['x'] }, baseRevision: await tokenFor('hr', 'pages/about') });
  assert.equal((await publish('hrEditOnly', 'pages/about')).status, 403);
  assert.deepEqual((await rawDoc('pages/about')).data, SEED['pages/about']);
});

test('approval-controlled sections are never published by a department, even when a draft holds a change', async () => {
  await put('admin', { type: 'pages/donate', data: { ...SEED['pages/donate'], BANK_TRANSFER: { heading: 'Admin-drafted bank change' } } });
  const bank = await publish('finance', 'pages/donate');
  assert.equal(bank.status, 400);
  assert.deepEqual((await rawDoc('pages/donate')).data.BANK_TRANSFER, { heading: 'Bank' });
  await put('admin', { type: 'pages/privacy', data: { ...SEED['pages/privacy'], BODY: '<p>pending legal</p>' } });
  assert.equal((await publish('hr', 'pages/privacy')).status, 400);
  assert.equal((await rawDoc('pages/privacy')).data.BODY, '<p>v1</p>');
});

test('a department publish never makes an unpublished page public', async () => {
  await mongoose.connection.collection('contents').updateOne({ type: 'pages/about' }, { $set: { status: 'draft' } });
  clearPublicContentCacheForTests();
  await put('hr', { type: 'pages/about', data: { BOARD: ['hr new'] }, baseRevision: await tokenFor('hr', 'pages/about') });
  const res = await publish('hr', 'pages/about');
  assert.equal(res.status, 200);
  assert.equal((await rawDoc('pages/about')).status, 'draft');
  assert.equal((await publicGet('pages/about')).status, 404);
});

test('departments cannot unpublish or restore whole documents', async () => {
  const revision = await ContentRevisionModel.findOne({ contentType: 'pages/about' }).lean();
  const before = await rawDoc('pages/about');
  for (const who of ['hr', 'marketing', 'finance']) {
    assert.equal((await call(who, 'POST', '/admin/content/unpublish', { type: 'pages/about' })).status, 403, who);
    assert.equal((await call(who, 'POST', '/admin/content/revisions/restore', { type: 'pages/about', revisionId: String(revision._id) })).status, 403, who);
  }
  assert.deepEqual(await rawDoc('pages/about'), before);
  assert.equal(await ContentRevisionModel.countDocuments({ contentType: 'pages/about' }), 1);
});

// --- Core administrators unchanged --------------------------------------------------

test('Admin keeps the existing whole-document workflow: full read, whole-draft save, publish, unpublish', async () => {
  const read = await get('admin', 'pages/about');
  assert.equal(read.status, 200);
  assert.deepEqual(read.body.data.data, SEED['pages/about'], 'full document including SEO');
  assert.equal(read.body.data.exists, true);
  const full = { ...SEED['pages/about'], SEO: { title: 'Admin SEO' } };
  assert.equal((await put('admin', { type: 'pages/about', data: full })).status, 200);
  assert.deepEqual((await rawDoc('pages/about')).draftData, full, 'admin save still replaces the whole draft (unchanged behaviour)');
  assert.equal((await publish('admin', 'pages/about')).status, 200);
  assert.deepEqual((await rawDoc('pages/about')).data, full);
  assert.equal((await call('admin', 'POST', '/admin/content/unpublish', { type: 'pages/about' })).status, 200);
  assert.deepEqual((await call('admin', 'GET', '/admin/content/types')).body.data, Object.keys(SEED).sort());
  const revisions = (await call('admin', 'GET', '/admin/content/revisions?type=pages/about')).body.data;
  assert.equal(revisions[revisions.length - 1].publishedByEmail, 'someone-else@example.test', 'core sees full revision metadata');
});

test('Super Admin keeps whole-document restore and full access to core-only sections', async () => {
  const revision = await ContentRevisionModel.findOne({ contentType: 'pages/about' }).lean();
  const res = await call('super', 'POST', '/admin/content/revisions/restore', { type: 'pages/about', revisionId: String(revision._id) });
  assert.equal(res.status, 200);
  assert.equal((await put('super', { type: 'pages/contact', data: { ...SEED['pages/contact'], CONTACT_REASONS: ['General', 'Careers'] } })).status, 200);
  assert.equal((await get('super', 'media')).status, 200);
});
