// Finance donation scheme management through the Super Admin approval
// workflow: permissions, field-level validation, exact-version application,
// failure handling, core administrator behaviour and historical donations.
//
// Test-only harness: the REAL approval, donation admin and public scheme
// routers behind a stub that sets req.user from a fixture. Finance fixtures
// carry the PROPOSED donation-schemes:manage permission, which is not active
// for any account. Throwaway in-memory MongoDB owned by this file. No
// payment, email or external call.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { approvalRequestsRouter } from '../approvals/approvals.routes.js';
import { donationsAdminRouter } from './donations.admin.routes.js';
import { donationSchemesPublicRouter } from './donations.routes.js';
import { DonationSchemeModel } from './donationScheme.model.js';
import { ChangeRequestModel } from '../approvals/changeRequest.model.js';
import { recoverInterruptedApprovals } from '../approvals/approval.service.js';
import { sweepOperationEvidence } from '../../startup/operationRecovery.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const TARGET = 'finance.donation-scheme';
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}-${Math.random().toString(36).slice(2, 7)}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['donations:read', 'donations:write', 'settings:read', 'settings:write']),
  finance: user('finance_admin', ['finance:dashboard', 'donations:read', 'donation-schemes:manage']),
  finance2: user('finance_admin', ['finance:dashboard', 'donation-schemes:manage']),
  financeNoManage: user('finance_admin', ['finance:dashboard', 'donations:read', 'settings:finance:change-request', 'cms:change-request']),
  financeStar: user('finance_admin', ['*']),
  financeWithWrite: user('finance_admin', ['donation-schemes:manage', 'donations:write', 'donations:read']),
  marketing: user('marketing_admin', ['donation-schemes:manage', 'settings:marketing:change-request']),
  hr: user('hr_admin', ['donation-schemes:manage', 'cms:change-request']),
  blog: user('blog_editor', ['donation-schemes:manage']),
  financeSettings: user('finance_admin', ['settings:finance:change-request']),
};
const SECRET = 'confidential-proposed-scheme-text';
const SCHEMES = [
  { slug: 'vidya-danam', name: 'Vidya Danam', description: 'Fund free Sanskrit courses.', note: null, image: { url: '/media/vidya.jpg' }, amountOptions: [1000, 2500], paymentMode: 'razorpay', status: 'active', displayOrder: 0, danamojoProductIds: [7883, 7884] },
  { slug: 'anna-danam', name: 'Anna Danam', description: 'Feed students.', note: 'internal', amountOptions: [500], paymentMode: 'razorpay', status: 'active', displayOrder: 1 },
  { slug: 'old-scheme', name: 'Old Scheme', description: 'Closed.', amountOptions: [100], paymentMode: 'razorpay', status: 'inactive', displayOrder: 2 },
];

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
  app.use('/api/v1/admin/donations', donationsAdminRouter);
  app.use('/api/v1/public', donationSchemesPublicRouter);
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
  await DonationSchemeModel.createIndexes();
  const now = new Date('2026-12-01T00:00:00Z');
  await mongoose.connection.collection('donationschemes').insertMany(SCHEMES.map((s) => ({ ...s, createdAt: now, updatedAt: now })));
});

async function call(who, method, path, body) {
  const headers = who ? { 'x-test-user': who } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
const propose = (who, targetRef, proposedValue, extra = {}) => call(who, 'POST', '/admin/approval-requests', { targetKey: TARGET, targetRef, proposedValue, ...extra });
const approve = (id, fp, who = 'super') => call(who, 'POST', `/admin/approval-requests/${id}/approve`, { proposalFingerprint: fp });
const reject = (id, fp) => call('super', 'POST', `/admin/approval-requests/${id}/reject`, { proposalFingerprint: fp, note: 'Not now' });
const scheme = (slug) => mongoose.connection.collection('donationschemes').findOne({ slug });
const requestDoc = (id) => mongoose.connection.collection('changerequests').findOne({ _id: new mongoose.Types.ObjectId(id) });
const manage = (who = 'finance') => call(who, 'GET', '/admin/donations/schemes/manage');
const quiet = async (fn) => { const o = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = o; } };
const strip = ({ updatedAt: _u, recentOperationIds: _r, ...rest }) => rest;

