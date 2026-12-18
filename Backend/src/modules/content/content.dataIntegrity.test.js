// CMS-001 (core whole-document saves vs pending department drafts) and
// CMS-002 (concurrent revision numbering), exercised through the REAL
// content admin and public routers. Test-only harness: a stub sets req.user
// from a fixture; department cms permissions are used only here and are
// not approved or activated. Throwaway in-memory MongoDB owned by this file.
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

const ADMIN_PERMISSIONS = [
  'content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write',
  'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write',
];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ADMIN_PERMISSIONS),
  hr: user('hr_admin', ['hr:dashboard', 'cms:hr:edit', 'cms:hr:publish']),
  hr2: user('hr_admin', ['hr:dashboard', 'cms:hr:edit', 'cms:hr:publish']),
  marketing: user('marketing_admin', ['marketing:dashboard', 'cms:marketing:edit', 'cms:marketing:publish']),
  finance: user('finance_admin', ['finance:dashboard', 'cms:finance:edit', 'cms:finance:publish']),
};
const ABOUT = { BOARD: ['b0'], CORE_TEAMS: ['c0'], PATRON_CATEGORIES: ['p0'], SEO: { title: 'About' } };
const DONATE = { BANK_TRANSFER: { heading: 'Bank' }, HERO: { title: 'Give' }, SEO: { title: 'Donate' } };
const REPEAT = 8;

let mem;
let server;
let baseUrl;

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

async function reset() {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await ContentModel.createIndexes();
  clearPublicContentCacheForTests();
  await ContentModel.create({ type: 'pages/about', data: ABOUT, draftData: null, status: 'published' });
  await ContentModel.create({ type: 'pages/donate', data: DONATE, draftData: null, status: 'published' });
  await ContentRevisionModel.create({ contentType: 'pages/about', version: 1, data: ABOUT, action: 'publish', publishedByEmail: 'seed@example.test' });
}
beforeEach(reset);

