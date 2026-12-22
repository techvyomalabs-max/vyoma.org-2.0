// Finance department access to donation transactions, verified totals,
// receipt downloads and the donation read indexes (DASH-001). Real donation
// admin router behind a stub user carrying PROPOSED (fixture) permissions;
// throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { donationsAdminRouter } from './donations.admin.routes.js';
import { DonationModel } from './donation.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
// Finance fixtures use permissions from the PROPOSED grant sets only; they are
// not active for any account.
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['donations:read', 'donations:write', 'forms:read']),
  finance: user('finance_admin', ['finance:dashboard', 'donations:read', 'receipts:download']),
  financeReadOnly: user('finance_admin', ['finance:dashboard', 'donations:read']),
  financeDashboardOnly: user('finance_admin', ['finance:dashboard']),
  marketingMisassigned: user('marketing_admin', ['donations:read', 'receipts:download']),
  blogMisassigned: user('blog_editor', ['donations:read']),
};
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);

let mem;
let server;
let baseUrl;
let ids;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  app.use('/api/v1/admin/donations', donationsAdminRouter);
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
  const donor = { name: 'Asha Donor', email: 'asha@example.test', phone: '919900001234', pan: 'ABCDE1234F', address: 'PRIVATE-ADDRESS' };
  const docs = [
    { key: 'inrPaid', donor, schemeSlug: 'general', amount: 1000, currency: 'INR', status: 'paid_verified', paidAt: ago(2), createdAt: ago(2), receipt: { status: 'sent', receiptNo: 'VLLF/2026-27/0001', sentAt: ago(2), email: { status: 'sent' }, whatsapp: { status: 'skipped' } }, paymentNotes: { internal: 'PRIVATE-NOTE' }, razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1' },
    { key: 'inrSent', donor, schemeSlug: 'vedic', amount: 2500, currency: 'INR', status: 'receipt_sent', paidAt: ago(40), createdAt: ago(40), receipt: { status: 'sent', receiptNo: 'VLLF/2026-27/0002' } },
    { key: 'usdPaid', donor, schemeSlug: 'general', amount: 50, currency: 'USD', status: 'paid_verified', paidAt: ago(1), createdAt: ago(1), fcra: true, receipt: { status: 'failed', receiptNo: 'VLLF/2026-27/0003', failureReason: 'PRIVATE-FAILURE' } },
    { key: 'paidNoReceipt', donor, schemeSlug: 'general', amount: 700, currency: 'INR', status: 'paid_verified', paidAt: ago(1), createdAt: ago(1), receipt: { status: 'pending' } },
    // Never verified: must never count as successful, whatever the amount.
    { key: 'initiated', donor, schemeSlug: 'general', amount: 999999, currency: 'INR', status: 'initiated', createdAt: ago(1), receipt: { status: 'pending' } },
    { key: 'failed', donor, schemeSlug: 'general', amount: 888888, currency: 'INR', status: 'failed', createdAt: ago(1), receipt: { status: 'pending' } },
    { key: 'unverified', donor, schemeSlug: 'general', amount: 777777, currency: 'USD', status: 'verification_failed', paidAt: ago(1), createdAt: ago(1), receipt: { status: 'pending', receiptNo: 'SHOULD-NOT-RENDER' } },
    { key: 'orderCreated', donor, schemeSlug: 'vedic', amount: 666666, currency: 'INR', status: 'order_created', createdAt: ago(1), receipt: { status: 'pending' } },
  ];
  const inserted = await mongoose.connection.collection('donations').insertMany(docs.map(({ key: _k, ...doc }) => ({ source: 'checkout', ...doc })));
  ids = Object.fromEntries(docs.map((doc, i) => [doc.key, String(inserted.insertedIds[i])]));
  await mongoose.connection.collection('donationschemes').insertMany([
    { slug: 'general', name: 'General Fund', description: 'd', status: 'active', danamojoProductIds: [1, 2] },
    { slug: 'vedic', name: 'Vedic Fund', description: 'd', status: 'inactive' },
  ]);
});

async function call(who, path) {
  const res = await fetch(`${baseUrl}${path}`, { headers: who ? { 'x-test-user': who } : {} });
  const type = res.headers.get('content-type') || '';
  const body = type.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, body, headers: res.headers };
}
const list = (who, query = '') => call(who, `/admin/donations${query}`);

// --- Authorization matrix ---------------------------------------------------------------------------

test('only the Finance department role reaches the Finance views; other department roles are refused even with a misassigned permission', async () => {
  assert.equal((await list('finance')).status, 200);
  assert.equal((await list('financeDashboardOnly')).status, 403, 'v1 (active) Finance has no transaction access');
  for (const who of ['marketingMisassigned', 'blogMisassigned']) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await list(who)).status, 403, who);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call(who, `/admin/donations/${ids.inrPaid}`)).status, 403, who);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call(who, `/admin/donations/${ids.inrPaid}/receipt`)).status, 403, who);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call(who, '/admin/donations/schemes')).status, 403, who);
  }
});

