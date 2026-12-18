// FIN-001: immutable issued receipts. Issuance once per donation, retries
// reuse the same artifact, later setting/scheme/donation changes never alter
// an issued receipt, authorised download of the exact stored bytes,
// historical refusal, integrity checking and confidentiality. Throwaway
// in-memory MongoDB; no SMTP configured (mail is logged, never sent).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { donationsAdminRouter } from './donations.admin.routes.js';
import { ReceiptArtifactModel } from './receiptArtifact.model.js';
import { issueReceiptArtifact, findReceiptArtifact } from './receiptArtifact.service.js';
import { sendDonationReceiptIfNeeded } from './receipt.service.js';
import { RECEIPT_TEMPLATE_VERSION } from './receiptPdf.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { env } from '../../config/env.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
// PROPOSED (fixture) permissions only; none is active for any account.
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['donations:read', 'donations:write']),
  finance: user('finance_admin', ['finance:dashboard', 'donations:read', 'receipts:download']),
  financeReadOnly: user('finance_admin', ['finance:dashboard', 'donations:read']),
  marketingMisassigned: user('marketing_admin', ['donations:read', 'receipts:download']),
};
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

let mem;
let server;
let baseUrl;
const originalOrg = { ...env.org };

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
  Object.assign(env.org, originalOrg);
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await ReceiptArtifactModel.init();
  Object.assign(env.org, originalOrg, { name: 'Original Foundation Name', address: 'Original Address', reg80G: '80G-ORIGINAL' });
});

async function seedDonation(extra = {}) {
  const scheme = await mongoose.connection.collection('donationschemes').insertOne({ slug: 'general', name: 'General Fund (at issuance)', description: 'd', status: 'active' });
  const { insertedId } = await mongoose.connection.collection('donations').insertOne({
    donor: { name: 'Asha Donor', email: 'asha@example.test', pan: 'ABCDE1234F', address: 'PRIVATE-ADDRESS' },
    schemeId: scheme.insertedId,
    schemeSlug: 'general',
    amount: 1500,
    currency: 'INR',
    status: 'paid_verified',
    paidAt: new Date('2026-12-01T10:00:00Z'),
    source: 'checkout',
    razorpayPaymentId: 'pay_original',
    receipt: { status: 'pending', email: { status: 'pending' }, whatsapp: { status: 'pending' } },
    ...extra,
  });
  return { donationId: insertedId, schemeId: scheme.insertedId };
}
const donationDoc = (id) => mongoose.connection.collection('donations').findOne({ _id: id });
async function call(who, p) {
  const res = await fetch(`${baseUrl}${p}`, { headers: { 'x-test-user': who } });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}

// --- Issuance -----------------------------------------------------------------------------------

test('a verified receipt send issues exactly one immutable artifact capturing every printed value', async () => {
  const { donationId } = await seedDonation();
  const result = await sendDonationReceiptIfNeeded(donationId);
  assert.equal(result.attempted, true);
  const donation = await donationDoc(donationId);
  const artifacts = await ReceiptArtifactModel.find({}).lean();
  assert.equal(artifacts.length, 1);
  const [a] = artifacts;
  assert.equal(a.receiptNo, donation.receipt.receiptNo, 'original receipt number preserved');
  assert.equal(a.templateVersion, RECEIPT_TEMPLATE_VERSION);
  assert.equal(a.snapshot.org.name, 'Original Foundation Name');
  assert.equal(a.snapshot.org.reg80G, '80G-ORIGINAL');
  assert.equal(a.snapshot.purpose, 'General Fund (at issuance)', 'scheme name at issuance');
  assert.deepEqual(a.snapshot.donor, { name: 'Asha Donor', address: 'PRIVATE-ADDRESS', pan: 'ABCDE1234F', email: 'asha@example.test', phone: null });
  assert.equal(a.snapshot.amount, 1500);
  assert.equal(a.snapshot.currency, 'INR');
  assert.equal(a.snapshot.paidAt, '2026-12-01T10:00:00.000Z');
  assert.equal(a.snapshot.is80GEligible, true);
  assert.equal(a.snapshot.transactionId, 'pay_original');
  const pdf = Buffer.from(a.pdf.buffer);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(sha(pdf), a.pdfSha256);
});