async function newRequest(slug, value, who = 'finance') {
  const res = await propose(who, slug, value);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

// --- Permissions ---------------------------------------------------------------------------------

test('Finance with donation-schemes:manage sees proposable fields, base versions and active requests only', async () => {
  const res = await manage();
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.proposableFields, ['name', 'description', 'note', 'amountOptions', 'status', 'displayOrder']);
  const items = res.body.data.schemes;
  assert.deepEqual(items.map((s) => s.slug), ['vidya-danam', 'anna-danam', 'old-scheme'], 'inactive schemes are included, in display order');
  for (const item of items) {
    assert.deepEqual(Object.keys(item).sort(), ['activeRequest', 'amountOptions', 'baseVersion', 'description', 'displayOrder', 'name', 'note', 'slug', 'status']);
    assert.match(item.baseVersion, /^[0-9a-f]{64}$/);
    assert.equal(item.activeRequest, null);
  }
  assert.ok(!JSON.stringify(res.body).includes('7883'), 'payment configuration is not part of the Finance view');
  assert.ok(!JSON.stringify(res.body).includes('razorpay'));

  const r = await newRequest('anna-danam', { name: 'Anna Danam Seva' });
  const after = (await manage()).body.data.schemes.find((s) => s.slug === 'anna-danam');
  assert.equal(String(after.activeRequest._id), String(r._id));
  assert.equal(after.activeRequest.status, 'pending');
});

test('the management view and scheme proposals are refused without the exact permission and for every other role', async () => {
  for (const who of ['financeNoManage', 'financeStar', 'marketing', 'hr', 'blog', 'admin', 'super']) {
    assert.equal((await manage(who)).status, 403, `${who} manage view`);
  }
  for (const who of ['financeNoManage', 'financeStar', 'marketing', 'hr', 'blog', 'admin', 'super']) {
    assert.equal((await propose(who, 'vidya-danam', { name: 'X' })).status, 403, `${who} proposal`);
  }
  assert.equal((await call(null, 'GET', '/admin/donations/schemes/manage')).status, 403, 'no session');
  assert.equal(await ChangeRequestModel.countDocuments(), 0);
});

test('department roles can never use the core scheme writes, whatever their session carries; nothing is written', async () => {
  const before = await scheme('vidya-danam');
  for (const who of ['finance', 'financeWithWrite', 'financeStar', 'marketing', 'hr', 'blog']) {
    assert.equal((await call(who, 'PATCH', '/admin/donations/schemes/vidya-danam', { name: 'Direct' })).status, 403, `${who} PATCH`);
    assert.equal((await call(who, 'PATCH', '/admin/donations/schemes/vidya-danam', { danamojoProductIds: [1] })).status, 403, `${who} payment PATCH`);
    assert.equal((await call(who, 'POST', '/admin/donations/schemes', { slug: 'new-one', name: 'N', description: 'D' })).status, 403, `${who} POST`);
  }
  assert.deepEqual(await scheme('vidya-danam'), before);
  assert.equal(await DonationSchemeModel.countDocuments(), SCHEMES.length);
});

test('core administrator scheme CRUD is unchanged, and approval evidence never appears in core, Finance or public responses', async () => {
  const patch = await call('admin', 'PATCH', '/admin/donations/schemes/anna-danam', { name: 'Anna Danam (core)', danamojoProductIds: '11, 12' });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.data.name, 'Anna Danam (core)');
  assert.deepEqual(patch.body.data.danamojoProductIds, [11, 12]);
  const created = await call('super', 'POST', '/admin/donations/schemes', { slug: 'new-scheme', name: 'New', description: 'D' });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.status, 'active');
  assert.equal((await call('admin', 'PATCH', '/admin/donations/schemes/vidya-danam', { status: 'archived' })).status, 422);

  const r = await newRequest('vidya-danam', { name: 'Vidya Danam Seva' });
  assert.equal((await approve(r._id, r.proposalFingerprint)).status, 200);
  // Leave evidence in place to prove it is never served.
  await mongoose.connection.collection('donationschemes').updateOne({ slug: 'vidya-danam' }, { $set: { recentOperationIds: ['left-over'], fenceEpoch: 2 } });
  const core = await call('admin', 'GET', '/admin/donations/schemes');
  const fin = await call('finance', 'GET', '/admin/donations/schemes');
  const pub = await call(null, 'GET', '/public/donation-schemes/vidya-danam');
  for (const body of [core.body, fin.body, pub.body, (await manage()).body]) {
    assert.ok(!/recentOperationIds|fenceEpoch|left-over/.test(JSON.stringify(body)), JSON.stringify(body).slice(0, 120));
  }
  // A core edit after an approval keeps working and keeps the evidence fields intact.
  assert.equal((await call('admin', 'PATCH', '/admin/donations/schemes/vidya-danam', { note: 'core note' })).status, 200);
  assert.deepEqual((await scheme('vidya-danam')).recentOperationIds, ['left-over']);
});

