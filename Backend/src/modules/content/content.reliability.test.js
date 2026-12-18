// CMS-004 (interrupted revision-first operations, recovery) and CMS-005
// (revision-bound restore confirmation), with deterministic failure
// injection. Real content admin and public routers behind a stub user;
// throwaway in-memory MongoDB owned by this file.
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
import { recoverInterruptedRevisions, OPERATION_LEASE_MS } from './contentConcurrency.js';
import { sweepOperationEvidence } from '../../startup/operationRecovery.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['content:read', 'content:write']),
  hr: user('hr_admin', ['cms:hr:edit', 'cms:hr:publish']),
};
const ABOUT = { BOARD: ['b0'], CORE_TEAMS: ['c0'], PATRON_CATEGORIES: ['p0'], SEO: { title: 'About' } };
const AFTER_LEASE = () => new Date(Date.now() + OPERATION_LEASE_MS + 1000);

// A gated test must FAIL (not hang) if the gated write is never reached,
// e.g. when the code under test refuses before writing.
function within(promise, label, ms = 15000) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} within ${ms}ms`)), ms); })]).finally(() => clearTimeout(timer));
}

let mem;
let server;
let baseUrl;
let legacyIds;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = USERS[req.get('x-test-user')]; next(); });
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
  await ContentModel.create({ type: 'pages/about', data: ABOUT, draftData: null, status: 'published' });
  // Historical revisions: no state field, including a duplicate version.
  const revs = mongoose.connection.collection('contentrevisions');
  const inserted = await revs.insertMany([
    { contentType: 'pages/about', version: 1, data: ABOUT, action: 'publish', createdAt: new Date('2025-01-01') },
    { contentType: 'pages/about', version: 3, data: ABOUT, action: 'publish', createdAt: new Date('2025-02-01') },
    { contentType: 'pages/about', version: 3, data: { ...ABOUT, SEO: { title: 'dup' } }, action: 'publish', createdAt: new Date('2025-02-02') },
  ]);
  legacyIds = Object.values(inserted.insertedIds).map(String);
});

async function call(who, method, path, body) {
  const headers = { 'x-test-user': who };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
const read = (who) => call(who, 'GET', '/admin/content?type=pages/about');
const saveCore = async (data) => call('admin', 'PUT', '/admin/content', { type: 'pages/about', data });
const publish = (who = 'admin') => call(who, 'POST', '/admin/content/publish', { type: 'pages/about' });
const restore = (who, revisionId, extra = {}) => call(who, 'POST', '/admin/content/revisions/restore', { type: 'pages/about', revisionId, ...extra });
const listed = async () => (await call('admin', 'GET', '/admin/content/revisions?type=pages/about')).body.data;
const page = () => mongoose.connection.collection('contents').findOne({ type: 'pages/about' });
const allRevisions = () => mongoose.connection.collection('contentrevisions').find({}).sort({ _id: 1 }).toArray();
const quiet = async (fn) => {
  const original = console.error;
  console.error = () => {};
  try { return await fn(); } finally { console.error = original; }
};
async function hrSave(data) {
  const token = (await read('hr')).body.data.baseRevision;
  return call('hr', 'PUT', '/admin/content', { type: 'pages/about', data, baseRevision: token });
}

// --- CMS-004: interruption after revision insertion -------------------------------------------

test('an operation interrupted after its revision is written leaves an incomplete revision that is never listed or restorable, and recovery abandons it', async (t) => {
  await saveCore({ ...ABOUT, SEO: { title: 'v2' } });
  const before = await page();
  const stop = t.mock.method(ContentModel.collection, 'updateOne', async () => { throw new Error('simulated process stop before the content write'); });
  const res = await quiet(() => publish());
  stop.mock.restore();
  assert.equal(res.status, 500);
  assert.deepEqual((await page()).data, before.data, 'content unchanged');

  const pending = await mongoose.connection.collection('contentrevisions').findOne({ state: 'pending' });
  assert.ok(pending && pending.operationId && pending.leaseExpiresAt, 'incomplete revision is durable and identified');
  assert.ok(!(await listed()).some((r) => String(r._id) === String(pending._id)), 'never listed as published');
  const blocked = await restore('super', String(pending._id));
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, 'REVISION_NOT_RESTORABLE');

  assert.deepEqual(await recoverInterruptedRevisions(), [], 'an operation still within its lease is left alone');
  const outcome = await recoverInterruptedRevisions({ now: AFTER_LEASE() });
  assert.deepEqual(outcome.map((o) => o.state), ['abandoned']);
  assert.equal((await restore('super', String(pending._id))).body.code, 'REVISION_NOT_RESTORABLE');

  const next = await publish();
  assert.equal(next.status, 200);
  const newest = (await listed())[0];
  assert.ok(newest.version > pending.version, 'the counter never reuses the abandoned version');
  assert.equal(newest.state, 'committed');
});

// --- CMS-004: interruption after the content update ----------------------------------------------

test('a lost acknowledgement after the content write is resolved from the operation id: the publish completes and the cache is refreshed', async (t) => {
  await saveCore({ ...ABOUT, BOARD: ['published-after-lost-ack'] });
  const warm = await fetch(`${baseUrl}/public/pages/about`).then((r) => r.json());
  assert.deepEqual(warm.data.BOARD, ['b0']);
  const collection = ContentModel.collection;
  const original = collection.updateOne.bind(collection);
  let failed = false;
  t.mock.method(collection, 'updateOne', async (...args) => {
    const result = await original(...args);
    if (!failed) {
      failed = true;
      throw new Error('simulated lost acknowledgement');
    }
    return result;
  });
  const res = await publish();
  assert.equal(res.status, 200, 'the operation completes because its id is on the content');
  const doc = await page();
  assert.deepEqual(doc.data.BOARD, ['published-after-lost-ack']);
  const newest = (await listed())[0];
  assert.equal(newest.state, 'committed');
  assert.ok(!doc.recentOperationIds.includes(newest.operationId), 'RCV-002: evidence released once the operation is committed');
  const pub = await fetch(`${baseUrl}/public/pages/about`).then((r) => r.json());
  assert.deepEqual(pub.data.BOARD, ['published-after-lost-ack'], 'public cache invalidated');
});

test('a process stop after the content write is settled by recovery as committed, and the public cache is refreshed', async () => {
  const warm = await fetch(`${baseUrl}/public/pages/about`).then((r) => r.json());
  assert.deepEqual(warm.data.BOARD, ['b0']);
  const operationId = 'op-stopped-after-content-write';
  const next = { ...ABOUT, BOARD: ['b-stopped'] };
  await mongoose.connection.collection('contentrevisions').insertOne({
    contentType: 'pages/about', version: 4, data: next, action: 'publish', state: 'pending', operationId, leaseExpiresAt: new Date(Date.now() - 1000),
  });
  await mongoose.connection.collection('contents').updateOne({ type: 'pages/about' }, { $set: { data: next }, $push: { recentOperationIds: operationId } });
  const outcome = await recoverInterruptedRevisions();
  assert.deepEqual(outcome.map((o) => o.state), ['committed']);
  assert.equal((await listed())[0].operationId, operationId);
  const pub = await fetch(`${baseUrl}/public/pages/about`).then((r) => r.json());
  assert.deepEqual(pub.data.BOARD, ['b-stopped']);
});

test('recovery never overwrites newer published content and preserves historical revisions untouched', async (t) => {
  await saveCore({ ...ABOUT, SEO: { title: 'interrupted' } });
  const stop = t.mock.method(ContentModel.collection, 'updateOne', async () => { throw new Error('stop'); });
  await quiet(() => publish());
  stop.mock.restore();
  await saveCore({ ...ABOUT, SEO: { title: 'newer' } });
  assert.equal((await publish()).status, 200);
  const legacyBefore = (await allRevisions()).filter((r) => legacyIds.includes(String(r._id)));
  await recoverInterruptedRevisions({ now: AFTER_LEASE() });
  assert.deepEqual((await page()).data.SEO, { title: 'newer' }, 'newer content preserved');
  const legacyAfter = (await allRevisions()).filter((r) => legacyIds.includes(String(r._id)));
  assert.deepEqual(legacyAfter, legacyBefore, 'historical revisions untouched, including duplicate version 3');
  const visibleVersions = (await listed()).map((r) => r.version);
  assert.ok(visibleVersions.filter((v) => v === 3).length === 2, 'both historical version-3 rows still listed');
  assert.equal((await restore('admin', legacyIds[0])).status, 200, 'historical revisions remain restorable');
});

test('recovery is idempotent and safe with concurrent workers; active operations are never touched', async () => {
  const revs = mongoose.connection.collection('contentrevisions');
  await revs.insertMany([
    ...Array.from({ length: 5 }, (_, i) => ({ contentType: 'pages/about', version: 10 + i, data: ABOUT, action: 'publish', state: 'pending', operationId: `op-${i}`, leaseExpiresAt: new Date(Date.now() - 1000) })),
    { contentType: 'pages/about', version: 20, data: ABOUT, action: 'publish', state: 'pending', operationId: 'op-active', leaseExpiresAt: new Date(Date.now() + 60000) },
  ]);
  await mongoose.connection.collection('contents').updateOne({ type: 'pages/about' }, { $push: { recentOperationIds: { $each: ['op-1', 'op-3'] } } });
  const results = await Promise.all(Array.from({ length: 4 }, () => recoverInterruptedRevisions()));
  const settled = results.flat();
  assert.equal(settled.length, 5, 'each interrupted revision settled exactly once across workers');
  assert.deepEqual(new Set(settled.map((o) => o.id)).size, 5);
  const byOp = Object.fromEntries((await revs.find({ operationId: { $exists: true } }).toArray()).map((r) => [r.operationId, r.state]));
  assert.deepEqual(byOp, { 'op-0': 'abandoned', 'op-1': 'committed', 'op-2': 'abandoned', 'op-3': 'committed', 'op-4': 'abandoned', 'op-active': 'pending' });
  assert.deepEqual(await recoverInterruptedRevisions(), [], 'repeated runs change nothing');
});

test('a department section publish interrupted after its revision is written preserves the draft and pending markers', async (t) => {
  assert.equal((await hrSave({ BOARD: ['hr pending'] })).status, 200);
  const before = await page();
  const stop = t.mock.method(ContentModel.collection, 'updateOne', async () => { throw new Error('stop'); });
  const res = await quiet(() => call('hr', 'POST', '/admin/content/publish', { type: 'pages/about' }));
  stop.mock.restore();
  assert.equal(res.status, 500);
  const afterStop = await page();
  assert.deepEqual(afterStop.draftData, before.draftData);
  assert.deepEqual(afterStop.draftSectionMeta, before.draftSectionMeta);
  await recoverInterruptedRevisions({ now: AFTER_LEASE() });
  assert.equal((await call('hr', 'POST', '/admin/content/publish', { type: 'pages/about' })).status, 200, 'the department can publish again');
  assert.deepEqual((await page()).data.BOARD, ['hr pending']);
});

// --- RCV-002: durable evidence ---------------------------------------------------------------

test('evidence of an unresolved operation survives more than 200 later operations, and the list holds only unresolved evidence', async () => {
  const operationId = 'op-unresolved-before-many';
  const next = { ...ABOUT, BOARD: ['landed-before-stop'] };
  await mongoose.connection.collection('contentrevisions').insertOne({
    contentType: 'pages/about', version: 4, data: next, action: 'publish', state: 'pending', operationId, leaseExpiresAt: new Date(Date.now() + OPERATION_LEASE_MS),
  });
  await mongoose.connection.collection('contents').updateOne({ type: 'pages/about' }, { $set: { data: next }, $push: { recentOperationIds: operationId } });
  for (let i = 0; i < 205; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await saveCore({ ...next, SEO: { title: `later-${i}` } })).status, 200);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await publish()).status, 200);
  }
  assert.deepEqual((await page()).recentOperationIds, [operationId], 'only the unresolved evidence remains; the list does not grow');
  const outcome = await recoverInterruptedRevisions({ now: AFTER_LEASE() });
  assert.deepEqual(outcome.map((o) => o.state), ['committed'], 'the interrupted operation is still recognised as applied');
  assert.deepEqual(await sweepOperationEvidence(), { removed: 1 });
  assert.deepEqual((await page()).recentOperationIds, [], 'settled evidence removed by the sweep');
});

test('the evidence sweep never removes evidence still needed by a pending revision or an active approval request', async () => {
  await mongoose.connection.collection('contentrevisions').insertOne({
    contentType: 'pages/about', version: 9, data: ABOUT, action: 'publish', state: 'pending', operationId: 'op-pending-rev', leaseExpiresAt: new Date(Date.now() + 60000),
  });
  await mongoose.connection.collection('changerequests').insertMany([
    { targetKey: 'hr.privacy-policy', status: 'applying', applyOperationId: 'op-applying' },
    { targetKey: 'hr.privacy-policy', status: 'pending', priorOperationIds: ['op-prior'] },
    { targetKey: 'hr.privacy-policy', status: 'approved', applyOperationId: 'op-final' },
  ]);
  await mongoose.connection.collection('contents').updateOne({ type: 'pages/about' }, {
    $set: { recentOperationIds: ['op-pending-rev', 'op-applying', 'op-prior', 'op-final', 'op-orphan'] },
  });
  assert.deepEqual(await sweepOperationEvidence(), { removed: 2 });
  assert.deepEqual((await page()).recentOperationIds, ['op-pending-rev', 'op-applying', 'op-prior']);
});

// --- RCV-003: fencing -----------------------------------------------------------------------------

test('a delayed content write that arrives after recovery abandoned its revision can never land', async (t) => {
  await saveCore({ ...ABOUT, BOARD: ['delayed'] });
  const before = await page();
  const collection = ContentModel.collection;
  const original = collection.updateOne.bind(collection);
  let releaseWrite;
  const gate = new Promise((resolve) => { releaseWrite = resolve; });
  let reachedWrite;
  const reached = new Promise((resolve) => { reachedWrite = resolve; });
  t.mock.method(collection, 'updateOne', async (...args) => {
    if (args[1]?.$push?.recentOperationIds) {
      reachedWrite();
      await gate; // the write is delayed past the lease
    }
    return original(...args);
  });
  const pending = publish();
  await within(reached, 'the gated write was never reached');
  const outcome = await recoverInterruptedRevisions({ now: AFTER_LEASE() });
  assert.deepEqual(outcome.map((o) => o.state), ['abandoned']);
  releaseWrite();
  const res = await pending;
  assert.equal(res.status, 409, 'the fenced write did not match');
  const after = await page();
  assert.deepEqual(after.data, before.data, 'published content unchanged');
  assert.deepEqual(after.draftData, before.draftData, 'draft preserved');
  const op = outcome[0] && (await allRevisions()).find((r) => r.state === 'abandoned').operationId;
  assert.equal(after.fenceEpoch, 1, 'the fence advanced the epoch');
  assert.ok(!(after.recentOperationIds || []).includes(op), 'no evidence for the fenced operation');
  t.mock.restoreAll();
  assert.equal((await publish()).status, 200, 'a retry (new operation) publishes normally');
  assert.deepEqual((await page()).data.BOARD, ['delayed']);
  assert.equal((await allRevisions()).filter((r) => r.state === 'pending').length, 0);
});

test('a failed content write that did not land is fenced and abandoned at once, without waiting for the lease', async (t) => {
  await saveCore({ ...ABOUT, BOARD: ['not-landed'] });
  const collection = ContentModel.collection;
  const original = collection.updateOne.bind(collection);
  t.mock.method(collection, 'updateOne', async (...args) => {
    if (args[1]?.$push?.recentOperationIds) throw new Error('simulated write failure before reaching the database');
    return original(...args);
  });
  const res = await quiet(() => publish());
  t.mock.restoreAll();
  assert.equal(res.status, 500);
  const revisions = await allRevisions();
  const abandoned = revisions.filter((r) => r.state === 'abandoned');
  assert.equal(abandoned.length, 1);
  assert.equal(revisions.filter((r) => r.state === 'pending').length, 0, 'nothing left for recovery');
  assert.equal((await page()).fenceEpoch, 1);
});

test('competing recovery workers fence and settle an expired operation exactly once', async () => {
  await mongoose.connection.collection('contentrevisions').insertOne({
    contentType: 'pages/about', version: 30, data: ABOUT, action: 'publish', state: 'pending', operationId: 'op-race', leaseExpiresAt: new Date(Date.now() - 1000),
  });
  const results = (await Promise.all(Array.from({ length: 6 }, () => recoverInterruptedRevisions()))).flat();
  assert.equal(results.length, 1);
  assert.equal(results[0].state, 'abandoned');
  assert.ok((await page()).fenceEpoch >= 1, 'fenced (each worker may advance the epoch; any advance fences)');
});

// --- RCV-005: fences never expire ------------------------------------------------------------------

test('RCV-005: a write delayed past more than 500 later fences still cannot land (no fence is ever evicted)', async (t) => {
  await saveCore({ ...ABOUT, BOARD: ['very-late'] });
  const before = await page();
  const collection = ContentModel.collection;
  const original = collection.updateOne.bind(collection);
  let releaseWrite;
  const gate = new Promise((resolve) => { releaseWrite = resolve; });
  let reachedWrite;
  const reached = new Promise((resolve) => { reachedWrite = resolve; });
  let delayed = false;
  t.mock.method(collection, 'updateOne', async (...args) => {
    if (!delayed && args[1]?.$push?.recentOperationIds) {
      delayed = true;
      reachedWrite();
      await gate;
    }
    return original(...args);
  });
  const pending = publish();
  await within(reached, 'the gated write was never reached');
  assert.deepEqual((await recoverInterruptedRevisions({ now: AFTER_LEASE() })).map((o) => o.state), ['abandoned']);
  // 600 further interrupted operations are fenced on the same document.
  await mongoose.connection.collection('contentrevisions').insertMany(Array.from({ length: 600 }, (_, i) => ({
    contentType: 'pages/about', version: 1000 + i, data: ABOUT, action: 'publish', state: 'pending', operationId: `op-later-${i}`, leaseExpiresAt: new Date(Date.now() - 1000),
  })));
  assert.equal((await recoverInterruptedRevisions({ limit: 1000 })).length, 600);
  assert.ok((await page()).fenceEpoch >= 601);
  releaseWrite();
  assert.equal((await pending).status, 409, 'the very late write did not match');
  assert.deepEqual((await page()).data, before.data, 'published content unchanged');
});

test('RCV-005: an operation that captured its epoch before an unrelated fence is refused as a conflict, never applied', async (t) => {
  await saveCore({ ...ABOUT, BOARD: ['concurrent'] });
  const collection = ContentModel.collection;
  const original = collection.updateOne.bind(collection);
  let fenced = false;
  t.mock.method(collection, 'updateOne', async (...args) => {
    if (!fenced && args[1]?.$push?.recentOperationIds) {
      fenced = true;
      await mongoose.connection.collection('contentrevisions').insertOne({
        contentType: 'pages/about', version: 900, data: ABOUT, action: 'publish', state: 'pending', operationId: 'op-other', leaseExpiresAt: new Date(Date.now() - 1000),
      });
      await recoverInterruptedRevisions();
    }
    return original(...args);
  });
  assert.equal((await publish()).status, 409);
  t.mock.restoreAll();
  assert.equal((await publish()).status, 200, 'a retry succeeds');
  assert.deepEqual((await page()).data.BOARD, ['concurrent']);
});

// --- CMS-005: revision-bound restore confirmation -----------------------------------------------

test('a stale restore confirmation is refused after a new department change, which is preserved; the new token works', async () => {
  await hrSave({ BOARD: ['hr pending'] });
  const reviewed = (await read('super')).body.data.pendingDepartmentDrafts;
  assert.deepEqual(reviewed.sections, ['BOARD']);
  await hrSave({ CORE_TEAMS: ['newer hr change'] });
  const stale = await restore('super', legacyIds[0], { discardPendingDepartmentDrafts: reviewed.confirmationToken });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'DEPARTMENT_DRAFT_PENDING');
  assert.deepEqual(stale.body.fieldErrors.sections, ['BOARD', 'CORE_TEAMS']);
  assert.notEqual(stale.body.fieldErrors.confirmationToken, reviewed.confirmationToken);
  assert.deepEqual((await page()).draftData.CORE_TEAMS, ['newer hr change'], 'newly saved department draft preserved');
  const fresh = (await read('super')).body.data.pendingDepartmentDrafts.confirmationToken;
  assert.equal((await restore('super', legacyIds[0], { discardPendingDepartmentDrafts: fresh })).status, 200);
  assert.equal((await page()).draftData, null);
});

test('a confirmation is refused if only the pending markers changed, if it is a boolean, or if it is replayed later', async () => {
  await hrSave({ BOARD: ['hr pending'] });
  const token = (await read('super')).body.data.pendingDepartmentDrafts.confirmationToken;
  await mongoose.connection.collection('contents').updateOne({ type: 'pages/about' }, { $set: { 'draftSectionMeta.BOARD.updatedAt': new Date(Date.now() + 5000) } });
  assert.equal((await restore('super', legacyIds[0], { discardPendingDepartmentDrafts: token })).status, 409, 'marker change invalidates the confirmation');
  assert.equal((await restore('super', legacyIds[0], { discardPendingDepartmentDrafts: true })).status, 409, 'boolean refused');
  const current = (await read('super')).body.data.pendingDepartmentDrafts.confirmationToken;
  assert.equal((await restore('super', legacyIds[0], { discardPendingDepartmentDrafts: current })).status, 200);
  await hrSave({ BOARD: ['another pending change'] });
  assert.equal((await restore('super', legacyIds[0], { discardPendingDepartmentDrafts: current })).status, 409, 'replay of an old confirmation refused');
});

test('a department change racing with a confirmed restore is never discarded silently', async (t) => {
  await hrSave({ BOARD: ['hr pending'] });
  const token = (await read('super')).body.data.pendingDepartmentDrafts.confirmationToken;
  const collection = ContentModel.collection;
  const original = collection.updateOne.bind(collection);
  let raced = false;
  t.mock.method(collection, 'updateOne', async (filter, update, ...rest) => {
    if (!raced) {
      raced = true;
      // Only a pending marker changes (the draft itself is untouched), so only
      // the marker condition on the restore write can catch it.
      await original({ type: 'pages/about' }, { $set: { 'draftSectionMeta.BOARD.updatedAt': new Date(Date.now() + 1000) } });
    }
    return original(filter, update, ...rest);
  });
  const res = await restore('super', legacyIds[0], { discardPendingDepartmentDrafts: token });
  assert.equal(res.status, 409);
  const doc = await page();
  assert.deepEqual(doc.draftData.BOARD, ['hr pending'], 'pending department draft not discarded');
  assert.deepEqual(Object.keys(doc.draftSectionMeta), ['BOARD']);
});

test('restore without pending department drafts needs no confirmation (unchanged); Admin and Super Admin publishing is unchanged', async () => {
  assert.equal((await restore('admin', legacyIds[0])).status, 200);
  await saveCore({ ...ABOUT, SEO: { title: 'plain' } });
  assert.equal((await publish('super')).status, 200);
  const view = (await read('admin')).body.data;
  assert.deepEqual(view.pendingDepartmentDrafts.sections, []);
  assert.match(view.pendingDepartmentDrafts.confirmationToken, /^[0-9a-f]{64}$/);
});