test('unverified payments never get a receipt artifact (existing verification requirement preserved)', async () => {
  for (const status of ['initiated', 'order_created', 'failed', 'cancelled', 'verification_failed']) {
    // eslint-disable-next-line no-await-in-loop
    await mongoose.connection.dropDatabase();
    // eslint-disable-next-line no-await-in-loop
    const { donationId } = await seedDonation({ status });
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await sendDonationReceiptIfNeeded(donationId)).attempted, false, status);
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await ReceiptArtifactModel.countDocuments(), 0, status);
  }
});

test('retries reuse the same issued receipt even after organisation, scheme and donor details change', async () => {
  const { donationId, schemeId } = await seedDonation();
  await sendDonationReceiptIfNeeded(donationId);
  const first = await ReceiptArtifactModel.findOne({}).lean();
  // Later changes that must never alter an issued receipt.
  Object.assign(env.org, { name: 'Renamed Foundation', address: 'New Address', reg80G: '80G-NEW' });
  await mongoose.connection.collection('donationschemes').updateOne({ _id: schemeId }, { $set: { name: 'Renamed Scheme' } });
  await mongoose.connection.collection('donations').updateOne({ _id: donationId }, { $set: { 'donor.name': 'Changed Name', 'receipt.status': 'failed' } });
  const retry = await sendDonationReceiptIfNeeded(donationId);
  assert.equal(retry.attempted, true, 'the retry ran');
  const artifacts = await ReceiptArtifactModel.find({}).lean();
  assert.equal(artifacts.length, 1, 'no duplicate issuance');
  assert.equal(artifacts[0].pdfSha256, first.pdfSha256, 'identical bytes');
  assert.deepEqual(artifacts[0].snapshot, first.snapshot, 'identical information');
  assert.equal((await donationDoc(donationId)).receipt.receiptNo, first.receiptNo, 'same receipt number');
});

test('concurrent issuers produce one artifact; artifacts cannot be updated; issuance needs a receipt number', async () => {
  const { donationId } = await seedDonation({ receipt: { status: 'processing', receiptNo: 'VLLF/2026-27/0099' } });
  const donation = await donationDoc(donationId);
  const results = await Promise.all(Array.from({ length: 6 }, () => issueReceiptArtifact(donation)));
  assert.equal(await ReceiptArtifactModel.countDocuments(), 1);
  assert.equal(new Set(results.map((r) => r.pdfSha256)).size, 1);
  await assert.rejects(() => ReceiptArtifactModel.updateOne({}, { $set: { 'snapshot.org.name': 'Tampered' } }), /immutable/);
  await assert.rejects(() => ReceiptArtifactModel.findOneAndUpdate({}, { $set: { receiptNo: 'X' } }), /immutable/);
  await assert.rejects(() => issueReceiptArtifact({ _id: new mongoose.Types.ObjectId(), receipt: {} }), /receipt number/);
});

// --- Download -----------------------------------------------------------------------------------

test('an authorised download returns the exact stored original, audited without receipt contents', async () => {
  const { donationId } = await seedDonation();
  await sendDonationReceiptIfNeeded(donationId);
  Object.assign(env.org, { name: 'Renamed Foundation' });
  const stored = await ReceiptArtifactModel.findOne({}).lean();
  for (const who of ['finance', 'super']) {
    // eslint-disable-next-line no-await-in-loop
    const res = await call(who, `/admin/donations/${donationId}/receipt`);
    assert.equal(res.status, 200, who);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(sha(res.body), stored.pdfSha256, 'byte-identical to the issued receipt');
  }
  const entries = await AuditLogModel.find({ action: 'donations.receipt_downloaded' }).lean();
  assert.equal(entries.length, 2);
  const text = JSON.stringify(entries.map((e) => e.details));
  for (const secret of ['Asha', 'asha@', 'ABCDE1234F', 'PRIVATE-ADDRESS', '1500']) assert.ok(!text.includes(secret), secret);
  const detail = (await call('finance', `/admin/donations/${donationId}`)).body.data;
  assert.equal(detail.receipt.copyDownloadable, true);
  assert.ok(!JSON.stringify(detail).includes('pdfSha256') && !JSON.stringify(detail).includes('snapshot'), 'no artifact contents in views');
});

