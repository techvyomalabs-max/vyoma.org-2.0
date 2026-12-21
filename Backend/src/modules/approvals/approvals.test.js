// Backend approval workflow: lifecycle, authorisation, exact-version
// protection, concurrency, failure handling, recovery and audit.
//
// Test-only harness: the REAL approval, settings, content admin and public
// routers behind a stub that sets req.user from a fixture (proposed
// change-request permissions are exercised without approval or activation;
// the production cap is verified in approvals.cap.test.js). Throwaway
// in-memory MongoDB owned by this file. No email or external notification.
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
import { APPROVAL_TARGETS } from './approvalTargets.js';
import { recoverInterruptedApprovals, APPROVAL_LEASE_MS } from './approval.service.js';
import { CHANGE_CONTROLLED_RESOURCES } from '../auth/departmentScopes.js';
import { ContentModel } from '../content/content.model.js';
import { ContentRevisionModel } from '../content/contentRevision.model.js';
import { SiteSettingsModel } from '../settings/setting.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { clearPublicContentCacheForTests } from '../content/publicContentCache.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const ADMIN_PERMISSIONS = [
  'content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write',
  'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write',
];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}-${Math.random().toString(36).slice(2, 7)}@example.test`, roleKey, permissions });
const FINANCE = ['finance:dashboard', 'settings:finance:read', 'settings:finance:change-request', 'cms:change-request', 'cms:finance:edit', 'cms:finance:publish'];
const USERS = {
  super: user('super_admin', ['*']),
  super2: user('super_admin', ['*']),
  admin: user('admin', ADMIN_PERMISSIONS),
  finance: user('finance_admin', FINANCE),
  finance2: user('finance_admin', FINANCE),
  financeSettingsOnly: user('finance_admin', ['settings:finance:change-request']),
  marketing: user('marketing_admin', ['settings:marketing:read', 'settings:marketing:write', 'settings:marketing:change-request', 'cms:marketing:edit']),
  hr: user('hr_admin', ['cms:change-request', 'cms:hr:edit', 'cms:hr:publish']),
  hrNoChangeRequest: user('hr_admin', ['cms:hr:edit']),
  hrWithStar: user('hr_admin', ['*']),
  blog: user('blog_editor', ['blog:dashboard']),
};
const SECRET_EMAIL = 'confidential-new-inbox@example.test';
const SETTINGS = {
  contactInboxEmail: 'inbox@example.test',
  socialLinks: { linkedin: 'https://www.linkedin.com/company/vyoma', x: null, youtube: null, instagram: null, facebook: null },
  donationBankDetails: { indiaAccountName: 'Account', indiaBankName: 'Bank', fcraAccountName: 'FCRA Account', fcraBankName: 'FCRA Bank' },
  financeContactEmail: 'finance@example.test',
  maintenanceMode: false,
};
const PAGES = {
  'pages/donate': { BANK_TRANSFER: { heading: 'Direct bank transfer', foreignNote: 'Old note' }, HERO: { title: 'Give' }, SEO: { title: 'Donate' } },
  'pages/privacy': { TITLE: 'Privacy Policy', BODY: '<p>v1</p>', EFFECTIVE_DATE: '2025-01-01', SEO: { title: 'Privacy' } },
  'pages/terms': { TITLE: 'Terms', BODY: '<p>t1</p>', EFFECTIVE_DATE: '2025-01-01', SEO: { title: 'Terms' } },
  'pages/join-us': { VOLUNTEER_APPLY_URL: null, CAREER_ROLES: ['role-1'], CSR_PROJECTS: ['csr'], SEO: {} },
};

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json({ limit: '5mb' })); // same limit as app.js
  app.use((req, _res, next) => {
    const key = req.get('x-test-user');
    if (key) req.user = USERS[key];
    next();
  });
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

async function reset() {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await ChangeRequestModel.createIndexes();
  await ContentModel.createIndexes();
  clearPublicContentCacheForTests();
  await mongoose.connection.collection('sitesettings').insertOne({ ...SETTINGS, createdAt: new Date(), updatedAt: new Date() });
  for (const [type, data] of Object.entries(PAGES)) await ContentModel.create({ type, data, draftData: null, status: 'published' });
  await ContentRevisionModel.create({ contentType: 'pages/privacy', version: 1, data: PAGES['pages/privacy'], action: 'publish' });
}
beforeEach(reset);

async function call(who, method, path, body) {
  const headers = who ? { 'x-test-user': who } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
const create = (who, targetKey, proposedValue, extra = {}) => call(who, 'POST', '/admin/approval-requests', { targetKey, proposedValue, ...extra });
const approve = (who, id, fp) => call(who, 'POST', `/admin/approval-requests/${id}/approve`, { proposalFingerprint: fp });
const reject = (who, id, fp, note) => call(who, 'POST', `/admin/approval-requests/${id}/reject`, { proposalFingerprint: fp, ...(note ? { note } : {}) });
const cancel = (who, id) => call(who, 'POST', `/admin/approval-requests/${id}/cancel`, {});
const settings = async () => mongoose.connection.collection('sitesettings').findOne({});
const page = (type) => mongoose.connection.collection('contents').findOne({ type });
const requestDoc = (id) => mongoose.connection.collection('changerequests').findOne({ _id: new mongoose.Types.ObjectId(id) });

async function newRequest(who, targetKey, value) {
  const res = await create(who, targetKey, value);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

// --- Targets ----------------------------------------------------------------------------------

test('approval targets cover every change-controlled resource exactly once, with the approved departments', () => {
  const covered = Object.values(APPROVAL_TARGETS).flatMap((t) => t.resources);
  assert.deepEqual([...covered].sort(), CHANGE_CONTROLLED_RESOURCES.map((r) => r.id).sort());
  assert.equal(new Set(covered).size, covered.length);
  assert.deepEqual(Object.entries(APPROVAL_TARGETS).map(([k, t]) => `${t.department}:${k}`).sort(), [
    'finance:finance.bank-transfer-section', 'finance:finance.donation-bank-details', 'finance:finance.donation-scheme', 'finance:finance.finance-contact-email',
    'hr:hr.privacy-policy', 'hr:hr.terms-and-conditions', 'hr:hr.volunteer-apply-url', 'marketing:marketing.contact-inbox-email',
  ]);
  assert.ok(!covered.some((id) => /CSR|OTHER_WAYS|HERO|IMPACT|SOCIAL_IMPACT/.test(id)), 'no CSR or proposed-inactive section is a target');
});

// --- Creation and authorisation -------------------------------------------------------------------

test('a department creates a request for its own target; the server fixes requester, department, version and fingerprint', async () => {
  const res = await create('finance', 'finance.donation-bank-details', { indiaBankName: 'New Bank' });
  assert.equal(res.status, 201);
  const r = res.body.data;
  assert.equal(r.status, 'pending');
  assert.equal(r.department, 'finance');
  assert.equal(r.requestedByEmail, USERS.finance.email);
  assert.match(r.proposalFingerprint, /^[0-9a-f]{64}$/);
  assert.match(r.baseVersion, /^[0-9a-f]{64}$/);
  assert.deepEqual(await settings().then((s) => s.donationBankDetails), SETTINGS.donationBankDetails, 'nothing applied on creation');
});

test('unauthorised targets, roles and manipulated fields are refused', async () => {
  const cases = [
    ['finance', 'marketing.contact-inbox-email', 'x@example.test', 403],
    ['hr', 'finance.donation-bank-details', { indiaBankName: 'x' }, 403],
    ['marketing', 'hr.privacy-policy', { BODY: '<p>x</p>' }, 403],
    ['finance', 'unknown.target', 'x', 403],
    ['finance', '__proto__', 'x', 403],
    ['financeSettingsOnly', 'finance.bank-transfer-section', { BANK_TRANSFER: { heading: 'x' } }, 403],
    ['hrNoChangeRequest', 'hr.privacy-policy', { BODY: '<p>x</p>' }, 403],
    ['hrWithStar', 'hr.privacy-policy', { BODY: '<p>x</p>' }, 403],
    ['blog', 'hr.privacy-policy', { BODY: '<p>x</p>' }, 403],
    ['admin', 'finance.finance-contact-email', 'x@example.test', 403],
    ['super', 'finance.finance-contact-email', 'x@example.test', 403],
  ];
  for (const [who, targetKey, value, status] of cases) {
    assert.equal((await create(who, targetKey, value)).status, status, `${who} ${targetKey}`);
  }
  for (const extra of [{ requestedBy: USERS.super.id }, { department: 'marketing' }, { status: 'approved' }, { proposalFingerprint: 'a'.repeat(64) }, { requestedByEmail: 'x@example.test' }]) {
    assert.equal((await create('finance', 'finance.finance-contact-email', 'n@example.test', extra)).status, 422, JSON.stringify(extra));
  }
  assert.equal((await call('finance', 'POST', '/admin/approval-requests?department=hr', { targetKey: 'finance.finance-contact-email', proposedValue: 'n@example.test' })).status, 422);
  assert.equal(await ChangeRequestModel.countDocuments(), 0);
});

test('proposals are validated (without echoing values) and no-op proposals are refused', async () => {
  for (const [who, targetKey, value] of [
    ['finance', 'finance.finance-contact-email', `not-an-email ${SECRET_EMAIL}`],
    ['finance', 'finance.donation-bank-details', { swiftCode: 'ABCD' }],
    ['finance', 'finance.donation-bank-details', {}],
    ['finance', 'finance.bank-transfer-section', { BANK_TRANSFER: { heading: 'x', accountNumber: '123' } }],
    ['finance', 'finance.bank-transfer-section', { HERO: { title: 'x' } }],
    ['hr', 'hr.volunteer-apply-url', { VOLUNTEER_APPLY_URL: 'javascript:alert(1)' }],
    ['hr', 'hr.volunteer-apply-url', { VOLUNTEER_APPLY_URL: 'http://forms.example/x' }],
    ['hr', 'hr.privacy-policy', { SEO: { title: 'x' } }],
    ['hr', 'hr.privacy-policy', { BODY: 42 }],
    ['marketing', 'marketing.contact-inbox-email', { $ne: null }],
    ['finance', 'finance.bank-transfer-section', { BANK_TRANSFER: { heading: 'x'.repeat(300 * 1024) } }],
  ]) {
    const res = await create(who, targetKey, value);
    assert.equal(res.status, 422, `${targetKey} ${JSON.stringify(value).slice(0, 60)}`);
    assert.ok(!JSON.stringify(res.body).includes(SECRET_EMAIL));
  }
  const noop = await create('finance', 'finance.finance-contact-email', SETTINGS.financeContactEmail);
  assert.equal(noop.status, 422);
  assert.equal(noop.body.code, 'NO_CHANGE');
});

test('only one active request per target; a new one is allowed after it is settled', async () => {
  const first = await newRequest('finance', 'finance.finance-contact-email', 'a@example.test');
  const dup = await create('finance2', 'finance.finance-contact-email', 'b@example.test');
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, 'PENDING_REQUEST_EXISTS');
  assert.equal((await cancel('finance', first._id)).status, 200);
  assert.equal((await create('finance2', 'finance.finance-contact-email', 'b@example.test')).status, 201);
});

// --- Listing and reading isolation -------------------------------------------------------------------

test('departments see only their department\'s requests for targets their permissions cover; out-of-scope ids are indistinguishable from missing', async () => {
  const bank = await newRequest('finance', 'finance.donation-bank-details', { indiaBankName: 'X' });
  const section = await newRequest('finance', 'finance.bank-transfer-section', { BANK_TRANSFER: { heading: 'New heading' } });
  const inbox = await newRequest('marketing', 'marketing.contact-inbox-email', SECRET_EMAIL);
  const legal = await newRequest('hr', 'hr.privacy-policy', { BODY: '<p>v2</p>' });
  const ids = (res) => res.body.data.map((r) => r._id).sort();
  assert.deepEqual(ids(await call('finance2', 'GET', '/admin/approval-requests')), [bank._id, section._id].sort(), 'department colleagues see department requests');
  assert.deepEqual(ids(await call('financeSettingsOnly', 'GET', '/admin/approval-requests')), [bank._id], 'scope follows permissions');
  assert.deepEqual(ids(await call('marketing', 'GET', '/admin/approval-requests')), [inbox._id]);
  assert.deepEqual(ids(await call('hr', 'GET', '/admin/approval-requests')), [legal._id]);
  assert.equal((await call('super', 'GET', '/admin/approval-requests')).body.meta.total, 4);
  assert.equal((await call('marketing', 'GET', '/admin/approval-requests?limit=1')).body.meta.total, 1, 'count after scope');
  const missing = await call('hr', 'GET', `/admin/approval-requests/${new mongoose.Types.ObjectId()}`);
  for (const id of [bank._id, inbox._id, 'not-an-id']) {
    const res = await call('hr', 'GET', `/admin/approval-requests/${id}`);
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, missing.body);
  }
  const hrList = JSON.stringify(await call('hr', 'GET', '/admin/approval-requests'));
  assert.ok(!hrList.includes(SECRET_EMAIL), 'other departments\' proposals never leak');
  // The department filter only narrows within the caller's own scope.
  assert.equal((await call('marketing', 'GET', '/admin/approval-requests?department=finance')).body.meta.total, 0, 'cannot widen scope');
  assert.deepEqual(ids(await call('super', 'GET', '/admin/approval-requests?department=finance')), [bank._id, section._id].sort());
  assert.equal((await call('super', 'GET', '/admin/approval-requests?department=hr')).body.meta.total, 1);
  for (const query of ['?status[$ne]=x', '?department=sales', '?department[$ne]=hr', '?department=hr&department=finance', '?status=done', '?targetKey=x', '?status=pending&status=approved']) {
    assert.equal((await call('marketing', 'GET', `/admin/approval-requests${query}`)).status, 422, query);
  }
});

test('Admin, the Blog Editor and departments without change-request permission cannot list, read or decide requests', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'n@example.test');
  for (const who of ['admin', 'blog', 'hrNoChangeRequest', 'hrWithStar']) {
    assert.equal((await call(who, 'GET', '/admin/approval-requests')).status, 403, who);
    assert.equal((await call(who, 'GET', `/admin/approval-requests/${r._id}`)).status, 403, who);
  }
  for (const who of ['admin', 'finance', 'finance2', 'marketing', 'hrWithStar']) {
    assert.equal((await approve(who, r._id, r.proposalFingerprint)).status, 403, `${who} approve`);
    assert.equal((await reject(who, r._id, r.proposalFingerprint)).status, 403, `${who} reject`);
  }
  assert.equal((await requestDoc(r._id)).status, 'pending');
});

test('reviewers see the current target value and whether the request is still current', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'n@example.test');
  const detail = await call('super', 'GET', `/admin/approval-requests/${r._id}`);
  assert.equal(detail.body.data.isCurrent, true);
  assert.equal(detail.body.data.currentValue, SETTINGS.financeContactEmail);
  await call('admin', 'PUT', '/admin/settings', { financeContactEmail: 'changed@example.test' });
  assert.equal((await call('super', 'GET', `/admin/approval-requests/${r._id}`)).body.data.isCurrent, false);
  assert.equal((await call('finance', 'GET', `/admin/approval-requests/${r._id}`)).body.data.currentValue, undefined, 'review data is for reviewers only');
});

// --- Approval, rejection and lifecycle ------------------------------------------------------------------

test('Super Admin approval applies only the reviewed bank detail fields and records the outcome', async () => {
  const r = await newRequest('finance', 'finance.donation-bank-details', { indiaBankName: 'New Bank', fcraBankName: 'New FCRA Bank' });
  const res = await approve('super', r._id, r.proposalFingerprint);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.status, 'approved');
  const s = await settings();
  assert.deepEqual(s.donationBankDetails, { ...SETTINGS.donationBankDetails, indiaBankName: 'New Bank', fcraBankName: 'New FCRA Bank' });
  for (const key of ['contactInboxEmail', 'financeContactEmail', 'maintenanceMode', 'socialLinks']) assert.deepEqual(s[key], SETTINGS[key], key);
  const pub = await call(null, 'GET', '/public/settings');
  assert.equal(pub.body.data.donationBankDetails.indiaBankName, 'New Bank');
  assert.equal((await requestDoc(r._id)).activeTargetKey, undefined);
});

test('finance contact email and contact inbox changes take effect only through Super Admin approval', async () => {
  assert.equal((await call('finance', 'PUT', '/admin/settings', { financeContactEmail: 'direct@example.test' })).status, 403);
  assert.equal((await call('marketing', 'PUT', '/admin/settings', { contactInboxEmail: 'direct@example.test' })).status, 403);
  const fin = await newRequest('finance', 'finance.finance-contact-email', 'new-finance@example.test');
  const inbox = await newRequest('marketing', 'marketing.contact-inbox-email', SECRET_EMAIL);
  assert.equal((await settings()).contactInboxEmail, SETTINGS.contactInboxEmail, 'pending requests change nothing');
  assert.equal((await approve('super', fin._id, fin.proposalFingerprint)).status, 200);
  assert.equal((await approve('super2', inbox._id, inbox.proposalFingerprint)).status, 200);
  const s = await settings();
  assert.equal(s.financeContactEmail, 'new-finance@example.test');
  assert.equal(s.contactInboxEmail, SECRET_EMAIL);
});

test('rejection changes nothing; self-approval and invalid transitions are refused; final records never change', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'n@example.test');
  const rej = await reject('super', r._id, r.proposalFingerprint, 'Use the shared finance mailbox.');
  assert.equal(rej.status, 200);
  assert.equal(rej.body.data.status, 'rejected');
  assert.equal((await settings()).financeContactEmail, SETTINGS.financeContactEmail);
  const finalDoc = await requestDoc(r._id);
  for (const [label, res] of [
    ['approve rejected', await approve('super', r._id, r.proposalFingerprint)],
    ['reject twice', await reject('super2', r._id, r.proposalFingerprint)],
    ['cancel rejected', await cancel('finance', r._id)],
  ]) {
    assert.equal(res.status, 409, label);
    assert.equal(res.body.code, 'INVALID_TRANSITION', label);
  }
  assert.deepEqual(await requestDoc(r._id), finalDoc, 'final record unchanged');

  // A request whose stored requester is the reviewer cannot be decided by them.
  const own = await ChangeRequestModel.create({ ...(await requestDoc(r._id)), _id: undefined, status: 'pending', activeTargetKey: 'finance.finance-contact-email', requestedBy: USERS.super.id });
  const self = await approve('super', String(own._id), own.proposalFingerprint);
  assert.equal(self.status, 403);
  assert.equal(self.body.code, 'SELF_APPROVAL_FORBIDDEN');
  assert.equal((await reject('super', String(own._id), own.proposalFingerprint)).status, 403);
});

test('approval is bound to the exact reviewed proposal (fingerprint) and fails safely when the target changed', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'n@example.test');
  const wrong = await approve('super', r._id, 'f'.repeat(64));
  assert.equal(wrong.status, 409);
  assert.equal(wrong.body.code, 'FINGERPRINT_MISMATCH');
  assert.equal((await approve('super', r._id, undefined)).status, 422);
  assert.equal((await requestDoc(r._id)).status, 'pending');

  assert.equal((await call('admin', 'PUT', '/admin/settings', { financeContactEmail: 'admin-changed@example.test' })).status, 200);
  const stale = await approve('super', r._id, r.proposalFingerprint);
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'APPROVAL_STALE');
  assert.equal((await requestDoc(r._id)).status, 'stale');
  assert.equal((await settings()).financeContactEmail, 'admin-changed@example.test', 'outdated proposal never applied');
  assert.equal((await create('finance', 'finance.finance-contact-email', 'n@example.test')).status, 201, 'a new request is required and allowed');
});

test('a target change racing with the approval write is detected and the approval becomes stale (no overwrite)', async (t) => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'proposal@example.test');
  const collection = SiteSettingsModel.collection;
  const original = collection.updateOne.bind(collection);
  let raced = false;
  t.mock.method(collection, 'updateOne', async (filter, update, ...rest) => {
    if (!raced) {
      raced = true;
      await original({}, { $set: { financeContactEmail: 'concurrent-admin@example.test' } });
    }
    return original(filter, update, ...rest);
  });
  const res = await approve('super', r._id, r.proposalFingerprint);
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'APPROVAL_STALE');
  assert.equal((await settings()).financeContactEmail, 'concurrent-admin@example.test');
});

test('simultaneous approval and rejection: exactly one decision wins (repeated)', async () => {
  for (let round = 0; round < 8; round += 1) {
    await reset();
    const r = await newRequest('finance', 'finance.finance-contact-email', `r${round}@example.test`);
    const [a, b] = await Promise.all([approve('super', r._id, r.proposalFingerprint), reject('super2', r._id, r.proposalFingerprint)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409], `round ${round}`);
    const finalStatus = (await requestDoc(r._id)).status;
    assert.equal((await settings()).financeContactEmail, finalStatus === 'approved' ? `r${round}@example.test` : SETTINGS.financeContactEmail, `round ${round}`);
  }
});

test('duplicate or replayed approvals apply the change exactly once (repeated, including CMS revisions)', async () => {
  for (let round = 0; round < 8; round += 1) {
    await reset();
    const r = await newRequest('hr', 'hr.privacy-policy', { BODY: `<p>round ${round}</p>` });
    const results = await Promise.all([approve('super', r._id, r.proposalFingerprint), approve('super2', r._id, r.proposalFingerprint)]);
    assert.deepEqual(results.map((x) => x.status).sort(), [200, 409], `round ${round}`);
    assert.equal(await ContentRevisionModel.countDocuments({ contentType: 'pages/privacy' }), 2, `round ${round}: one revision added`);
    assert.equal(await AuditLogModel.countDocuments({ action: 'approval.applied' }), 1, `round ${round}`);
    const replay = await approve('super', r._id, r.proposalFingerprint);
    assert.equal(replay.status, 409);
  }
});

test('a cancelled request can never be approved afterwards; only the requester or a Super Admin may cancel', async () => {
  const r = await newRequest('finance', 'finance.finance-contact-email', 'n@example.test');
  const colleague = await cancel('finance2', r._id);
  assert.equal(colleague.status, 403);
  assert.equal(colleague.body.code, 'NOT_REQUESTER');
  assert.equal((await cancel('finance', r._id)).status, 200);
  const late = await approve('super', r._id, r.proposalFingerprint);
  assert.equal(late.status, 409);
  assert.equal((await settings()).financeContactEmail, SETTINGS.financeContactEmail);
  const r2 = await newRequest('finance', 'finance.finance-contact-email', 'm@example.test');
  assert.equal((await cancel('super', r2._id)).status, 200, 'Super Admin may cancel');
});

test('an application failure changes nothing and returns the request to pending for a retry (CMS and settings)', async (t) => {
  const legal = await newRequest('hr', 'hr.privacy-policy', { BODY: '<p>v2</p>', EFFECTIVE_DATE: '2027-01-01' });
  const beforePage = await page('pages/privacy');
  const revisionsBefore = await ContentRevisionModel.countDocuments({ contentType: 'pages/privacy' });
  const failing = t.mock.method(ContentRevisionModel, 'create', async () => { throw new Error('simulated revision failure'); });
  const originalError = console.error;
  console.error = () => {};
  try {
    const res = await approve('super', legal._id, legal.proposalFingerprint);
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 'APPROVAL_APPLY_FAILED');
  } finally {
    console.error = originalError;
    failing.mock.restore();
  }
  const { revisionCounter: _c1, fenceEpoch, ...afterPage } = await page('pages/privacy');
  const { revisionCounter: _c2, ...beforeRest } = beforePage;
  assert.deepEqual(afterPage, beforeRest, 'no partial update (only the revision counter and the fence may change)');
  assert.equal(await ContentRevisionModel.countDocuments({ contentType: 'pages/privacy' }), revisionsBefore);
  const pendingAgain = await requestDoc(legal._id);
  assert.ok(fenceEpoch >= 1, 'RCV-003/RCV-005: the released attempt is fenced');
  assert.equal(pendingAgain.status, 'pending');
  assert.equal(pendingAgain.failureCount, 1);
  assert.ok(await AuditLogModel.exists({ action: 'approval.apply_failed' }));
  assert.equal((await approve('super', legal._id, legal.proposalFingerprint)).status, 200, 'retry succeeds');

  const setting = await newRequest('finance', 'finance.finance-contact-email', 'n@example.test');
  const failingSettings = t.mock.method(SiteSettingsModel.collection, 'updateOne', async () => { throw new Error('simulated settings failure'); });
  console.error = () => {};
  try {
    // Every settings write fails, including the fence (RCV-003), so the
    // outcome cannot be confirmed: the attempt stays leased for recovery.
    const failed = await approve('super', setting._id, setting.proposalFingerprint);
    assert.equal(failed.status, 503);
    assert.equal(failed.body.code, 'APPROVAL_APPLY_UNRESOLVED');
  } finally {
    console.error = originalError;
    failingSettings.mock.restore();
  }
  assert.equal((await settings()).financeContactEmail, SETTINGS.financeContactEmail);
  assert.equal((await requestDoc(setting._id)).status, 'applying');
  const later = new Date(Date.now() + APPROVAL_LEASE_MS + 1000);
  assert.deepEqual(await recoverInterruptedApprovals({ now: later }), [{ id: String(setting._id), status: 'pending' }]);
  assert.equal((await requestDoc(setting._id)).status, 'pending', 'recovery fences the attempt and makes the request retryable');
});

// --- CMS targets -------------------------------------------------------------------------------------

test('legal approval publishes only the reviewed legal sections, never unrelated pending changes', async () => {
  await call('admin', 'PUT', '/admin/content', { type: 'pages/privacy', data: { ...PAGES['pages/privacy'], SEO: { title: 'pending admin SEO' } } });
  const r = await newRequest('hr', 'hr.privacy-policy', { BODY: '<p>v2 <script>alert(1)</script></p>', EFFECTIVE_DATE: '2027-01-01' });
  assert.ok(!r.proposedValue.BODY.includes('<script>'), 'legal body sanitised at submission');
  assert.equal((await approve('super', r._id, r.proposalFingerprint)).status, 200);
  const doc = await page('pages/privacy');
  assert.equal(doc.data.BODY, r.proposedValue.BODY);
  assert.equal(doc.data.EFFECTIVE_DATE, '2027-01-01');
  assert.deepEqual(doc.data.SEO, { title: 'Privacy' }, 'unrelated pending SEO change not published');
  assert.deepEqual(doc.draftData.SEO, { title: 'pending admin SEO' }, 'unrelated pending change still pending');
  assert.equal(doc.draftData.BODY, r.proposedValue.BODY, 'draft carries the approved section');
  assert.equal(doc.status, 'published');
  const revs = await ContentRevisionModel.find({ contentType: 'pages/privacy' }).sort({ version: 1 }).lean();
  assert.deepEqual(revs.map((x) => x.version), [1, 2], 'existing history kept, one new revision');
  assert.deepEqual(revs[1].data, doc.data);
  assert.equal(revs[1].details.scope, 'approval');
  const pub = await call(null, 'GET', '/public/pages/privacy');
  assert.equal(pub.body.data.BODY, r.proposedValue.BODY, 'public cache invalidated');
  const terms = await newRequest('hr', 'hr.terms-and-conditions', { TITLE: 'Terms and Conditions' });
  assert.equal((await approve('super', terms._id, terms.proposalFingerprint)).status, 200);
  assert.equal((await page('pages/terms')).data.TITLE, 'Terms and Conditions');
});

test('BANK_TRANSFER and volunteer URL approvals change only their section; other sections and pending department drafts are preserved', async () => {
  await mongoose.connection.collection('contents').updateOne(
    { type: 'pages/join-us' },
    { $set: { draftData: { ...PAGES['pages/join-us'], CAREER_ROLES: ['hr pending'] }, draftSectionMeta: { CAREER_ROLES: { department: 'hr', updatedAt: new Date() } } } }
  );
  const url = await newRequest('hr', 'hr.volunteer-apply-url', { VOLUNTEER_APPLY_URL: 'https://forms.example.org/volunteer' });
  assert.equal((await approve('super', url._id, url.proposalFingerprint)).status, 200);
  const joinUs = await page('pages/join-us');
  assert.equal(joinUs.data.VOLUNTEER_APPLY_URL, 'https://forms.example.org/volunteer');
  assert.deepEqual(joinUs.data.CAREER_ROLES, ['role-1']);
  assert.deepEqual(joinUs.draftData.CAREER_ROLES, ['hr pending']);
  assert.deepEqual(Object.keys(joinUs.draftSectionMeta), ['CAREER_ROLES']);

  const bank = await newRequest('finance', 'finance.bank-transfer-section', { BANK_TRANSFER: { heading: 'Bank transfer', foreignNote: 'New note' } });
  assert.equal((await approve('super', bank._id, bank.proposalFingerprint)).status, 200);
  const donate = await page('pages/donate');
  assert.deepEqual(donate.data.BANK_TRANSFER, { heading: 'Bank transfer', foreignNote: 'New note' });
  assert.deepEqual(donate.data.HERO, PAGES['pages/donate'].HERO);
  assert.deepEqual((await settings()).donationBankDetails, SETTINGS.donationBankDetails, 'CMS section approval never touches settings bank details');
});

test('departments still cannot change approval-controlled CMS sections or settings directly', async () => {
  const token = (await call('finance', 'GET', '/admin/content?type=pages/donate')).body.data.baseRevision;
  const res = await call('finance', 'PUT', '/admin/content', { type: 'pages/donate', data: { BANK_TRANSFER: { heading: 'direct' } }, baseRevision: token });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'APPROVAL_REQUIRED');
  assert.equal((await call('finance', 'PUT', '/admin/settings', { donationBankDetails: { indiaBankName: 'direct' } })).body.code, 'APPROVAL_REQUIRED');
});

// --- Recovery ----------------------------------------------------------------------------------------------

test('interrupted applications are settled only from durable evidence, never from value equality (APR-001)', async () => {
  const expired = new Date(Date.now() - 60 * 1000);
  const interrupt = (id, opId) => ChangeRequestModel.updateOne({ _id: id }, { $set: { status: 'applying', applyOperationId: opId, leaseExpiresAt: expired, applyStartedAt: expired } });

  // Not applied, target unchanged -> pending again; the attempt id is kept as evidence to check later.
  const notApplied = await newRequest('finance', 'finance.finance-contact-email', 'a@example.test');
  await interrupt(notApplied._id, 'op-not-applied');
  assert.deepEqual(await recoverInterruptedApprovals(), [{ id: notApplied._id, status: 'pending' }]);
  const afterPending = await requestDoc(notApplied._id);
  assert.deepEqual(afterPending.priorOperationIds, ['op-not-applied']);
  assert.equal(afterPending.applyOperationId, undefined);
  await cancel('finance', notApplied._id);

  // Applied by this attempt (evidence on the target) -> approved, never re-applied.
  const applied = await newRequest('finance', 'finance.finance-contact-email', 'b@example.test');
  await interrupt(applied._id, 'op-applied');
  await mongoose.connection.collection('sitesettings').updateOne({}, { $set: { financeContactEmail: 'b@example.test' }, $push: { recentOperationIds: 'op-applied' } });
  assert.deepEqual(await recoverInterruptedApprovals(), [{ id: applied._id, status: 'approved' }]);

  // The SAME value written independently by an administrator (no evidence) is not this approval -> stale.
  const independent = await newRequest('finance', 'finance.finance-contact-email', 'c@example.test');
  await interrupt(independent._id, 'op-independent');
  await mongoose.connection.collection('sitesettings').updateOne({}, { $set: { financeContactEmail: 'c@example.test' } });
  assert.deepEqual(await recoverInterruptedApprovals(), [{ id: independent._id, status: 'stale' }]);

  // An attempt whose lease has not expired (still active elsewhere) is left alone.
  const active = await newRequest('finance', 'finance.finance-contact-email', 'd@example.test');
  await ChangeRequestModel.updateOne({ _id: active._id }, { $set: { status: 'applying', applyOperationId: 'op-active', leaseExpiresAt: new Date(Date.now() + 60 * 1000) } });
  assert.deepEqual(await recoverInterruptedApprovals(), []);
  assert.equal((await requestDoc(active._id)).status, 'applying');
});

// --- Audit -------------------------------------------------------------------------------------------------

test('audit entries record actor, request, target and outcome for every step, never the proposed value', async () => {
  const a = await newRequest('marketing', 'marketing.contact-inbox-email', SECRET_EMAIL);
  await approve('super', a._id, a.proposalFingerprint);
  const b = await newRequest('marketing', 'marketing.contact-inbox-email', 'other@example.test');
  await reject('super', b._id, b.proposalFingerprint);
  const c = await newRequest('marketing', 'marketing.contact-inbox-email', 'third@example.test');
  await cancel('marketing', c._id);
  const d = await newRequest('marketing', 'marketing.contact-inbox-email', 'fourth@example.test');
  await call('admin', 'PUT', '/admin/settings', { contactInboxEmail: 'admin@example.test' });
  await approve('super', d._id, d.proposalFingerprint);
  const entries = await AuditLogModel.find({ action: /^approval\./ }).lean();
  const actions = new Set(entries.map((e) => e.action));
  for (const action of ['approval.requested', 'approval.approved', 'approval.applied', 'approval.rejected', 'approval.cancelled', 'approval.stale']) assert.ok(actions.has(action), action);
  for (const entry of entries) {
    assert.ok(entry.actorEmail, 'actor recorded');
    assert.ok(entry.details.requestId && entry.details.targetKey, 'request and target recorded');
    assert.ok(!JSON.stringify(entry).includes(SECRET_EMAIL) && !JSON.stringify(entry).includes('fourth@example.test'), 'no proposed value in audit');
  }
});

test('existing core administrator direct edits are unchanged', async () => {
  assert.equal((await call('admin', 'PUT', '/admin/settings', { donationBankDetails: { indiaBankName: 'Admin Bank' }, contactInboxEmail: 'a@example.test' })).status, 200);
  const loaded = (await call('admin', 'GET', '/admin/content?type=pages/privacy')).body.data;
  assert.equal((await call('admin', 'PUT', '/admin/content', { type: 'pages/privacy', data: { ...loaded.data, BODY: '<p>admin</p>' } })).status, 200);
  assert.equal((await call('admin', 'POST', '/admin/content/publish', { type: 'pages/privacy' })).status, 200);
  assert.equal((await page('pages/privacy')).data.BODY, '<p>admin</p>');
});