async function call(who, method, path, body) {
  const headers = { 'x-test-user': who };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
const read = (who, type = 'pages/about') => call(who, 'GET', `/admin/content?type=${encodeURIComponent(type)}`);
const put = (who, body) => call(who, 'PUT', '/admin/content', body);
const publish = (who, body) => call(who, 'POST', '/admin/content/publish', body);
const raw = (type = 'pages/about') => mongoose.connection.collection('contents').findOne({ type });
const revisions = (type = 'pages/about') => ContentRevisionModel.find({ contentType: type }).sort({ version: 1 }).lean();

async function departmentSave(who, data) {
  const token = (await read(who)).body.data.baseRevision;
  return put(who, { type: 'pages/about', data, baseRevision: token });
}
// What a core editor holds after loading: draftData ?? data, plus the token.
async function coreLoad(who = 'admin') {
  const view = (await read(who)).body.data;
  return { working: view.draftData ?? view.data, revision: view.revision };
}

// --- CMS-001: core saves without a token (current editor) ----------------------

test('a stale core whole-document save cannot overwrite a newer department change (409, department change kept)', async () => {
  for (const who of ['admin', 'super']) {
    await reset();
    const loaded = await coreLoad(who);
    assert.equal((await departmentSave('hr', { BOARD: ['hr pending'] })).status, 200);
    const res = await put(who, { type: 'pages/about', data: { ...loaded.working, SEO: { title: 'core edit' } } });
    assert.equal(res.status, 409, who);
    assert.equal(res.body.code, 'DEPARTMENT_DRAFT_PENDING');
    assert.deepEqual(res.body.fieldErrors.sections, ['BOARD']);
    const doc = await raw();
    assert.deepEqual(doc.draftData.BOARD, ['hr pending']);
    assert.deepEqual(doc.draftData.SEO, { title: 'About' }, 'the rejected core edit was not partially applied');
  }
});

test('a core save that carries the department change forward succeeds and preserves it as pending', async () => {
  await departmentSave('hr', { BOARD: ['hr pending'] });
  const loaded = await coreLoad('admin');
  const res = await put('admin', { type: 'pages/about', data: { ...loaded.working, SEO: { title: 'core edit' } } });
  assert.equal(res.status, 200);
  const doc = await raw();
  assert.deepEqual(doc.draftData.BOARD, ['hr pending']);
  assert.deepEqual(doc.draftData.SEO, { title: 'core edit' });
  assert.deepEqual(Object.keys(doc.draftSectionMeta), ['BOARD']);
  assert.equal(doc.draftSectionMeta.BOARD.department, 'hr');
});

test('a core save that omits a pending department section is refused (no deletion by omission)', async () => {
  await departmentSave('hr', { BOARD: ['hr pending'] });
  const { BOARD, ...withoutBoard } = (await coreLoad('admin')).working;
  assert.ok(BOARD);
  const res = await put('admin', { type: 'pages/about', data: withoutBoard });
  assert.equal(res.status, 409);
  assert.deepEqual(res.body.fieldErrors.sections, ['BOARD']);
  assert.deepEqual((await raw()).draftData.BOARD, ['hr pending']);
});

test('core saves with no pending department change keep the exact existing whole-document semantics', async () => {
  const loaded = await coreLoad('admin');
  const { CORE_TEAMS, ...rest } = loaded.working;
  assert.ok(CORE_TEAMS);
  const res = await put('admin', { type: 'pages/about', data: { ...rest, SEO: { title: 'x' } } });
  assert.equal(res.status, 200);
  assert.deepEqual((await raw()).draftData, { ...rest, SEO: { title: 'x' } }, 'whole draft replaced; omitted non-pending section removed as before');
  assert.match(res.body.data.revision, /^[0-9a-f]{64}$/, 'additive revision token in the response');
  const created = await put('admin', { type: 'pages/brand-new', data: { A: 1 } });
  assert.equal(created.status, 200, 'creating a new content type still works');
  assert.equal((await raw('pages/brand-new')).status, 'draft');
});

// --- CMS-001: core saves with a token (contract for the updated editor) ---------

test('a core save with a stale baseRevision is refused with 409 and the current revision', async () => {
  const loaded = await coreLoad('super');
  await departmentSave('marketing', { PATRON_CATEGORIES: ['mkt pending'] });
  const res = await put('super', { type: 'pages/about', data: loaded.working, baseRevision: loaded.revision });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'CONTENT_CONFLICT');
  assert.notEqual(res.body.fieldErrors.revision, loaded.revision);
  assert.equal((await put('super', { type: 'pages/about', data: loaded.working, baseRevision: 'nonsense' })).status, 409);
  assert.equal((await put('super', { type: 'pages/about', data: loaded.working, baseRevision: 42 })).status, 422);
});

test('with a fresh baseRevision a core administrator may deliberately change a pending department section (marker cleared), but not drop it', async () => {
  await departmentSave('hr', { BOARD: ['hr pending'], CORE_TEAMS: ['hr pending too'] });
  const fresh = await coreLoad('admin');
  const { CORE_TEAMS, ...withoutTeams } = fresh.working;
  assert.ok(CORE_TEAMS);
  const dropped = await put('admin', { type: 'pages/about', data: { ...withoutTeams, BOARD: ['core decision'] }, baseRevision: fresh.revision });
  assert.equal(dropped.status, 409);
  assert.deepEqual(dropped.body.fieldErrors.sections, ['CORE_TEAMS']);
  const changed = await put('admin', { type: 'pages/about', data: { ...fresh.working, BOARD: ['core decision'] }, baseRevision: fresh.revision });
  assert.equal(changed.status, 200);
  const doc = await raw();
  assert.deepEqual(doc.draftData.BOARD, ['core decision']);
  assert.deepEqual(Object.keys(doc.draftSectionMeta), ['CORE_TEAMS'], 'BOARD is now core-authored; CORE_TEAMS stays pending');
});

test('a stale department save after a core change to its section is refused (409)', async () => {
  const hrToken = (await read('hr')).body.data.baseRevision;
  const core = await coreLoad('admin');
  assert.equal((await put('admin', { type: 'pages/about', data: { ...core.working, BOARD: ['core'] }, baseRevision: core.revision })).status, 200);
  const res = await put('hr', { type: 'pages/about', data: { BOARD: ['hr'] }, baseRevision: hrToken });
  assert.equal(res.status, 409);
  assert.deepEqual((await raw()).draftData.BOARD, ['core']);
});

