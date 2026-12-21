// Finance receipt resend (POST /admin/donations/:id/resend-receipt with
// receipts:resend). The real donations admin router behind a stub user
// carrying PROPOSED (fixture) permissions; nothing is approved or activated.
// No message is ever sent: SMTP is not configured (the mailer reports
// "not configured" without opening a connection) and the Meta Graph API is
// replaced by a local stub of globalThis.fetch that also refuses every other
// external address. Configuration is set before any app module is imported,
// because src/config/env.js reads it once at load time. Throwaway in-memory
// MongoDB owned by this file.
process.env.WHATSAPP_PHONE_NUMBER_ID = 'test-phone-number-id';
process.env.WHATSAPP_ACCESS_TOKEN = 'test-access-token-never-logged';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const user = (roleKey, permissions, id = new mongoose.Types.ObjectId()) => ({ id: String(id), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['donations:read', 'donations:write']),
  adminReadOnly: user('admin', ['donations:read']),
  // One Finance user per test: the per-user rate limit is shared by the whole file.
  finance: user('finance_admin', ['finance:dashboard', 'donations:read', 'receipts:resend']),
  financeEligibility: user('finance_admin', ['finance:dashboard', 'donations:read', 'receipts:resend']),
  financeConcurrent: user('finance_admin', ['finance:dashboard', 'donations:read', 'receipts:resend']),
  financeOther: user('finance_admin', ['finance:dashboard', 'donations:read', 'receipts:resend']),
  financeRateLimited: user('finance_admin', ['finance:dashboard', 'donations:read', 'receipts:resend']),
  financeWithoutResend: user('finance_admin', ['finance:dashboard', 'donations:read', 'receipts:download']),
  financeWithWrite: user('finance_admin', ['finance:dashboard', 'donations:write', '*']),
  marketingMisassigned: user('marketing_admin', ['receipts:resend', 'donations:read']),
  hrMisassigned: user('hr_admin', ['receipts:resend']),
  blogMisassigned: user('blog_editor', ['receipts:resend', 'donations:write']),
};
const DONOR = { name: 'Asha Donor', email: 'asha.private@example.test', phone: '919900001234', pan: 'ABCDE1234F', address: 'PRIVATE-ADDRESS' };
const minutesAgo = (m) => new Date(Date.now() - m * 60 * 1000);

let mem;
let server;
let baseUrl;
let ids = {};
let DonationModel;
let AuditLogModel;
let env;
let originalOrg;
const realFetch = globalThis.fetch;
const graphCalls = [];
const blockedCalls = [];

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  ({ env } = await import('../../config/env.js'));
  originalOrg = { ...env.org };
  Object.assign(env.org, { name: 'Test Foundation', address: 'Test Address' });
  const { donationsAdminRouter } = await import('./donations.admin.routes.js');
  const { errorHandler } = await import('../../middleware/errorHandler.js');
  ({ DonationModel } = await import('./donation.model.js'));
  ({ AuditLogModel } = await import('../audit/auditLog.model.js'));
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  app.use('/api/v1/admin/donations', donationsAdminRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  globalThis.fetch = (url, init) => {
    const u = String(url);
    if (u.startsWith(baseUrl)) return realFetch(url, init);
    if (u.startsWith('https://graph.facebook.com/')) {
      graphCalls.push(u);
      const body = u.endsWith('/media') ? { id: 'media-123' } : { messages: [{ id: 'wamid.test' }] };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    }
    blockedCalls.push(u);
    return Promise.reject(new Error(`external call blocked in test: ${u}`));
  };
});

after(async () => {
  globalThis.fetch = realFetch;
  Object.assign(env.org, originalOrg);
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname, 'in-memory database only');
  await mongoose.connection.dropDatabase();
  graphCalls.length = 0;
  const docs = [
    { key: 'pending', status: 'paid_verified', receipt: { status: 'pending' } },
    { key: 'pending2', status: 'paid_verified', receipt: { status: 'pending' } },
    { key: 'failedLongAgo', status: 'paid_verified', receipt: { status: 'failed', lastAttemptAt: minutesAgo(30), failureReason: 'PRIVATE-FAILURE' } },
    { key: 'failedRecently', status: 'paid_verified', receipt: { status: 'failed', lastAttemptAt: minutesAgo(2) } },
    { key: 'processing', status: 'paid_verified', receipt: { status: 'processing', lastAttemptAt: minutesAgo(1) } },
    { key: 'sent', status: 'paid_verified', receipt: { status: 'sent', receiptNo: 'VLLF/2026-27/0009', sentAt: minutesAgo(60) } },
    { key: 'receiptSentStatus', status: 'receipt_sent', receipt: { status: 'sent', receiptNo: 'VLLF/2026-27/0010' } },
    { key: 'notPaid', status: 'order_created', receipt: { status: 'pending' } },
    { key: 'verificationFailed', status: 'verification_failed', receipt: { status: 'pending' } },
  ];
  const inserted = await mongoose.connection.collection('donations').insertMany(docs.map(({ key: _k, ...d }) => ({
    source: 'checkout', donor: DONOR, schemeSlug: 'general', amount: 1000, currency: 'INR', paidAt: minutesAgo(120), createdAt: minutesAgo(120), ...d,
  })));
  ids = Object.fromEntries(docs.map((d, i) => [d.key, String(inserted.insertedIds[i])]));
  await mongoose.connection.collection('donationschemes').insertOne({ slug: 'general', name: 'General Fund', description: 'd', status: 'active' });
  await mongoose.connection.collection('receiptcounters').deleteMany({});
});