test('downloads need receipts:download, the Finance department and a verified payment', async () => {
  const { donationId } = await seedDonation();
  await sendDonationReceiptIfNeeded(donationId);
  for (const who of ['financeReadOnly', 'admin', 'marketingMisassigned']) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call(who, `/admin/donations/${donationId}/receipt`)).status, 403, who);
  }
  await mongoose.connection.collection('donations').updateOne({ _id: donationId }, { $set: { status: 'verification_failed' } });
  assert.equal((await call('finance', `/admin/donations/${donationId}/receipt`)).body.code, 'RECEIPT_NOT_AVAILABLE');
});

test('historical receipts (number issued, no stored original) are refused, never regenerated or backfilled', async () => {
  const { donationId } = await seedDonation({ status: 'receipt_sent', receipt: { status: 'sent', receiptNo: 'VLLF/2025-26/0001', sentAt: new Date('2025-06-01') } });
  const before = await donationDoc(donationId);
  const res = await call('finance', `/admin/donations/${donationId}/receipt`);
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'RECEIPT_ORIGINAL_NOT_STORED');
  assert.equal(await ReceiptArtifactModel.countDocuments(), 0, 'nothing backfilled');
  assert.deepEqual(await donationDoc(donationId), before, 'historical record unchanged');
  assert.equal((await call('finance', `/admin/donations/${donationId}`)).body.data.receipt.copyDownloadable, false);
});

test('a stored receipt that fails its integrity check is never returned', async () => {
  const { donationId } = await seedDonation();
  await sendDonationReceiptIfNeeded(donationId);
  // Direct collection write (bypassing the model) to simulate corruption.
  await mongoose.connection.collection('receiptartifacts').updateOne({}, { $set: { pdfSha256: 'f'.repeat(64) } });
  const res = await call('finance', `/admin/donations/${donationId}/receipt`);
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'RECEIPT_INTEGRITY_FAILED');
  await assert.rejects(() => findReceiptArtifact(donationId), /integrity/);
});

test('receipt artifacts are private: only the receipt services and the authorised download read them', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const users = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.js$/.test(entry.name) && !/\.test\.js$/.test(entry.name)) {
        // Code only (comments may mention the service).
        const src = fs.readFileSync(full, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        if (/receiptArtifact|receiptartifacts/.test(src)) users.push(path.relative(root, full).replace(/\\/g, '/'));
      }
    }
  };
  walk(root);
  assert.deepEqual(users.sort(), [
    'modules/donations/donations.finance.controller.js',
    'modules/donations/receipt.service.js',
    'modules/donations/receiptArtifact.model.js',
    'modules/donations/receiptArtifact.service.js',
  ]);
});

test('rendering uses only the issued snapshot: changing current organisation settings never changes a rendered receipt', async () => {
  const { buildReceiptSnapshot, renderReceiptPdf } = await import('./receiptPdf.js');
  const snapshot = buildReceiptSnapshot(
    { donor: { name: 'Asha Donor' }, amount: 100, currency: 'INR', paidAt: new Date('2026-12-01T00:00:00Z'), receipt: { receiptNo: 'R-1' } },
    { purpose: 'General', issuedAt: new Date('2026-12-01T00:00:00Z') }
  );
  const first = await renderReceiptPdf(snapshot);
  assert.equal(sha(await renderReceiptPdf(snapshot)), sha(first), 'rendering a snapshot is deterministic');
  Object.assign(env.org, { name: 'A Completely Different Name', address: 'Elsewhere', reg80G: 'OTHER' });
  assert.equal(sha(await renderReceiptPdf(snapshot)), sha(first), 'current settings are never read');
});