// --- CMS-001: simultaneous editing, repeated ----------------------------------------

for (const coreUser of ['super', 'admin']) {
  test(`${coreUser} and a department editing simultaneously never lose an accepted change (${REPEAT} rounds)`, async () => {
    for (let round = 0; round < REPEAT; round += 1) {
      await reset();
      const loaded = await coreLoad(coreUser);
      const hrToken = (await read('hr')).body.data.baseRevision;
      const [core, hr] = await Promise.all([
        put(coreUser, { type: 'pages/about', data: { ...loaded.working, SEO: { title: `core-${round}` } } }),
        put('hr', { type: 'pages/about', data: { BOARD: [`hr-${round}`] }, baseRevision: hrToken }),
      ]);
      assert.ok([200, 409].includes(core.status), `round ${round} core ${core.status}`);
      assert.equal(hr.status, 200, `round ${round}`);
      const doc = await raw();
      assert.deepEqual(doc.draftData.BOARD, [`hr-${round}`], `round ${round}: accepted department change is never lost`);
      if (core.status === 200) assert.deepEqual(doc.draftData.SEO, { title: `core-${round}` }, `round ${round}: accepted core change kept`);
      else assert.equal(core.body.code, 'DEPARTMENT_DRAFT_PENDING');
    }
  });
}

test(`different departments editing different sections simultaneously both succeed (${REPEAT} rounds)`, async () => {
  for (let round = 0; round < REPEAT; round += 1) {
    await reset();
    const [hrToken, mktToken] = await Promise.all([read('hr'), read('marketing')]).then((r) => r.map((x) => x.body.data.baseRevision));
    const [hr, mkt] = await Promise.all([
      put('hr', { type: 'pages/about', data: { BOARD: [`hr-${round}`] }, baseRevision: hrToken }),
      put('marketing', { type: 'pages/about', data: { PATRON_CATEGORIES: [`mkt-${round}`] }, baseRevision: mktToken }),
    ]);
    assert.deepEqual([hr.status, mkt.status], [200, 200], `round ${round}`);
    const doc = await raw();
    assert.deepEqual(doc.draftData.BOARD, [`hr-${round}`]);
    assert.deepEqual(doc.draftData.PATRON_CATEGORIES, [`mkt-${round}`]);
    assert.deepEqual(Object.keys(doc.draftSectionMeta).sort(), ['BOARD', 'PATRON_CATEGORIES']);
  }
});

test(`simultaneous edits to the same section: exactly one wins (${REPEAT} rounds)`, async () => {
  for (let round = 0; round < REPEAT; round += 1) {
    await reset();
    const token = (await read('hr')).body.data.baseRevision;
    const results = await Promise.all([
      put('hr', { type: 'pages/about', data: { BOARD: ['first'] }, baseRevision: token }),
      put('hr2', { type: 'pages/about', data: { BOARD: ['second'] }, baseRevision: token }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409], `round ${round}`);
    const winner = results.find((r) => r.status === 200);
    assert.deepEqual((await raw()).draftData.BOARD, winner.body.data.draftData.BOARD);
  }
});

test('department attempts to delete or change other sections remain refused', async () => {
  const token = (await read('hr')).body.data.baseRevision;
  for (const data of [{ PATRON_CATEGORIES: null }, { SEO: null }, { NEW_SECTION: 1 }]) {
    assert.equal((await put('hr', { type: 'pages/about', data, baseRevision: token })).status, 403);
  }
  assert.equal((await raw()).draftData, null);
});

// --- CMS-002: revision numbering ------------------------------------------------------

test(`simultaneous publishes never produce duplicate revision numbers (${REPEAT} rounds)`, async () => {
  for (let round = 0; round < REPEAT; round += 1) {
    await reset();
    const loaded = await coreLoad('admin');
    await put('admin', { type: 'pages/about', data: { ...loaded.working, SEO: { title: `r${round}` } } });
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => publish(i % 2 ? 'super' : 'admin', { type: 'pages/about' })));
    const succeeded = results.filter((r) => r.status === 200).length;
    for (const r of results) assert.ok([200, 409].includes(r.status), `round ${round}: ${r.status}`);
    assert.ok(succeeded >= 1);
    const versions = (await revisions()).map((r) => r.version);
    assert.equal(new Set(versions).size, versions.length, `round ${round}: unique versions ${versions}`);
    assert.equal(versions.length, 1 + succeeded, 'exactly one revision per successful publish; losers leave none behind');
    assert.ok(Math.min(...versions.slice(1)) > 1, 'new versions continue above the existing history');
  }
});

