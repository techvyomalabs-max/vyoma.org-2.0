// APR-001 (attributable application evidence), APR-002 (multi-instance
// recovery safety) and SET-002 (public settings reads during approvals),
// with deterministic failure injection. Real approval, settings, content
// and public routers behind a stub user; throwaway in-memory MongoDB.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { approvalRequestsRouter } from './approvals.routes.js';
import { settingsRouter, settingsPublicRouter } from '../settings/settings.routes.js';
import { contentAdminRouter } from '../content/content.admin.routes.js';
import { contentRouter } from '../content/content.routes.js';
import { ChangeRequestModel } from './changeRequest.model.js';
import { recoverInterruptedApprovals } from './approval.service.js';
import { readTargetState, targetVersion } from './approvalTargets.js';
import { recoverInterruptedRevisions, OPERATION_LEASE_MS } from '../content/contentConcurrency.js';
import { ContentModel } from '../content/content.model.js';
import { SiteSettingsModel } from '../settings/setting.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { clearPublicContentCacheForTests } from '../content/publicContentCache.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}-${Math.random().toString(36).slice(2, 6)}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['settings:read', 'settings:write', 'content:read', 'content:write']),
  finance: user('finance_admin', ['settings:finance:change-request', 'cms:change-request']),
  marketing: user('marketing_admin', ['settings:marketing:change-request']),
  hr: user('hr_admin', ['cms:change-request']),
};
const SECRET = 'confidential-proposal@example.test';
const SETTINGS = { contactInboxEmail: 'inbox@example.test', financeContactEmail: 'finance@example.test', donationBankDetails: { indiaBankName: 'Bank' }, socialLinks: {}, maintenanceMode: false };
const PRIVACY = { TITLE: 'Privacy', BODY: '<p>v1</p>', EFFECTIVE_DATE: '2025-01-01', SEO: { title: 'Privacy' } };