// --- Validation ----------------------------------------------------------------------------------

test('proposals are validated field by field, never echo values and create nothing', async () => {
  const before = await scheme('vidya-danam');
  const cases = [
    ['vidya-danam', { slug: 'renamed' }],
    ['vidya-danam', { paymentMode: 'other' }],
    ['vidya-danam', { danamojoProductIds: [1] }],
    ['vidya-danam', { image: { url: 'https://example.test/x.jpg' } }],
    ['vidya-danam', { name: 'ok', fenceEpoch: 5 }],
    ['vidya-danam', { recentOperationIds: ['x'] }],
    ['vidya-danam', { $set: { slug: 'x' } }],
    ['vidya-danam', { amountOptions: [0] }],
    ['vidya-danam', { amountOptions: [-5] }],
    ['vidya-danam', { amountOptions: [99.5] }],
    ['vidya-danam', { amountOptions: ['1000'] }],
    ['vidya-danam', { amountOptions: [100000000] }],
    ['vidya-danam', { amountOptions: [] }],
    ['vidya-danam', { amountOptions: Array.from({ length: 13 }, (_, i) => i + 1) }],
    ['vidya-danam', { status: 'deleted' }],
    ['vidya-danam', { displayOrder: -1 }],
    ['vidya-danam', { name: '' }],
    ['vidya-danam', { name: `${SECRET}${'x'.repeat(200)}` }],
    ['vidya-danam', { description: `${SECRET}\u0000` }],
    ['vidya-danam', {}],
    ['vidya-danam', `${SECRET}`],
  ];
  for (const [slug, value] of cases) {
    const res = await propose('finance', slug, value);
    assert.equal(res.status, 422, JSON.stringify(value).slice(0, 80));
    assert.ok(!JSON.stringify(res.body).includes(SECRET), 'no proposed value is echoed');
  }
  // Scheme reference: required, must be a slug, must exist.
  assert.equal((await call('finance', 'POST', '/admin/approval-requests', { targetKey: TARGET, proposedValue: { name: 'x' } })).status, 422);
  for (const ref of ['../vidya-danam', 'Vidya-Danam', '', 42, { $ne: null }, ['vidya-danam']]) {
    assert.equal((await propose('finance', ref, { name: 'x' })).status, 422, JSON.stringify(ref));
  }
  const missing = await propose('finance', 'no-such-scheme', { name: 'x' });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'SCHEME_NOT_FOUND');
  // A scheme reference is never accepted for a non-scheme target.
  assert.equal((await call('financeSettings', 'POST', '/admin/approval-requests', { targetKey: 'finance.finance-contact-email', targetRef: 'vidya-danam', proposedValue: 'x@example.test' })).status, 422);
  // Server-owned fields cannot be supplied.
  for (const extra of [{ department: 'marketing' }, { status: 'approved' }, { proposalFingerprint: 'a'.repeat(64) }]) {
    assert.equal((await propose('finance', 'vidya-danam', { name: 'x' }, extra)).status, 422, JSON.stringify(extra));
  }
  assert.equal(await ChangeRequestModel.countDocuments(), 0);
  assert.deepEqual(await scheme('vidya-danam'), before);
});