test(`department and core publishing simultaneously: unique versions, and live content equals the latest snapshot (${REPEAT} rounds)`, async () => {
  for (let round = 0; round < REPEAT; round += 1) {
    await reset();
    await departmentSave('hr', { BOARD: [`hr-${round}`] });
    const loaded = await coreLoad('admin');
    await put('admin', { type: 'pages/about', data: { ...loaded.working, SEO: { title: `core-${round}` } } });
    const results = await Promise.all([publish('hr', { type: 'pages/about' }), publish('admin', { type: 'pages/about' })]);
    for (const r of results) assert.ok([200, 400, 409].includes(r.status), `round ${round}: ${r.status} ${r.body?.code}`);
    const all = await revisions();
    const versions = all.map((r) => r.version);
    assert.equal(new Set(versions).size, versions.length, `round ${round}: ${versions}`);
    assert.deepEqual((await raw()).data, all[all.length - 1].data, `round ${round}: live data equals the newest revision snapshot`);
  }
});

test('existing duplicate historical revisions are preserved, not renumbered, and new versions continue above them', async () => {
  await ContentRevisionModel.create({ contentType: 'pages/about', version: 3, data: ABOUT, action: 'publish' });
  await ContentRevisionModel.create({ contentType: 'pages/about', version: 3, data: ABOUT, action: 'publish' });
  const before = await revisions();
  await put('admin', { type: 'pages/about', data: { ...ABOUT, SEO: { title: 'next' } } });
  assert.equal((await publish('admin', { type: 'pages/about' })).status, 200);
  const after = await revisions();
  assert.deepEqual(after.slice(0, before.length).map((r) => [String(r._id), r.version]), before.map((r) => [String(r._id), r.version]));
  assert.equal(after[after.length - 1].version, 4);
});

test('a revision write failure leaves live content, draft and history unchanged (core and department publish)', async (t) => {
  await departmentSave('hr', { BOARD: ['hr pending'] });
  const loaded = await coreLoad('admin');
  await put('admin', { type: 'pages/about', data: { ...loaded.working, SEO: { title: 'pending core' } } });
  const before = await raw();
  const historyBefore = await revisions();
  const failing = t.mock.method(ContentRevisionModel, 'create', async () => { throw new Error('simulated revision write failure'); });
  const originalError = console.error;
  console.error = () => {};
  try {
    for (const who of ['admin', 'hr']) {
      const res = await publish(who, { type: 'pages/about' });
      assert.equal(res.status, 500, who);
    }
  } finally {
    console.error = originalError;
    failing.mock.restore();
  }
  const after = await raw();
  assert.deepEqual(after.data, before.data, 'live content unchanged');
  assert.deepEqual(after.draftData, before.draftData, 'draft unchanged');
  assert.deepEqual(after.draftSectionMeta, before.draftSectionMeta, 'pending markers unchanged');
  assert.deepEqual((await revisions()).map((r) => String(r._id)), historyBefore.map((r) => String(r._id)), 'no revision added');
  assert.equal((await publish('admin', { type: 'pages/about' })).status, 200, 'publishing works again once revisions can be written');
});

// --- Restore, unpublish, public consistency ---------------------------------------------