async function resend(who, id) {
  const res = await fetch(`${baseUrl}/api/v1/admin/donations/${id}/resend-receipt`, { method: 'POST', headers: { 'x-test-user': who, 'content-type': 'application/json' }, body: '{}' });
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text), text };
}

test('only a Finance session holding receipts:resend (or a core administrator with donations:write) may resend', async () => {
  for (const who of ['financeWithoutResend', 'marketingMisassigned', 'hrMisassigned', 'blogMisassigned', 'adminReadOnly']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await resend(who, ids.pending);
    assert.equal(res.status, 403, who);
    assert.equal(res.body.code, 'FORBIDDEN');
  }
  assert.equal(graphCalls.length, 0, 'nothing was sent');
  assert.equal((await DonationModel.findById(ids.pending).lean()).receipt.status, 'pending', 'nothing was claimed');
});

test('a Finance resend reuses the receipt service, returns delivery statuses only, and is audited without donor details', async () => {
  const res = await resend('finance', ids.pending);
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.result.attempted, true);
  assert.equal(res.body.data.result.channels.whatsapp, 'sent', 'WhatsApp went to the local stub');
  assert.equal(res.body.data.result.channels.email, 'failed', 'email is not configured in tests, so nothing is sent');
  assert.deepEqual(Object.keys(res.body.data.receipt).sort(), ['email', 'receiptNo', 'sentAt', 'status', 'whatsapp']);
  for (const secret of [DONOR.email, DONOR.phone, DONOR.pan, DONOR.address, 'wamid.test', 'smtp_not_configured', 'test-access-token-never-logged']) {
    assert.ok(!res.text.includes(secret), `response never carries ${secret}`);
  }
  assert.equal(graphCalls.filter((u) => !u.endsWith('/media')).length, 1, 'exactly one WhatsApp message to the stub');
  assert.deepEqual(blockedCalls, [], 'no other external address was contacted');
  const audit = await AuditLogModel.findOne({ action: 'donations.receipt_resend', targetId: ids.pending }).lean();
  assert.equal(audit.actorEmail, 'finance_admin@example.test');
  assert.equal(audit.details.via, 'finance');
  assert.ok(!JSON.stringify(audit).includes(DONOR.email) && !JSON.stringify(audit).includes(DONOR.phone), 'no donor details in the audit log');
});

test('eligibility: verified and undelivered only; never while sending; not within the cooldown', async () => {
  const expect = async (key, status, code) => {
    const res = await resend('financeEligibility', ids[key]);
    assert.equal(res.status, status, key);
    assert.equal(res.body.code, code, key);
  };
  await expect('notPaid', 409, 'NOT_PAID');
  await expect('verificationFailed', 409, 'NOT_PAID');
  await expect('sent', 409, 'ALREADY_SENT');
  await expect('receiptSentStatus', 409, 'ALREADY_SENT');
  await expect('processing', 409, 'IN_PROGRESS');
  const recent = await resend('financeEligibility', ids.failedRecently);
  assert.equal(recent.status, 429);
  assert.equal(recent.body.code, 'RESEND_TOO_SOON');
  assert.ok(recent.body.fieldErrors?.retryAfterSeconds > 0 || JSON.stringify(recent.body).includes('retryAfterSeconds'));
  assert.equal(graphCalls.length, 0, 'no ineligible receipt was sent');
  assert.equal((await resend('financeEligibility', ids.failedLongAgo)).status, 200, 'a failed receipt outside the cooldown can be retried');
  const again = await resend('financeEligibility', ids.failedLongAgo);
  assert.equal(again.status, 429, 'an immediate second attempt is refused, so the donor is not messaged twice');
  const res = await resend('financeEligibility', 'not-an-id');
  assert.equal(res.status, 422);
  assert.equal((await resend('financeEligibility', String(new mongoose.Types.ObjectId()))).status, 404);
});

test('two simultaneous resends of one receipt send it once', async () => {
  const results = await Promise.all([resend('financeConcurrent', ids.pending2), resend('financeConcurrent', ids.pending2)]);
  assert.equal(results.filter((r) => r.status === 200).length, 1, JSON.stringify(results.map((r) => r.status)));
  assert.equal(graphCalls.filter((u) => !u.endsWith('/media')).length, 1);
});

test('Finance resends are rate-limited per user', async () => {
  const statuses = [];
  for (let i = 0; i < 11; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    statuses.push((await resend('financeRateLimited', ids.notPaid)).status);
  }
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(409));
  assert.equal(statuses[10], 429);
  assert.equal((await resend('financeOther', ids.notPaid)).status, 409, 'another Finance user is not affected');
});

test('core administrators keep the existing resend behaviour, without the Finance limits', async () => {
  const core = await resend('admin', ids.failedRecently);
  assert.equal(core.status, 200, 'no Finance cooldown for core administrators');
  assert.ok('result' in core.body.data && 'receipt' in core.body.data);
  assert.equal((await resend('super', ids.sent)).body.code, 'ALREADY_SENT');
  assert.equal((await resend('admin', ids.notPaid)).body.code, 'NOT_PAID');
  const departmentWithCore = await resend('financeWithWrite', ids.pending);
  assert.equal(departmentWithCore.status, 403, 'a department session never reaches the core handler, whatever it carries');
});
