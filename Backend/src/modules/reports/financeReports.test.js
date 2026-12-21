// Financial reports: per-currency figures (never combined), status and
// receipt breakdowns, IST day boundaries, range limits, the access matrix,
// export headers and formats, CSV formula-injection protection, audit
// entries, and the absence of donor data from JSON, CSV and PDF output.
// Stub users carry PROPOSED (fixture) permissions; nothing is activated.
// Throwaway in-memory MongoDB owned by this file; synthetic data only.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createFinanceReportsRouter } from './financeReports.routes.js';
import { financeReportAccess, parseReportRange, MAX_REPORT_DAYS, SUCCESSFUL_STATUSES } from './financeReports.service.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { DEPARTMENT_PERMISSION_CATALOGUE } from '../auth/departmentPermissionGrants.js';

const READ = 'finance-reports:read';
const EXPORT = 'finance-reports:export';
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['donations:read', 'donations:write', 'forms:read']),
  adminNoDonations: user('admin', ['forms:read']),
  financeBoth: user('finance_admin', ['finance:dashboard', READ, EXPORT]),
  financeRead: user('finance_admin', ['finance:dashboard', READ]),
  financeExport: user('finance_admin', ['finance:dashboard', EXPORT]),
  financeNone: user('finance_admin', ['finance:dashboard', 'donations:read', 'donations:export']),
  financeWildcard: user('finance_admin', ['*']),
  // Misassigned permissions must never open the report to another department.
  marketingBoth: user('marketing_admin', [READ, EXPORT, '*']),
  hrBoth: user('hr_admin', [READ, EXPORT]),
  blogBoth: user('blog_editor', [READ, EXPORT]),
};

// Fixed clock: 2026-06-15 12:00 IST.
const NOW = new Date('2026-06-15T06:30:00.000Z');
const ist = (day, time = '12:00') => new Date(`${day}T${time}:00.000+05:30`);
const PII = ['Asha Secret', 'asha.secret@example.test', '919812345678', 'ABCDE1234F', 'PRIVATE-ADDRESS-LINE', 'PRIVATE-NOTE', 'PRIVATE-FAILURE', 'pay_SECRET1', 'order_SECRET1', 'RCPT-SECRET-1', 'Ravi Hidden', 'ravi.hidden@example.test', 'ZZZPP9999Q'];