test('restore refuses to silently discard pending department drafts, and works when acknowledged', async () => {
  const [seed] = await revisions();
  await departmentSave('hr', { BOARD: ['hr pending'] });
  const refused = await call('super', 'POST', '/admin/content/revisions/restore', { type: 'pages/about', revisionId: String(seed._id) });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'DEPARTMENT_DRAFT_PENDING');
  assert.deepEqual((await raw()).draftData.BOARD, ['hr pending']);
  // CMS-005: a boolean confirmation is no longer accepted ...
  const boolean = await call('super', 'POST', '/admin/content/revisions/restore', { type: 'pages/about', revisionId: String(seed._id), discardPendingDepartmentDrafts: true });
  assert.equal(boolean.status, 409);
  assert.equal(boolean.body.code, 'DEPARTMENT_DRAFT_PENDING');
  // ... only the token for the exact reviewed state.
  const reviewed = (await read('super')).body.data.pendingDepartmentDrafts;
  assert.deepEqual(reviewed.sections, ['BOARD']);
  assert.equal(reviewed.confirmationToken, boolean.body.fieldErrors.confirmationToken);
  const ok = await call('super', 'POST', '/admin/content/revisions/restore', { type: 'pages/about', revisionId: String(seed._id), discardPendingDepartmentDrafts: reviewed.confirmationToken });
  assert.equal(ok.status, 200);
  const doc = await raw();
  assert.deepEqual(doc.data, ABOUT);
  assert.equal(doc.draftData, null);
  assert.equal(doc.draftSectionMeta, undefined);
  const all = await revisions();
  assert.equal(all[all.length - 1].action, 'restore');
  assert.equal(all[all.length - 1].version, 2);
});

test('restore without pending department drafts behaves exactly as before', async () => {
  const [seed] = await revisions();
  await put('admin', { type: 'pages/about', data: { ...ABOUT, SEO: { title: 'changed' } } });
  assert.equal((await publish('admin', { type: 'pages/about' })).status, 200);
  const res = await call('admin', 'POST', '/admin/content/revisions/restore', { type: 'pages/about', revisionId: String(seed._id) });
  assert.equal(res.status, 200);
  assert.deepEqual((await raw()).data, ABOUT);
  assert.deepEqual((await revisions()).map((r) => r.version), [1, 2, 3]);
});

test('core publish publishes the whole current draft (existing semantics) and clears pending markers; public cache is invalidated', async () => {
  await departmentSave('hr', { BOARD: ['hr pending'] });
  const loaded = await coreLoad('admin');
  await put('admin', { type: 'pages/about', data: { ...loaded.working, SEO: { title: 'core' } } });
  const warm = await fetch(`${baseUrl}/public/pages/about`).then((r) => r.json());
  assert.deepEqual(warm.data.BOARD, ['b0']);
  assert.equal((await publish('admin', { type: 'pages/about' })).status, 200);
  const doc = await raw();
  assert.deepEqual(doc.data.BOARD, ['hr pending']);
  assert.equal(doc.draftSectionMeta, undefined);
  const pub = await fetch(`${baseUrl}/public/pages/about`).then((r) => r.json());
  assert.deepEqual(pub.data.BOARD, ['hr pending'], 'cache invalidated after publish');
  assert.deepEqual(pub.data.SEO, { title: 'core' });
});

test('a department section publish clears only its own pending markers and keeps public content consistent', async () => {
  await departmentSave('hr', { BOARD: ['hr pending'] });
  await departmentSave('marketing', { PATRON_CATEGORIES: ['mkt pending'] });
  assert.equal((await publish('hr', { type: 'pages/about' })).status, 200);
  const doc = await raw();
  assert.deepEqual(Object.keys(doc.draftSectionMeta), ['PATRON_CATEGORIES']);
  const pub = await fetch(`${baseUrl}/public/pages/about`).then((r) => r.json());
  assert.deepEqual(pub.data.BOARD, ['hr pending']);
  assert.deepEqual(pub.data.PATRON_CATEGORIES, ['p0']);
  const latest = (await revisions()).pop();
  assert.deepEqual(latest.data, doc.data, 'revision snapshot equals live content');
});