test('a no-op proposal and a stale client version are refused', async () => {
  const noop = await propose('finance', 'vidya-danam', { name: 'Vidya Danam', status: 'active' });
  assert.equal(noop.status, 422);
  assert.equal(noop.body.code, 'NO_CHANGE');
  const { baseVersion } = (await manage()).body.data.schemes.find((s) => s.slug === 'vidya-danam');
  assert.equal((await call('admin', 'PATCH', '/admin/donations/schemes/vidya-danam', { danamojoProductIds: [9] })).status, 200);
  const stale = await propose('finance', 'vidya-danam', { name: 'New name' }, { baseVersion });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'TARGET_CHANGED');
  const fresh = (await manage()).body.data.schemes.find((s) => s.slug === 'vidya-danam').baseVersion;
  assert.equal((await propose('finance', 'vidya-danam', { name: 'New name' }, { baseVersion: fresh })).status, 201);
});

// --- Approval --------------------------------------------------------------------------------------

test('submit, approve: the reviewed fields are applied exactly once; slug, payment configuration and image are untouched', async () => {
  const before = await scheme('vidya-danam');
  const r = await newRequest('vidya-danam', { name: '  Vidya Danam Seva ', amountOptions: [1500, 3000], status: 'inactive', note: 'Seasonal' });
  assert.equal(r.status, 'pending');
  assert.equal(r.targetRef, 'vidya-danam');
  assert.equal(r.department, 'finance');
  assert.deepEqual(r.proposedValue, { name: 'Vidya Danam Seva', amountOptions: [1500, 3000], status: 'inactive', note: 'Seasonal' });
  assert.deepEqual(await scheme('vidya-danam'), before, 'nothing is applied on submission');

  const review = await call('super', 'GET', `/admin/approval-requests/${r._id}`);
  assert.equal(review.status, 200);
  assert.equal(review.body.data.isCurrent, true);
  assert.equal(review.body.data.currentValue.slug, 'vidya-danam');
  assert.equal(review.body.data.currentValue.name, 'Vidya Danam');
  assert.deepEqual(review.body.data.currentValue.danamojoProductIds, [7883, 7884], 'the reviewer sees the payment context');
  const financeView = await call('finance', 'GET', `/admin/approval-requests/${r._id}`);
  assert.equal(financeView.status, 200);
  assert.equal(financeView.body.data.currentValue, undefined, 'only reviewers get the current scheme state');

  assert.equal((await approve(r._id, r.proposalFingerprint, 'finance')).status, 403, 'Finance never approves');
  assert.equal((await approve(r._id, r.proposalFingerprint, 'admin')).status, 403, 'Admin never approves');
  const res = await approve(r._id, r.proposalFingerprint);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'approved');

  const after = await scheme('vidya-danam');
  assert.equal(after.name, 'Vidya Danam Seva');
  assert.deepEqual(after.amountOptions, [1500, 3000]);
  assert.equal(after.status, 'inactive');
  assert.equal(after.note, 'Seasonal');
  for (const field of ['_id', 'slug', 'paymentMode', 'danamojoProductIds', 'image', 'description', 'displayOrder', 'createdAt']) {
    assert.deepEqual(after[field], before[field], `${field} untouched`);
  }
  assert.ok(after.updatedAt > before.updatedAt);
  assert.deepEqual(after.recentOperationIds || [], [], 'evidence is released once the request is final');

  const replay = await approve(r._id, r.proposalFingerprint);
  assert.equal(replay.status, 409);
  assert.equal((await scheme('vidya-danam')).name, 'Vidya Danam Seva');
  // Other schemes are untouched; the public list follows the approved status.
  assert.deepEqual(strip(await scheme('anna-danam')), strip({ ...SCHEMES[1], _id: (await scheme('anna-danam'))._id, createdAt: new Date('2026-12-01T00:00:00Z') }));
  const pub = await call(null, 'GET', '/public/donation-schemes');
  assert.deepEqual(pub.body.data.map((s) => s.slug), ['anna-danam'], 'the deactivated scheme leaves the public list');

  const audits = await AuditLogModel.find({ targetType: 'ChangeRequest' }).lean();
  assert.deepEqual(audits.map((a) => a.action).sort(), ['approval.applied', 'approval.approved', 'approval.requested']);
  const requested = audits.find((a) => a.action === 'approval.requested');
  assert.equal(requested.details.targetRef, 'vidya-danam');
  assert.deepEqual(requested.details.proposedFields, ['amountOptions', 'name', 'note', 'status']);
  assert.ok(!JSON.stringify(audits).includes('Vidya Danam Seva'), 'audit entries never carry proposed values');
});