let mem;
let server;
let baseUrl;
let limiterCalls = 0;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  const exportLimiter = (req, res, next) => {
    limiterCalls += 1;
    if (req.get('x-test-limit') === 'exceeded') return res.status(429).json({ success: false, error: { code: 'RATE_LIMITED' } });
    return next();
  };
  app.use('/api/v1/admin/finance-reports', createFinanceReportsRouter({ now: () => NOW, exportLimiter }));
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/admin/finance-reports`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

const donor = { name: 'Asha Secret', email: 'asha.secret@example.test', phone: '919812345678', pan: 'ABCDE1234F', address: 'PRIVATE-ADDRESS-LINE' };
const donation = (fields) => ({
  donor,
  source: 'checkout',
  schemeSlug: 'general',
  amount: 100,
  currency: 'INR',
  status: 'paid_verified',
  paymentNotes: { note: 'PRIVATE-NOTE' },
  receipt: { status: 'sent', receiptNo: 'RCPT-SECRET-1', failureReason: 'PRIVATE-FAILURE', email: { status: 'sent', failureReason: 'PRIVATE-FAILURE' }, whatsapp: { status: 'skipped' } },
  ...fields,
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await mongoose.connection.collection('donationschemes').insertMany([
    { slug: 'general', name: 'General Donation', status: 'active' },
    { slug: 'veda', name: '=HYPERLINK("http://evil.example","x")', status: 'active' },
  ]);
  await mongoose.connection.collection('donations').insertMany([
    // In range (2026-06-01 .. 2026-06-10 IST), successful.
    donation({ amount: 1000, currency: 'INR', createdAt: ist('2026-06-01', '00:00'), paidAt: ist('2026-06-01', '00:00'), razorpayPaymentId: 'pay_SECRET1', razorpayOrderId: 'order_SECRET1' }),
    donation({ amount: 250.5, currency: 'INR', schemeSlug: 'veda', createdAt: ist('2026-06-05'), paidAt: ist('2026-06-05'), receipt: { status: 'failed', email: { status: 'failed' }, whatsapp: { status: 'sent' } } }),
    donation({ amount: 40, currency: 'USD', schemeSlug: 'veda', createdAt: ist('2026-06-10', '23:59'), paidAt: ist('2026-06-10', '23:59'), receipt: { status: 'pending' } }),
    donation({ amount: 60, currency: 'usd', status: 'receipt_sent', createdAt: ist('2026-06-03'), paidAt: ist('2026-06-03'), donor: { name: 'Ravi Hidden', email: 'ravi.hidden@example.test', pan: 'ZZZPP9999Q' } }),
    donation({ amount: 7, currency: 'GBP', schemeSlug: 'retired-scheme', createdAt: ist('2026-06-04'), paidAt: ist('2026-06-04'), receipt: undefined }),
    // In range, not successful: counted as transactions, never in successful totals.
    donation({ amount: 5000, currency: 'INR', status: 'failed', createdAt: ist('2026-06-02'), paidAt: null, receipt: { status: 'pending' } }),
    donation({ amount: 300, currency: 'USD', status: 'initiated', createdAt: ist('2026-06-02'), paidAt: null, receipt: { status: 'pending' } }),
    donation({ amount: 900, currency: 'INR', status: 'verification_failed', createdAt: ist('2026-06-06'), paidAt: ist('2026-06-06'), receipt: { status: 'pending' } }),
    // Boundaries: just outside the range in IST (inside it in UTC for the first).
    donation({ amount: 11111, currency: 'INR', createdAt: ist('2026-05-31', '23:59'), paidAt: ist('2026-05-31', '23:59') }),
    donation({ amount: 22222, currency: 'INR', createdAt: ist('2026-06-11', '00:00'), paidAt: ist('2026-06-11', '00:00') }),
    // Created before the range but paid inside it: in the successful totals only.
    donation({ amount: 3, currency: 'INR', createdAt: ist('2026-05-20'), paidAt: ist('2026-06-07') }),
  ].map((d) => { const doc = { ...d }; if (doc.receipt === undefined) delete doc.receipt; return doc; }));
  await AuditLogModel.deleteMany({});
});

const RANGE = 'from=2026-06-01&to=2026-06-10';
const get = (who, path, headers = {}) => fetch(`${baseUrl}${path}`, { headers: { ...(who ? { 'x-test-user': who } : {}), ...headers } });
const view = async (who = 'financeBoth', query = RANGE) => {
  const res = await get(who, `/?${query}`);
  return { res, body: await res.json() };
};

// --- PDF text extraction (pdfkit writes hex-encoded text inside Flate streams) ---
function pdfText(buffer) {
  const raw = buffer.toString('latin1');
  let text = raw;
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    try {
      text += `\n${inflateSync(Buffer.from(raw.slice(start, end), 'latin1')).toString('latin1')}`;
    } catch { /* not a Flate stream */ }
  }
  const decoded = [...text.matchAll(/<([0-9a-fA-F]+)>/g)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1'));
  return `${text}\n${decoded.join('')}`;
}

// Every object carrying an amount must also carry its own currency.
function assertAmountsCarryCurrency(node, path = '$') {
  if (Array.isArray(node)) return node.forEach((v, i) => assertAmountsCarryCurrency(v, `${path}[${i}]`));
  if (node && typeof node === 'object') {
    if ('amount' in node) assert.equal(typeof node.currency, 'string', `${path} has an amount without a currency`);
    for (const key of Object.keys(node)) {
      assert.ok(!/grand|total(amount)?$/i.test(key) || key === 'transactions', `${path}.${key} looks like a combined total`);
      assertAmountsCarryCurrency(node[key], `${path}.${key}`);
    }
  }
  return undefined;
}

// --- Figures --------------------------------------------------------------------------------------

test('successful totals are per currency, verified statuses only, by payment time within IST days', async () => {
  const { res, body } = await view();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const r = body.data;
  assert.deepEqual(r.successfulStatuses, ['paid_verified', 'receipt_sent']);
  assert.deepEqual(r.successful.byCurrency, [
    { currency: 'GBP', donations: 1, amount: 7 },
    { currency: 'INR', donations: 3, amount: 1253.5 }, // 1000 + 250.5 + 3 (created earlier, paid in range)
    { currency: 'USD', donations: 2, amount: 100 }, // 40 + 60 ('usd' normalised, receipt_sent counted)
  ]);
  assert.equal(r.successful.donations, 6);
  assert.deepEqual(r.range, { from: '2026-06-01', to: '2026-06-10', days: 10, timeZone: 'Asia/Kolkata', startUtc: '2026-05-31T18:30:00.000Z', endUtcExclusive: '2026-06-10T18:30:00.000Z' });
  assert.deepEqual(r.currencies, ['GBP', 'INR', 'USD']);
});

test('no figure ever combines currencies: every amount sits beside its own currency, with no grand total', async () => {
  const { body } = await view();
  assertAmountsCarryCurrency(body.data);
  assert.ok(!('amount' in body.data.successful));
  for (const s of body.data.schemes) assert.ok(!('amount' in s));
  for (const s of body.data.transactions.byStatus) assert.ok(!('amount' in s));
  const json = JSON.stringify(body.data);
  assert.ok(!json.includes('1360.5') && !json.includes('1353.5'), 'no cross-currency sum appears');
});

test('payment status breakdown counts transactions created in the period, by status and currency', async () => {
  const { body } = await view();
  const byStatus = Object.fromEntries(body.data.transactions.byStatus.map((s) => [s.status, s]));
  assert.deepEqual(Object.keys(byStatus).sort(), ['cancelled', 'failed', 'initiated', 'order_created', 'paid_verified', 'receipt_sent', 'verification_failed']);
  assert.equal(byStatus.paid_verified.count, 4); // 1000, 250.5, 40, 7 (the 3 was created before the range)
  assert.equal(byStatus.receipt_sent.count, 1);
  assert.equal(byStatus.failed.count, 1);
  assert.equal(byStatus.initiated.count, 1);
  assert.equal(byStatus.verification_failed.count, 1);
  assert.equal(byStatus.cancelled.count, 0);
  assert.equal(byStatus.verification_failed.successful, false);
  assert.equal(byStatus.receipt_sent.successful, true);
  assert.deepEqual(byStatus.failed.byCurrency, [{ currency: 'INR', count: 1, amount: 5000 }]);
  assert.deepEqual(byStatus.paid_verified.byCurrency, [
    { currency: 'GBP', count: 1, amount: 7 },
    { currency: 'INR', count: 2, amount: 1250.5 },
    { currency: 'USD', count: 1, amount: 40 },
  ]);
  assert.equal(body.data.transactions.count, 8);
});

test('scheme summaries are per scheme and currency; renamed or removed schemes keep their recorded slug', async () => {
  const { body } = await view();
  const schemes = Object.fromEntries(body.data.schemes.map((s) => [s.schemeSlug, s]));
  assert.deepEqual(schemes.general.byCurrency, [{ currency: 'INR', donations: 2, amount: 1003 }, { currency: 'USD', donations: 1, amount: 60 }]);
  assert.equal(schemes.general.schemeName, 'General Donation');
  assert.deepEqual(schemes.veda.byCurrency, [{ currency: 'INR', donations: 1, amount: 250.5 }, { currency: 'USD', donations: 1, amount: 40 }]);
  assert.deepEqual(schemes['retired-scheme'], { schemeSlug: 'retired-scheme', schemeName: null, donations: 1, byCurrency: [{ currency: 'GBP', donations: 1, amount: 7 }] });
});

test('receipt delivery status covers successful donations in the period only', async () => {
  const { body } = await view();
  const r = body.data.receipts;
  assert.equal(r.ofSuccessfulDonations, 6);
  assert.equal(r.issued, 3); // the three seeded with a receipt number
  assert.deepEqual(r.status, { pending: 1, processing: 0, sent: 3, failed: 1, notRecorded: 1 });
  assert.deepEqual(r.emailDelivery, { pending: 0, sent: 3, failed: 1, skipped: 0, notRecorded: 2 });
  assert.deepEqual(r.whatsappDelivery, { pending: 0, sent: 1, failed: 0, skipped: 3, notRecorded: 2 });
});

test('IST day boundaries: a single-day report includes 00:00 and 23:59 IST of that day only', async () => {
  const { body: first } = await view('financeBoth', 'from=2026-06-01&to=2026-06-01');
  assert.deepEqual(first.data.successful.byCurrency, [{ currency: 'INR', donations: 1, amount: 1000 }]);
  const { body: last } = await view('financeBoth', 'from=2026-06-10&to=2026-06-10');
  assert.deepEqual(last.data.successful.byCurrency, [{ currency: 'USD', donations: 1, amount: 40 }]);
  const { body: empty } = await view('financeBoth', 'from=2026-01-01&to=2026-01-31');
  assert.deepEqual(empty.data.successful.byCurrency, []);
  assert.equal(empty.data.transactions.count, 0);
  assert.deepEqual(empty.data.schemes, []);
});

// --- Range validation -----------------------------------------------------------------------------

test('date range: required, strict YYYY-MM-DD real dates, ordered, bounded, not in the future, no extra parameters', async () => {
  const cases = [
    '',
    'from=2026-06-01',
    'to=2026-06-01',
    'from=2026-6-1&to=2026-06-10',
    'from=2026-02-30&to=2026-03-01',
    'from=2026-06-01T00:00:00Z&to=2026-06-10',
    'from=2026-06-10&to=2026-06-01',
    'from=2025-06-13&to=2026-06-14', // 367 days
    'from=2026-06-01&to=2026-06-16', // after today (IST)
    'from=1999-12-31&to=2000-01-01',
    'from[$gt]=2026-01-01&to=2026-06-10',
    'from=2026-06-01&from=2026-06-02&to=2026-06-10',
    `${RANGE}&status=failed`,
    `${RANGE}&donor=x`,
  ];
  for (const query of cases) {
    const { res, body } = await view('financeBoth', query);
    assert.equal(res.status, 422, `expected 422 for "${query}"`);
    assert.equal(body.error?.code ?? body.code, 'VALIDATION_ERROR');
  }
  // Exactly the maximum span, ending today, is accepted.
  const { res } = await view('financeBoth', 'from=2025-06-15&to=2026-06-15');
  assert.equal(res.status, 200);
  assert.equal(MAX_REPORT_DAYS, 366);
  assert.equal(parseReportRange({ from: '2025-06-15', to: '2026-06-15' }, { now: NOW }).days, 366);
});

test('today is decided in IST: just after IST midnight the new day is allowed', () => {
  const justAfterMidnightIst = new Date('2026-06-15T18:31:00.000Z'); // 2026-06-16 00:01 IST
  assert.equal(parseReportRange({ from: '2026-06-16', to: '2026-06-16' }, { now: justAfterMidnightIst }).to, '2026-06-16');
  assert.throws(() => parseReportRange({ from: '2026-06-16', to: '2026-06-16' }, { now: new Date('2026-06-15T18:29:00.000Z') }), /after today/);
});

// --- Access -----------------------------------------------------------------------------------------

test('permission matrix for viewing', async () => {
  const expected = {
    super: 200, admin: 200, adminNoDonations: 403,
    financeBoth: 200, financeRead: 200, financeExport: 403, financeNone: 403, financeWildcard: 403,
    marketingBoth: 403, hrBoth: 403, blogBoth: 403,
  };
  for (const [who, status] of Object.entries(expected)) {
    const { res } = await view(who);
    assert.equal(res.status, status, `${who} view`);
  }
  const anon = await get(null, `/?${RANGE}`);
  assert.equal(anon.status, 401);
});

test('permission matrix for exporting; access is refused before the limiter or any validation', async () => {
  const expected = {
    super: 200, admin: 403, adminNoDonations: 403,
    financeBoth: 200, financeRead: 403, financeExport: 200, financeNone: 403, financeWildcard: 403,
    marketingBoth: 403, hrBoth: 403, blogBoth: 403,
  };
  for (const [who, status] of Object.entries(expected)) {
    const before = limiterCalls;
    const res = await get(who, `/export?${RANGE}&format=csv`);
    assert.equal(res.status, status, `${who} export`);
    assert.equal(limiterCalls - before, status === 403 ? 0 : 1, `${who} limiter`);
    await res.arrayBuffer();
  }
  // A refused caller gets 403 even with an invalid range (nothing evaluated first).
  const res = await get('marketingBoth', '/export?from=bad&format=csv');
  assert.equal(res.status, 403);
});

test('financeReportAccess unit matrix; both permissions exist in the catalogue and are sensitive', () => {
  assert.equal(financeReportAccess(USERS.financeBoth, 'read'), true);
  assert.equal(financeReportAccess(USERS.financeBoth, 'delete'), false);
  assert.equal(financeReportAccess(null, 'read'), false);
  assert.equal(financeReportAccess({ roleKey: 'unknown', permissions: [READ, EXPORT] }, 'export'), false);
  assert.equal(DEPARTMENT_PERMISSION_CATALOGUE[READ].sensitive, true);
  assert.equal(DEPARTMENT_PERMISSION_CATALOGUE[EXPORT].sensitive, true);
  assert.deepEqual([...SUCCESSFUL_STATUSES], ['paid_verified', 'receipt_sent']);
});

test('export rate limit is applied (limiter response is returned and nothing is audited)', async () => {
  const res = await get('financeBoth', `/export?${RANGE}&format=csv`, { 'x-test-limit': 'exceeded' });
  assert.equal(res.status, 429);
  assert.equal(await AuditLogModel.countDocuments({ action: 'finance_reports.exported' }), 0);
});

// --- Exports ----------------------------------------------------------------------------------------

test('CSV export: attachment headers, safe filename, per-currency rows, formula injection neutralised, no donor data', async () => {
  const res = await get('financeBoth', `/export?${RANGE}&format=csv`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="financial-summary-2026-06-01-to-2026-06-10.csv"');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  const csv = await res.text();
  assert.ok(csv.includes('"Successful donations by currency"'));
  assert.ok(csv.includes('"INR","3","1253.5"'));
  assert.ok(csv.includes('"USD","2","100"'));
  assert.ok(csv.includes('"GBP","1","7"'));
  assert.ok(csv.includes(`"veda","'=HYPERLINK(""http://evil.example"",""x"")","INR","1","250.5"`), 'scheme name is prefixed so it is never evaluated');
  assert.ok(!/(^|,)"=/m.test(csv), 'no cell starts with a formula trigger');
  assert.ok(csv.includes('Form 10BD'));
  for (const secret of PII) assert.ok(!csv.includes(secret), `CSV must not contain ${secret}`);
});

test('PDF export: valid PDF, attachment headers, readable figures, no donor data', async () => {
  const res = await get('financeExport', `/export?${RANGE}&format=pdf`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="financial-summary-2026-06-01-to-2026-06-10.pdf"');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const pdf = Buffer.from(await res.arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
  const text = pdfText(pdf);
  assert.ok(text.includes('Financial summary'), 'text extraction works');
  assert.ok(text.includes('1,253.5'), 'INR total present');
  assert.ok(text.includes('Successful donations by currency'));
  for (const secret of PII) assert.ok(!text.includes(secret), `PDF must not contain ${secret}`);
});

test('export format and parameters are validated', async () => {
  for (const query of [`${RANGE}`, `${RANGE}&format=xlsx`, `${RANGE}&format=CSV`, `${RANGE}&format[]=csv`, `${RANGE}&format=csv&extra=1`, 'from=2026-06-10&to=2026-06-01&format=pdf']) {
    const res = await get('financeBoth', `/export?${query}`);
    assert.equal(res.status, 422, query);
    await res.arrayBuffer();
  }
  assert.equal(await AuditLogModel.countDocuments({}), 0, 'refused requests are not audited as exports');
});

// --- Audit and privacy -------------------------------------------------------------------------------

test('views and exports are audited with period and aggregate counts only', async () => {
  await view('financeRead');
  await (await get('financeBoth', `/export?${RANGE}&format=csv`)).text();
  await (await get('super', `/export?${RANGE}&format=pdf`)).arrayBuffer();
  const viewed = await AuditLogModel.find({ action: 'finance_reports.viewed' }).lean();
  const exported = await AuditLogModel.find({ action: 'finance_reports.exported' }).sort({ createdAt: 1 }).lean();
  assert.equal(viewed.length, 1);
  assert.equal(exported.length, 2);
  assert.equal(viewed[0].actorEmail, 'finance_admin@example.test');
  assert.equal(viewed[0].targetType, 'FinanceReport');
  assert.deepEqual(viewed[0].details, { from: '2026-06-01', to: '2026-06-10', days: 10, currencies: 3, transactions: 8, successfulDonations: 6, schemeRows: 3 });
  assert.equal(exported[0].details.format, 'csv');
  assert.equal(exported[1].details.format, 'pdf');
  assert.ok(exported[0].details.bytes > 0);
  assert.equal(exported[1].actorEmail, 'super_admin@example.test');
  const all = JSON.stringify([...viewed, ...exported]);
  for (const secret of PII) assert.ok(!all.includes(secret), `audit must not contain ${secret}`);
  assert.ok(!all.includes('1253.5'), 'audit carries counts, not amounts');
});

test('the JSON report contains no donor data, identifiers or receipt numbers', async () => {
  const { body } = await view('super');
  const json = JSON.stringify(body);
  for (const secret of PII) assert.ok(!json.includes(secret), `JSON must not contain ${secret}`);
  for (const key of ['donor', 'pan', 'email', 'phone', 'address', 'receiptNo', 'razorpayPaymentId', 'paymentNotes']) {
    assert.ok(!json.includes(`"${key}"`), `JSON must not contain the key ${key}`);
  }
  assert.ok(body.data.excluded.some((line) => line.includes('Form 10BD')));
});

test('reports never write to donations', async () => {
  const beforeDocs = await mongoose.connection.collection('donations').find({}).sort({ _id: 1 }).toArray();
  await view('super');
  await (await get('super', `/export?${RANGE}&format=csv`)).text();
  await (await get('super', `/export?${RANGE}&format=pdf`)).arrayBuffer();
  const afterDocs = await mongoose.connection.collection('donations').find({}).sort({ _id: 1 }).toArray();
  assert.deepEqual(afterDocs, beforeDocs);
});