test('a core publish with a stale baseRevision is refused and changes nothing', async () => {
  const loaded = await coreLoad('admin');
  await departmentSave('hr', { BOARD: ['hr pending'] });
  const res = await publish('admin', { type: 'pages/about', baseRevision: loaded.revision });
  assert.equal(res.status, 409);
  assert.deepEqual((await raw()).data, ABOUT);
  assert.equal((await revisions()).length, 1);
});

test('unpublish is unchanged: status only, drafts and pending markers untouched', async () => {
  await departmentSave('hr', { BOARD: ['hr pending'] });
  assert.equal((await call('admin', 'POST', '/admin/content/unpublish', { type: 'pages/about' })).status, 200);
  const doc = await raw();
  assert.equal(doc.status, 'draft');
  assert.deepEqual(doc.draftData.BOARD, ['hr pending']);
  assert.deepEqual(Object.keys(doc.draftSectionMeta), ['BOARD']);
});

test('approval-controlled sections stay protected', async () => {
  const token = (await read('finance', 'pages/donate')).body.data.baseRevision;
  const res = await put('finance', { type: 'pages/donate', data: { BANK_TRANSFER: { heading: 'x' } }, baseRevision: token });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'APPROVAL_REQUIRED');
  assert.equal((await raw('pages/donate')).draftData, null);
});

test('department views never expose pending markers, revision counters or the core revision token', async () => {
  await departmentSave('hr', { BOARD: ['hr pending'] });
  const view = (await read('marketing')).body.data;
  assert.deepEqual(Object.keys(view).sort(), ['approvalSections', 'baseRevision', 'data', 'draftData', 'editableSections', 'exists', 'status', 'type']);
  assert.ok(!JSON.stringify(view).includes('draftSectionMeta'));
});

// --- Added after mutation testing showed these protections needed direct coverage ---

test(`revision versions are unique even transiently: every revision row ever written during simultaneous publishes has a distinct version (${REPEAT} rounds)`, async (t) => {
  for (let round = 0; round < REPEAT; round += 1) {
    await reset();
    await put('admin', { type: 'pages/about', data: { ...ABOUT, SEO: { title: `t${round}` } } });
    const written = [];
    const realCreate = ContentRevisionModel.create.bind(ContentRevisionModel);
    const spy = t.mock.method(ContentRevisionModel, 'create', async (fields) => {
      written.push(fields.version);
      return realCreate(fields);
    });
    await Promise.all(Array.from({ length: 6 }, () => publish('admin', { type: 'pages/about' })));
    spy.mock.restore();
    assert.equal(new Set(written).size, written.length, `round ${round}: reserved versions ${written}`);
  }
});

test('concurrent version reservations on one content type are all distinct and above existing history', async () => {
  const { reserveRevisionVersion } = await import('./contentConcurrency.js');
  const doc = await raw();
  const versions = await Promise.all(Array.from({ length: 20 }, () => reserveRevisionVersion(doc._id, 'pages/about')));
  assert.equal(new Set(versions).size, 20);
  assert.ok(Math.min(...versions) > 1);
});

test(`two departments publishing their own sections simultaneously never overwrite each other's published change (${REPEAT} rounds)`, async () => {
  for (let round = 0; round < REPEAT; round += 1) {
    await reset();
    await departmentSave('hr', { BOARD: [`hr-${round}`] });
    await departmentSave('marketing', { PATRON_CATEGORIES: [`mkt-${round}`] });
    const results = await Promise.all([publish('hr', { type: 'pages/about' }), publish('marketing', { type: 'pages/about' })]);
    const doc = await raw();
    const [hr, mkt] = results;
    if (hr.status === 200) assert.deepEqual(doc.data.BOARD, [`hr-${round}`], `round ${round}: HR's published change kept`);
    if (mkt.status === 200) assert.deepEqual(doc.data.PATRON_CATEGORIES, [`mkt-${round}`], `round ${round}: Marketing's published change kept`);
    for (const r of results) assert.ok([200, 409].includes(r.status), `round ${round}: ${r.status}`);
    const all = await revisions();
    assert.deepEqual(doc.data, all[all.length - 1].data, `round ${round}: live data equals the newest snapshot`);
  }
});