// A gated test must FAIL (not hang) if the gated write is never reached,
// e.g. when the code under test refuses before writing.
function within(promise, label, ms = 15000) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} within ${ms}ms`)), ms); })]).finally(() => clearTimeout(timer));
}

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  app.use('/api/v1/admin/approval-requests', approvalRequestsRouter);
  app.use('/api/v1/admin/settings', settingsRouter);
  app.use('/api/v1/admin/content', contentAdminRouter);
  app.use('/api/v1/public', settingsPublicRouter);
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
  await ChangeRequestModel.createIndexes();
  clearPublicContentCacheForTests();
  await mongoose.connection.collection('sitesettings').insertOne({ ...SETTINGS, createdAt: new Date(), updatedAt: new Date() });
  await ContentModel.create({ type: 'pages/privacy', data: PRIVACY, draftData: null, status: 'published' });
});

async function call(who, method, path, body) {
  const headers = who ? { 'x-test-user': who } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
async function newRequest(who, targetKey, value) {
  const res = await call(who, 'POST', '/admin/approval-requests', { targetKey, proposedValue: value });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}
const approve = (id, fp) => call('super', 'POST', `/admin/approval-requests/${id}/approve`, { proposalFingerprint: fp });
const settings = () => mongoose.connection.collection('sitesettings').findOne({});
const requestDoc = (id) => mongoose.connection.collection('changerequests').findOne({ _id: new mongoose.Types.ObjectId(id) });
const expire = (id) => ChangeRequestModel.updateOne({ _id: id }, { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } });
const quiet = async (fn) => { const o = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = o; } };

// --- APR-001 --------------------------------------------------------------------------------------

test('an identical value written independently by an administrator is never treated as this approval', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'same@example.test');
  assert.equal((await call('admin', 'PUT', '/admin/settings', { financeContactEmail: 'same@example.test' })).status, 200);
  const res = await approve(r._id, r.proposalFingerprint);
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'APPROVAL_STALE');
  assert.equal((await requestDoc(r._id)).status, 'stale');
  assert.equal((await settings()).recentOperationIds, undefined, 'no approval evidence was written');
});

test('an error after the approved write landed is resolved by the attempt\'s own evidence: approved, applied exactly once', async (t) => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'landed@example.test');
  const collection = SiteSettingsModel.collection;
  const original = collection.updateOne.bind(collection);
  let failed = false;
  t.mock.method(collection, 'updateOne', async (...args) => {
    const result = await original(...args);
    if (!failed) { failed = true; throw new Error('simulated lost acknowledgement'); }
    return result;
  });
  const res = await approve(r._id, r.proposalFingerprint);
  assert.equal(res.status, 200);
  const doc = await requestDoc(r._id);
  assert.equal(doc.status, 'approved');
  const s = await settings();
  assert.equal(s.financeContactEmail, 'landed@example.test');
  assert.equal(await AuditLogModel.countDocuments({ action: 'approval.applied' }), 1, 'applied exactly once');
  // RCV-002: the evidence is released once the request is final.
  assert.deepEqual(s.recentOperationIds, [], 'evidence released after finalisation');
  assert.equal(s.fenceEpoch, undefined, 'a landed attempt is never fenced');
});

test('an error without evidence returns the request to pending, even if another administrator wrote the same value meanwhile', async (t) => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'proposal@example.test');
  const collection = SiteSettingsModel.collection;
  const original = collection.updateOne.bind(collection);
  let injected = false;
  t.mock.method(collection, 'updateOne', async (...args) => {
    if (!injected) {
      injected = true;
      await original({}, { $set: { financeContactEmail: 'proposal@example.test' } });
      throw new Error('simulated failure before the approval write');
    }
    return original(...args);
  });
  const res = await quiet(() => approve(r._id, r.proposalFingerprint));
  assert.equal(res.status, 503);
  const doc = await requestDoc(r._id);
  assert.equal(doc.status, 'pending', 'not marked approved on value equality');
  assert.equal(doc.priorOperationIds.length, 1);
  const again = await approve(r._id, r.proposalFingerprint);
  assert.equal(again.status, 409, 'the independent change makes the request stale on retry');
});

test('a request whose earlier attempt already reached the target is finalised without applying twice', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'earlier@example.test');
  await ChangeRequestModel.updateOne({ _id: r._id }, { $set: { priorOperationIds: ['op-earlier'] } });
  await mongoose.connection.collection('sitesettings').updateOne({}, { $set: { financeContactEmail: 'earlier@example.test' }, $push: { recentOperationIds: 'op-earlier' } });
  const res = await approve(r._id, r.proposalFingerprint);
  assert.equal(res.status, 200);
  assert.equal((await requestDoc(r._id)).status, 'approved');
  assert.ok(await AuditLogModel.exists({ action: 'approval.applied', 'details.outcome': 'applied-by-earlier-attempt' }), 'finalised without applying again');
  assert.deepEqual((await settings()).recentOperationIds, [], 'the earlier attempt\'s evidence is released once the request is final');
});

// --- APR-002 --------------------------------------------------------------------------------------

test('recovery overlapping an active application (lease expired mid-write) fences the attempt: its write cannot land, and a retry applies exactly once', async (t) => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'overlap@example.test');
  const collection = SiteSettingsModel.collection;
  const original = collection.updateOne.bind(collection);
  let overlapped = false;
  t.mock.method(collection, 'updateOne', async (...args) => {
    if (!overlapped) {
      overlapped = true;
      await expire(r._id);
      const settled = await recoverInterruptedApprovals();
      assert.deepEqual(settled, [{ id: r._id, status: 'pending' }], 'recovery saw no evidence yet and released the attempt');
    }
    return original(...args);
  });
  // RCV-003: recovery fenced the released attempt, so its delayed write is
  // refused instead of landing on a request that is pending again.
  const res = await quiet(() => approve(r._id, r.proposalFingerprint));
  assert.equal(res.status, 503);
  assert.equal(res.body.code, 'APPROVAL_APPLY_FAILED');
  const released = await requestDoc(r._id);
  assert.equal(released.status, 'pending');
  assert.equal((await settings()).financeContactEmail, 'finance@example.test', 'the fenced write never landed');
  assert.ok((await settings()).fenceEpoch >= 1, 'the target epoch advanced');
  assert.equal(released.targetFenceEpoch, undefined, 'the released attempt no longer holds an epoch');
  t.mock.restoreAll();
  const retry = await approve(r._id, r.proposalFingerprint);
  assert.equal(retry.status, 200);
  assert.equal((await requestDoc(r._id)).status, 'approved');
  assert.equal((await settings()).financeContactEmail, 'overlap@example.test');
  assert.equal(await AuditLogModel.countDocuments({ action: 'approval.applied' }), 1, 'applied exactly once');
});

test('RCV-003: a delayed approval write cannot land after recovery released the request and it was rejected', async (t) => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'late@example.test');
  const collection = SiteSettingsModel.collection;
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
  const pending = quiet(() => approve(r._id, r.proposalFingerprint));
  await within(reached, 'the gated write was never reached');
  await expire(r._id);
  assert.deepEqual(await recoverInterruptedApprovals(), [{ id: r._id, status: 'pending' }]);
  const fresh = await requestDoc(r._id);
  const rejected = await call('super', 'POST', `/admin/approval-requests/${r._id}/reject`, { proposalFingerprint: fresh.proposalFingerprint });
  assert.equal(rejected.status, 200);
  releaseWrite();
  const res = await pending;
  assert.equal(res.status, 503);
  assert.equal((await settings()).financeContactEmail, 'finance@example.test', 'the late write never landed');
  assert.equal((await requestDoc(r._id)).status, 'rejected', 'the rejection stands');
  assert.equal(await AuditLogModel.countDocuments({ action: 'approval.applied' }), 0);
});

test('an active (leased) application is never reset by recovery, even with several workers', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'active@example.test');
  await ChangeRequestModel.updateOne({ _id: r._id }, { $set: { status: 'applying', applyOperationId: 'op-live', leaseExpiresAt: new Date(Date.now() + 60000) } });
  const results = await Promise.all(Array.from({ length: 4 }, () => recoverInterruptedApprovals()));
  assert.deepEqual(results.flat(), []);
  assert.equal((await requestDoc(r._id)).status, 'applying');
});

test('concurrent and repeated recovery workers settle each interrupted approval exactly once', async () => {
  const a = await newRequest('finance', 'finance.finance-contact-email', 'a@example.test');
  const b = await newRequest('marketing', 'marketing.contact-inbox-email', SECRET);
  const c = await newRequest('finance', 'finance.donation-bank-details', { indiaBankName: 'New' });
  const past = new Date(Date.now() - 1000);
  for (const [id, op] of [[a._id, 'op-a'], [b._id, 'op-b'], [c._id, 'op-c']]) {
    await ChangeRequestModel.updateOne({ _id: id }, { $set: { status: 'applying', applyOperationId: op, leaseExpiresAt: past } });
  }
  await mongoose.connection.collection('sitesettings').updateOne({}, { $set: { contactInboxEmail: SECRET }, $push: { recentOperationIds: 'op-b' } });
  const results = (await Promise.all(Array.from({ length: 4 }, () => recoverInterruptedApprovals()))).flat();
  assert.equal(results.length, 3);
  assert.deepEqual(Object.fromEntries(results.map((o) => [o.id, o.status])), { [a._id]: 'pending', [b._id]: 'approved', [c._id]: 'pending' });
  assert.equal(await AuditLogModel.countDocuments({ action: 'approval.recovered' }), 3, 'one audit entry per settled attempt');
  assert.deepEqual(await recoverInterruptedApprovals(), [], 'repeated run changes nothing');
  const entries = await AuditLogModel.find({ action: /^approval\./ }).lean();
  assert.ok(!JSON.stringify(entries).includes(SECRET), 'no proposed value in audit');
});

test('server restart during a CMS approval, after the revision insert and before the content write: nothing published, revision abandoned, approval retryable', async (t) => {
  const r = await newRequest('hr', 'hr.privacy-policy', { BODY: '<p>v2</p>' });
  // Every content write fails (including the fence), so the outcome cannot
  // be confirmed: the attempt stays leased for recovery, never guessed.
  const stop = t.mock.method(ContentModel.collection, 'updateOne', async () => { throw new Error('simulated process stop'); });
  const failed = await quiet(() => approve(r._id, r.proposalFingerprint));
  stop.mock.restore();
  assert.equal(failed.status, 503);
  assert.equal(failed.body.code, 'APPROVAL_APPLY_UNRESOLVED');
  assert.equal((await mongoose.connection.collection('contents').findOne({ type: 'pages/privacy' })).data.BODY, '<p>v1</p>');
  assert.equal((await requestDoc(r._id)).status, 'applying');
  const later = new Date(Date.now() + OPERATION_LEASE_MS + 1000);
  const revs = await recoverInterruptedRevisions({ now: later });
  assert.deepEqual(revs.map((x) => x.state), ['abandoned']);
  assert.deepEqual(await recoverInterruptedApprovals({ now: later }), [{ id: r._id, status: 'pending' }]);
  const retry = await approve(r._id, r.proposalFingerprint);
  assert.equal(retry.status, 200);
  const listed = (await call('super', 'GET', '/admin/content/revisions?type=pages/privacy')).body.data;
  assert.equal(listed.length, 1, 'only the completed approval revision is listed');
  assert.equal(listed[0].details.requestId, r._id);
  assert.equal((await mongoose.connection.collection('contents').findOne({ type: 'pages/privacy' })).data.BODY, '<p>v2</p>');
});

test('server restart during a CMS approval, after the content write and before finalisation: recovery commits the revision and approves the request', async () => {
  const r = await newRequest('hr', 'hr.privacy-policy', { BODY: '<p>v3</p>' });
  const op = 'op-cms-landed';
  const past = new Date(Date.now() - 1000);
  await ChangeRequestModel.updateOne({ _id: r._id }, { $set: { status: 'applying', applyOperationId: op, leaseExpiresAt: past } });
  await mongoose.connection.collection('contentrevisions').insertOne({
    contentType: 'pages/privacy', version: 1, data: { ...PRIVACY, BODY: '<p>v3</p>' }, action: 'publish', state: 'pending', operationId: op, leaseExpiresAt: past,
    details: { scope: 'approval', requestId: r._id },
  });
  await mongoose.connection.collection('contents').updateOne({ type: 'pages/privacy' }, { $set: { 'data.BODY': '<p>v3</p>' }, $push: { recentOperationIds: op } });
  assert.deepEqual((await recoverInterruptedRevisions()).map((x) => x.state), ['committed']);
  assert.deepEqual(await recoverInterruptedApprovals(), [{ id: r._id, status: 'approved' }]);
  const listed = (await call('super', 'GET', '/admin/content/revisions?type=pages/privacy')).body.data;
  assert.equal(listed[0].operationId, op, 'approval status and revision history agree');
});

test('RCV-002: a CMS approval interrupted after publishing but before finalisation keeps its evidence, so recovery approves it (never stale)', async (t) => {
  const r = await newRequest('hr', 'hr.privacy-policy', { BODY: '<p>v4</p>' });
  const original = ChangeRequestModel.findOneAndUpdate.bind(ChangeRequestModel);
  t.mock.method(ChangeRequestModel, 'findOneAndUpdate', (filter, ...rest) => {
    if (filter?.status === 'applying' && filter?.applyOperationId) throw new Error('simulated process stop before finalisation');
    return original(filter, ...rest);
  });
  const res = await quiet(() => approve(r._id, r.proposalFingerprint));
  t.mock.restoreAll();
  assert.equal(res.status, 500);
  const interrupted = await requestDoc(r._id);
  assert.equal(interrupted.status, 'applying');
  const content = await mongoose.connection.collection('contents').findOne({ type: 'pages/privacy' });
  assert.equal(content.data.BODY, '<p>v4</p>', 'published before the stop');
  assert.deepEqual(content.recentOperationIds, [interrupted.applyOperationId], 'evidence retained until the request is final');
  await expire(r._id);
  assert.deepEqual(await recoverInterruptedApprovals(), [{ id: r._id, status: 'approved' }]);
  assert.deepEqual((await mongoose.connection.collection('contents').findOne({ type: 'pages/privacy' })).recentOperationIds, [], 'released after finalisation');
});

// --- SET-002 --------------------------------------------------------------------------------------

test('public settings reads during a pending approval do not cause false stale conflicts', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'traffic@example.test');
  const versionBefore = targetVersion('finance.finance-contact-email', (await readTargetState('finance.finance-contact-email')).current);
  const updatedAtBefore = (await settings()).updatedAt;
  for (let i = 0; i < 20; i += 1) assert.equal((await call(null, 'GET', '/public/settings')).status, 200);
  assert.equal((await settings()).updatedAt.getTime(), updatedAtBefore.getTime(), 'SET-002: ordinary public reads do not write');
  const versionAfter = targetVersion('finance.finance-contact-email', (await readTargetState('finance.finance-contact-email')).current);
  assert.equal(versionAfter, versionBefore, 'the approval version ignores updatedAt');
  const res = await approve(r._id, r.proposalFingerprint);
  assert.equal(res.status, 200);
  assert.equal((await settings()).financeContactEmail, 'traffic@example.test');
});