test('existing Super Admin and Admin donation APIs are unchanged (full existing documents)', async () => {
  for (const who of ['admin', 'super']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await list(who);
    assert.equal(res.status, 200);
    assert.equal(res.body.meta.total, 8);
    assert.ok(res.body.data.some((d) => d.donor?.address === 'PRIVATE-ADDRESS'), 'existing core list returns the stored document as before');
    // eslint-disable-next-line no-await-in-loop
    const schemes = await call(who, '/admin/donations/schemes');
    assert.deepEqual(schemes.body.data.find((s) => s.slug === 'general').danamojoProductIds, [1, 2]);
  }
  assert.equal((await call('admin', `/admin/donations/${ids.inrPaid}`)).body.data.donor.address, 'PRIVATE-ADDRESS');
});

// --- Finance views: minimised data ------------------------------------------------------------------

test('Finance list and detail expose only the minimised view: no address, notes, failure reasons; phone and PAN masked', async () => {
  const res = await list('finance');
  assert.equal(res.status, 200);
  const text = JSON.stringify(res.body);
  for (const secret of ['PRIVATE-ADDRESS', 'PRIVATE-NOTE', 'PRIVATE-FAILURE', '919900001234', 'ABCDE1234F', 'asha@example.test']) {
    assert.ok(!text.includes(secret), `list leaks ${secret}`);
  }
  const row = res.body.data.find((d) => d._id === ids.inrPaid);
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'amount', 'createdAt', 'currency', 'donorName', 'fcra', 'paidAt', 'receipt', 'schemeSlug', 'source', 'status', 'verified']);
  assert.equal(row.verified, true);
  assert.equal(res.body.data.find((d) => d._id === ids.unverified).verified, false);

  const detail = (await call('finance', `/admin/donations/${ids.inrPaid}`)).body.data;
  assert.equal(detail.donor.email, 'asha@example.test');
  assert.equal(detail.donor.phone.slice(-4), '1234');
  assert.ok(!detail.donor.phone.includes('9199'));
  assert.equal(detail.donor.pan.slice(-4), '234F');
  assert.ok(!JSON.stringify(detail).includes('PRIVATE-'));
  assert.deepEqual(detail.payment, { orderId: 'order_1', paymentId: 'pay_1' });
  assert.equal(detail.receipt.issued, true);
  assert.equal(detail.receipt.copyDownloadable, false, 'FIN-001: no stored original');
  assert.equal((await call('finance', `/admin/donations/${ids.unverified}`)).body.data.receipt.issued, false, 'never issued for an unverified payment');
  assert.equal((await call('finance', '/admin/donations/not-an-id')).status, 404);
  assert.equal((await call('finance', `/admin/donations/${new mongoose.Types.ObjectId()}`)).status, 404);
  const schemes = (await call('finance', '/admin/donations/schemes')).body.data;
  assert.deepEqual(schemes, [{ slug: 'general', name: 'General Fund', status: 'active' }, { slug: 'vedic', name: 'Vedic Fund', status: 'inactive' }]);
});

test('Finance filters: status, verified, currency, scheme, created and paid date ranges, bounded pagination', async () => {
  const totalOf = async (q) => (await list('finance', q)).body.meta.total;
  assert.equal(await totalOf('?status=paid_verified'), 3);
  assert.equal(await totalOf('?verified=true'), 4, 'paid_verified + receipt_sent only');
  assert.equal(await totalOf('?verified=false'), 4);
  assert.equal(await totalOf('?verified=true&status=failed'), 0, 'contradictory filters match nothing');
  assert.equal(await totalOf('?currency=USD'), 2);
  assert.equal(await totalOf('?schemeSlug=vedic'), 2);
  assert.equal(await totalOf(`?dateFrom=${ago(10).toISOString()}`), 7);
  assert.equal(await totalOf(`?paidFrom=${ago(10).toISOString()}&verified=true`), 3);
  const page = await list('finance', '?limit=1000&page=1');
  assert.equal(page.body.meta.limit, 100, 'limit capped');
  assert.equal((await list('finance', '?limit=2&page=2')).body.data.length, 2);
});

test('Finance filters refuse invalid values, operator injection and unknown parameters', async () => {
  for (const q of [
    '?status=refunded', '?status[$ne]=failed', '?currency=usd', '?currency[$gt]=', '?schemeSlug=../x', '?schemeSlug[$regex]=.*',
    '?verified=yes', '?dateFrom=not-a-date', `?dateFrom=${ago(1).toISOString()}&dateTo=${ago(5).toISOString()}`, '?email=asha', '?donor.email=asha', '?sort=amount',
  ]) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await list('finance', q)).status, 422, q);
  }
});

// --- Verified totals -------------------------------------------------------------------------------