test('a rejected or cancelled request writes nothing to the scheme', async () => {
  const before = await scheme('anna-danam');
  const r = await newRequest('anna-danam', { description: 'Changed text' });
  assert.equal((await reject(r._id, r.proposalFingerprint)).status, 200);
  assert.equal((await requestDoc(r._id)).status, 'rejected');
  assert.equal((await approve(r._id, r.proposalFingerprint)).status, 409, 'a rejected request can never be applied');
  const c = await newRequest('anna-danam', { description: 'Other text' });
  assert.equal((await call('finance2', 'POST', `/admin/approval-requests/${c._id}/cancel`, {})).status, 403, 'only the requester cancels');
  assert.equal((await call('finance', 'POST', `/admin/approval-requests/${c._id}/cancel`, {})).status, 200);
  assert.deepEqual(await scheme('anna-danam'), before);
});

test('a direct core edit after submission makes the approval stale; the core value is kept', async () => {
  const r = await newRequest('vidya-danam', { name: 'Finance name' });
  assert.equal((await call('admin', 'PATCH', '/admin/donations/schemes/vidya-danam', { danamojoProductIds: [1, 2, 3] })).status, 200);
  const review = await call('super', 'GET', `/admin/approval-requests/${r._id}`);
  assert.equal(review.body.data.isCurrent, false, 'the reviewer is warned');
  const res = await approve(r._id, r.proposalFingerprint);
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'APPROVAL_STALE');
  assert.equal((await requestDoc(r._id)).status, 'stale');
  const after = await scheme('vidya-danam');
  assert.equal(after.name, 'Vidya Danam');
  assert.deepEqual(after.danamojoProductIds, [1, 2, 3]);
  assert.equal(after.recentOperationIds, undefined, 'no evidence was written');

  // Same for a change to a proposable field by the core screen.
  const r2 = await newRequest('anna-danam', { displayOrder: 5 });
  assert.equal((await call('admin', 'PATCH', '/admin/donations/schemes/anna-danam', { name: 'Core rename' })).status, 200);
  assert.equal((await approve(r2._id, r2.proposalFingerprint)).status, 409);
  assert.equal((await scheme('anna-danam')).displayOrder, 1);
});

test('one active request per scheme; requests for different schemes are independent', async () => {
  const a = await newRequest('vidya-danam', { name: 'A' });
  const dup = await propose('finance2', 'vidya-danam', { name: 'B' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, 'PENDING_REQUEST_EXISTS');
  const b = await newRequest('anna-danam', { name: 'B' });
  assert.equal((await approve(b._id, b.proposalFingerprint)).status, 200);
  assert.equal((await approve(a._id, a.proposalFingerprint)).status, 200);
  assert.equal((await scheme('vidya-danam')).name, 'A');
  assert.equal((await scheme('anna-danam')).name, 'B');
  // Once final, a new request for the same scheme is accepted.
  assert.equal((await propose('finance', 'vidya-danam', { name: 'C' })).status, 201);
  // Department listing is scoped to targets the permission covers.
  const list = await call('finance', 'GET', `/admin/approval-requests?targetKey=${TARGET}&targetRef=anna-danam`);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data.map((x) => x.targetRef), ['anna-danam']);
  assert.equal((await call('financeNoManage', 'GET', '/admin/approval-requests')).body.meta.total, 0, 'scheme requests are not visible without the permission');
  assert.equal((await call('finance', 'GET', '/admin/approval-requests?targetRef=..%2Fx')).status, 422);
});

test('an error after the approved write landed is settled from the attempt\'s own evidence: applied exactly once', async (t) => {
  const r = await newRequest('vidya-danam', { displayOrder: 7 });
  const collection = DonationSchemeModel.collection;
  const original = collection.updateOne.bind(collection);
  let failed = false;
  t.mock.method(collection, 'updateOne', async (...args) => {
    const result = await original(...args);
    if (!failed) { failed = true; throw new Error('simulated lost acknowledgement'); }
    return result;
  });
  const res = await approve(r._id, r.proposalFingerprint);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'approved');
  assert.equal((await scheme('vidya-danam')).displayOrder, 7);
});

test('an error before the write is fenced: nothing changes, the request is pending again and a later approval applies once', async (t) => {
  const r = await newRequest('vidya-danam', { displayOrder: 8 });
  const collection = DonationSchemeModel.collection;
  const original = collection.updateOne.bind(collection);
  let failed = false;
  const mock = t.mock.method(collection, 'updateOne', async (filter, update, ...rest) => {
    if (!failed && update?.$set?.displayOrder === 8) { failed = true; throw new Error('simulated write failure'); }
    return original(filter, update, ...rest);
  });
  const res = await approve(r._id, r.proposalFingerprint);
  assert.equal(res.status, 503);
  assert.equal(res.body.code, 'APPROVAL_APPLY_FAILED');
  const doc = await requestDoc(r._id);
  assert.equal(doc.status, 'pending');
  assert.equal(doc.priorOperationIds.length, 1);
  const fenced = await scheme('vidya-danam');
  assert.equal(fenced.displayOrder, 0);
  assert.equal(fenced.fenceEpoch, 1, 'the failed attempt was fenced');
  mock.mock.restore();
  const retry = await approve(r._id, r.proposalFingerprint);
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal((await scheme('vidya-danam')).displayOrder, 8);
});

test('an interrupted application is recovered from durable evidence, and leftover evidence is swept', async () => {
  const r = await newRequest('anna-danam', { status: 'inactive' });
  // Simulate a claim whose process stopped before writing: lease expired.
  await ChangeRequestModel.updateOne(
    { _id: r._id },
    { $set: { status: 'applying', applyOperationId: 'op-interrupted', targetFenceEpoch: 0, leaseExpiresAt: new Date(Date.now() - 1000), reviewedBy: USERS.super.id } }
  );
  const outcomes = await quiet(() => recoverInterruptedApprovals());
  assert.deepEqual(outcomes, [{ id: String(r._id), status: 'pending' }]);
  assert.equal((await scheme('anna-danam')).status, 'active', 'recovery never writes the change');
  assert.equal((await scheme('anna-danam')).fenceEpoch, 1, 'the interrupted attempt can never land later');

  await mongoose.connection.collection('donationschemes').updateOne({ slug: 'old-scheme' }, { $set: { recentOperationIds: ['orphan-op'] } });
  const swept = await sweepOperationEvidence();
  assert.ok(swept.removed >= 1);
  assert.deepEqual((await scheme('old-scheme')).recentOperationIds, []);
  // Evidence still referenced by an active request is kept.
  await mongoose.connection.collection('donationschemes').updateOne({ slug: 'anna-danam' }, { $set: { recentOperationIds: ['op-interrupted'] } });
  await sweepOperationEvidence();
  assert.deepEqual((await scheme('anna-danam')).recentOperationIds, ['op-interrupted']);
});

// --- Historical donations ------------------------------------------------------------------------

test('historical donations and their scheme references are untouched by approved scheme changes', async () => {
  const vidya = await scheme('vidya-danam');
  await mongoose.connection.collection('donations').insertMany([
    { donor: { name: 'A', email: 'a@example.test' }, schemeId: vidya._id, schemeSlug: 'vidya-danam', amount: 1000, currency: 'INR', status: 'paid_verified', createdAt: new Date('2026-01-01') },
    { donor: { name: 'B', email: 'b@example.test' }, schemeId: vidya._id, schemeSlug: 'vidya-danam', amount: 2500, currency: 'INR', status: 'receipt_sent', receipt: { status: 'sent', receiptNo: 'R-1' }, createdAt: new Date('2026-02-01') },
  ]);
  const donationsBefore = await mongoose.connection.collection('donations').find({}).sort({ _id: 1 }).toArray();
  const r = await newRequest('vidya-danam', { name: 'Renamed', status: 'inactive', amountOptions: [5000] });
  assert.equal((await approve(r._id, r.proposalFingerprint)).status, 200);
  assert.deepEqual(await mongoose.connection.collection('donations').find({}).sort({ _id: 1 }).toArray(), donationsBefore);
  const after = await scheme('vidya-danam');
  assert.equal(after.slug, 'vidya-danam');
  assert.equal(String(after._id), String(vidya._id), 'the scheme keeps its identity, so schemeId and schemeSlug still resolve');
  assert.equal(await DonationSchemeModel.countDocuments(), SCHEMES.length, 'nothing is created or deleted');
});