test('verified totals count only verified payments, one total per currency, never combined', async () => {
  for (const who of ['finance', 'admin', 'super']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await call(who, '/admin/donations/totals');
    assert.equal(res.status, 200, who);
    assert.deepEqual(res.body.data.statuses, ['paid_verified', 'receipt_sent']);
    assert.deepEqual(res.body.data.byCurrency, [{ currency: 'INR', amount: 4200, donations: 3 }, { currency: 'USD', amount: 50, donations: 1 }]);
  }
  const windowed = await call('finance', `/admin/donations/totals?paidFrom=${ago(10).toISOString()}&currency=INR`);
  assert.deepEqual(windowed.body.data.byCurrency, [{ currency: 'INR', amount: 1700, donations: 2 }]);
  assert.equal((await call('finance', '/admin/donations/totals?status=initiated')).status, 422, 'status cannot widen totals');
  assert.equal((await call('marketingMisassigned', '/admin/donations/totals')).status, 403);
});

// --- Receipt download ------------------------------------------------------------------------------

test('FIN-001: an issued receipt is never re-rendered with current details; the download is refused and nothing is generated or changed', async () => {
  const before = await mongoose.connection.collection('donations').findOne({ _id: new mongoose.Types.ObjectId(ids.inrPaid) });
  for (const who of ['finance', 'super']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await call(who, `/admin/donations/${ids.inrPaid}/receipt`);
    assert.equal(res.status, 409, who);
    assert.equal(res.body.code, 'RECEIPT_ORIGINAL_NOT_STORED');
  }
  const after = await mongoose.connection.collection('donations').findOne({ _id: new mongoose.Types.ObjectId(ids.inrPaid) });
  assert.deepEqual(after, before, 'donation record unchanged');
  assert.equal(await mongoose.connection.collection('receiptcounters').countDocuments(), 0, 'no receipt number issued');
  assert.equal(await AuditLogModel.countDocuments({ action: 'donations.receipt_downloaded' }), 0, 'no download recorded');
});

test('receipt download requires receipts:download, a verified payment and an issued receipt', async () => {
  assert.equal((await call('financeReadOnly', `/admin/donations/${ids.inrPaid}/receipt`)).status, 403);
  assert.equal((await call('admin', `/admin/donations/${ids.inrPaid}/receipt`)).status, 403, 'Admin does not hold receipts:download');
  const unverified = await call('finance', `/admin/donations/${ids.unverified}/receipt`);
  assert.equal(unverified.status, 409);
  assert.equal(unverified.body.code, 'RECEIPT_NOT_AVAILABLE');
  assert.equal((await call('finance', `/admin/donations/${ids.paidNoReceipt}/receipt`)).status, 409, 'no receipt issued yet: nothing generated');
  assert.equal((await call('finance', '/admin/donations/abc/receipt')).status, 404);
  assert.equal(await mongoose.connection.collection('receiptcounters').countDocuments(), 0);
  assert.equal((await mongoose.connection.collection('donations').findOne({ _id: new mongoose.Types.ObjectId(ids.paidNoReceipt) })).receipt.receiptNo, undefined);
});

test('Finance has no write path: resend, scheme changes and status changes stay refused', async () => {
  const post = (path, body) => fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'x-test-user': 'finance', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await post(`/admin/donations/${ids.inrPaid}/resend-receipt`, {})).status, 403);
  assert.equal((await post('/admin/donations/schemes', { slug: 'x' })).status, 403);
  const patch = await fetch(`${baseUrl}/admin/donations/schemes/general`, { method: 'PATCH', headers: { 'x-test-user': 'finance', 'content-type': 'application/json' }, body: '{}' });
  assert.equal(patch.status, 403);
});

// --- DASH-001: donation read indexes -----------------------------------------------------------------

test('the donation read indexes build on existing data and serve the Finance and dashboard query patterns', async () => {
  await DonationModel.createIndexes();
  const keys = (await mongoose.connection.collection('donations').indexes()).map((i) => JSON.stringify(i.key));
  for (const key of [{ status: 1, paidAt: -1 }, { status: 1, createdAt: -1 }, { createdAt: -1 }]) assert.ok(keys.includes(JSON.stringify(key)), JSON.stringify(key));
  assert.ok((await mongoose.connection.collection('donations').indexes()).every((i) => i.name === '_id_' || !i.unique || /razorpay/.test(i.name)), 'new indexes are non-unique');

  const plan = async (filter, sort) => JSON.stringify((await DonationModel.find(filter).sort(sort).explain('queryPlanner')).queryPlanner?.winningPlan ?? {});
  assert.match(await plan({ status: { $in: ['paid_verified', 'receipt_sent'] }, paidAt: { $gte: ago(30) } }, {}), /IXSCAN[\s\S]*status_1_paidAt_-1/);
  assert.match(await plan({ status: 'paid_verified' }, { createdAt: -1 }), /IXSCAN[\s\S]*status_1_createdAt_-1/);
  assert.match(await plan({}, { createdAt: -1 }), /IXSCAN[\s\S]*createdAt_-1/);
  // Totals over every verified payment still read each matching document.
  const totalsPlan = JSON.stringify(await DonationModel.aggregate([{ $match: { status: { $in: ['paid_verified', 'receipt_sent'] } } }, { $group: { _id: '$currency', amount: { $sum: '$amount' } } }]).explain('queryPlanner'));
  assert.match(totalsPlan, /status_1_/);
  assert.match(totalsPlan, /FETCH|PROJECTION/);
});
