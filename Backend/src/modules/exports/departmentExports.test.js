// Scoped CSV exports: access matrix, department scope inside the query,
// approved fields only, CSV escaping and formula-injection protection,
// date-range and record limits, and audit entries without personal data.
// Stub users carry PROPOSED (fixture) export permissions; nothing is
// activated. Throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { exportsRouter, MAX_ROWS, FORM_EXPORT_DATASETS } from './departmentExports.js';
import { csvCell, csvRow } from '../../utils/csv.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { NewsletterSubscriberStatusModel } from '../newsletter/newsletterSubscriberStatus.model.js';
import { normaliseEmail } from '../newsletter/newsletterSubscribers.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { approvedPermissionsFor, DEPARTMENT_PERMISSION_CATALOGUE } from '../auth/departmentPermissionGrants.js';

const ALL_EXPORT_PERMISSIONS = ['donations:export', 'forms:finance:export', 'forms:marketing:export', 'forms:hr:export'];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['forms:read', 'forms:write', 'donations:read', 'donations:write']),
  finance: user('finance_admin', ['donations:export', 'forms:finance:export']),
  marketing: user('marketing_admin', ['forms:marketing:export']),
  hr: user('hr_admin', ['forms:hr:export']),
  // Misassigned permissions must never open another department's data.
  financeWithAll: user('finance_admin', ALL_EXPORT_PERMISSIONS),
  blogWithAll: user('blog_editor', ALL_EXPORT_PERMISSIONS),
  financeNoExport: user('finance_admin', ['finance:dashboard']),
};
const DATASETS = {
  'finance-enquiries': 'finance',
  'marketing-enquiries': 'marketing',
  'newsletter-signups': 'marketing',
  'career-applications': 'hr',
  'internship-applications': 'hr',
  'volunteer-enquiries': 'hr',
};
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);
const RANGE = `dateFrom=${encodeURIComponent(ago(30).toISOString())}&dateTo=${encodeURIComponent(new Date(Date.now() + DAY).toISOString())}`;

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  app.use('/api/v1/admin/exports', exportsRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

const values = (extra) => ({ name: 'Ravi Kumar', email: 'ravi@example.test', mobile: '+919900001111', message: 'Hello', ...extra });
beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await mongoose.connection.collection('formsubmissions').insertMany([
    { formKey: 'contact', values: values({ subject: 'Corpus fund', name: '=HYPERLINK("http://evil.example","x")' }), status: 'new', submittedAt: ago(1), notes: 'INTERNAL-NOTE', handledBy: 'staff@example.test', consent: { ip: '10.0.0.1' }, sourceUrl: 'https://x.example/secret' },
    { formKey: 'contact', values: values({ reason: 'Donation query', message: 'Line one\nLine "two", with comma' }), status: 'handled', submittedAt: ago(2) },
    { formKey: 'contact', values: values({ subject: 'Press & media', organization: '@SUM(1+1)' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'Testimonial submission', name: '+cmd' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'Institutional partnership', name: '-2+3' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'newsletter', values: { email: 'reader@example.test' }, status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'Careers: Teacher', name: '\tTabbed' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'Internships - Design' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'Volunteering' }), status: 'new', submittedAt: ago(1) },
    // Core-only and out-of-range rows: never in any department export.
    { formKey: 'contact', values: values({ subject: 'General inquiry', name: 'CORE-ONLY-GENERAL' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'csr-enquiry', values: values({ name: 'CORE-ONLY-CSR' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'CSR partnership', name: 'CORE-ONLY-CSR-CONTACT' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'Corpus fund', name: 'OUT-OF-RANGE' }), status: 'new', submittedAt: ago(400) },
  ]);
  await mongoose.connection.collection('donations').insertMany([
    { donor: { name: 'Asha', email: 'asha@example.test', phone: '919900001234', pan: 'ABCDE1234F', address: 'PRIVATE-ADDRESS' }, schemeSlug: 'general', amount: 1000, currency: 'INR', status: 'paid_verified', paidAt: ago(1), createdAt: ago(1), receipt: { status: 'sent', receiptNo: 'R-1', failureReason: 'PRIVATE-FAILURE' }, paymentNotes: { x: 'PRIVATE-NOTE' }, razorpayPaymentId: 'pay_1', source: 'checkout' },
    { donor: { name: 'Bo' }, schemeSlug: 'general', amount: 5, currency: 'USD', status: 'failed', createdAt: ago(1), source: 'checkout' },
  ]);
});

async function exportCsv(who, path) {
  const res = await fetch(`${baseUrl}/admin/exports${path}`, { headers: { 'x-test-user': who } });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, text: type.includes('text/csv') ? await res.text() : null, body: type.includes('json') ? await res.json() : null };
}

// Minimal RFC 4180 parser for verifying the output.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const body = text.replace(/^﻿/, '');
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\r' && body[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i += 1; } else cell += ch;
  }
  return rows;
}
const records = (text) => {
  const [header, ...rest] = parseCsv(text);
  return rest.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
};

// --- Access matrix -----------------------------------------------------------------------------------

test('each department exports only its own datasets; misassigned permissions never cross departments; Blog has no export', async () => {
  const who = { finance: 'finance', marketing: 'marketing', hr: 'hr' };
  for (const [dataset, department] of Object.entries(DATASETS)) {
    for (const [dept, key] of Object.entries(who)) {
      // eslint-disable-next-line no-await-in-loop
      const res = await exportCsv(key, `/forms/${dataset}?${RANGE}`);
      assert.equal(res.status, dept === department ? 200 : 403, `${key} -> ${dataset}`);
    }
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await exportCsv('blogWithAll', `/forms/${dataset}?${RANGE}`)).status, 403, `blog -> ${dataset}`);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await exportCsv('financeWithAll', `/forms/${dataset}?${RANGE}`)).status, department === 'finance' ? 200 : 403);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await exportCsv('super', `/forms/${dataset}?${RANGE}`)).status, 200, `super -> ${dataset}`);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await exportCsv('admin', `/forms/${dataset}?${RANGE}`)).status, 403, `admin -> ${dataset}`);
  }
  assert.equal((await exportCsv('finance', `/donations?${RANGE}`)).status, 200);
  for (const key of ['marketing', 'hr', 'blogWithAll', 'admin', 'financeNoExport']) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await exportCsv(key, `/donations?${RANGE}`)).status, 403, key);
  }
  for (const name of ['unknown', '__proto__', 'constructor', 'toString']) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await exportCsv('super', `/forms/${name}?${RANGE}`)).status, 404, name);
  }
});

test('export permissions are proposed only: no department role holds any of them under the active cap', () => {
  for (const permission of ALL_EXPORT_PERMISSIONS) assert.equal(DEPARTMENT_PERMISSION_CATALOGUE[permission].sensitive, true, permission);
  for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']) {
    const active = approvedPermissionsFor(roleKey);
    assert.ok(ALL_EXPORT_PERMISSIONS.every((p) => !active.includes(p)), roleKey);
  }
});

// --- Scope and fields -----------------------------------------------------------------------------

test('exports contain only the dataset scope and the approved fields; core-only, internal and out-of-range data never appear', async () => {
  const expected = { 'finance-enquiries': 2, 'marketing-enquiries': 3, 'newsletter-signups': 1, 'career-applications': 1, 'internship-applications': 1, 'volunteer-enquiries': 1 };
  for (const [dataset, rows] of Object.entries(expected)) {
    // eslint-disable-next-line no-await-in-loop
    const res = await exportCsv('super', `/forms/${dataset}?${RANGE}`);
    assert.equal(records(res.text).length, rows, dataset);
    for (const forbidden of ['CORE-ONLY', 'OUT-OF-RANGE', 'INTERNAL-NOTE', 'staff@example.test', '10.0.0.1', 'x.example/secret']) {
      assert.ok(!res.text.includes(forbidden), `${dataset} leaks ${forbidden}`);
    }
  }
  const finance = await exportCsv('finance', `/forms/finance-enquiries?${RANGE}`);
  assert.deepEqual(parseCsv(finance.text)[0], ['id', 'submittedAt', 'category', 'status', 'name', 'email', 'mobile', 'organization', 'subject', 'message']);
  assert.deepEqual(records(finance.text).map((r) => r.category).sort(), ['corpus-fund', 'donation-enquiry']);
  assert.deepEqual(parseCsv((await exportCsv('marketing', `/forms/newsletter-signups?${RANGE}`)).text)[0], ['id', 'submittedAt', 'status', 'email', 'name']);
  assert.equal(finance.headers.get('cache-control'), 'no-store');
  assert.match(finance.headers.get('content-disposition'), /^attachment; filename="finance-enquiries-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv"$/);

  const donations = await exportCsv('finance', `/donations?${RANGE}`);
  assert.deepEqual(parseCsv(donations.text)[0], ['id', 'createdAt', 'paidAt', 'status', 'verifiedPayment', 'amount', 'currency', 'schemeSlug', 'source', 'fcra', 'donorName', 'donorEmail', 'receiptNo', 'receiptStatus', 'paymentId']);
  for (const forbidden of ['PRIVATE-ADDRESS', 'PRIVATE-NOTE', 'PRIVATE-FAILURE', '919900001234', 'ABCDE1234F']) assert.ok(!donations.text.includes(forbidden), forbidden);
  const rows = records(donations.text);
  assert.equal(rows.find((r) => r.status === 'failed').verifiedPayment, 'no', 'unverified payments are never marked verified');
  assert.equal(records((await exportCsv('finance', `/donations?${RANGE}&verified=true`)).text).length, 1);
  assert.equal(records((await exportCsv('finance', `/donations?${RANGE}&currency=USD`)).text).length, 1);
});

// --- CSV safety -------------------------------------------------------------------------------------

test('formula injection is neutralised and commas, quotes and multi-line values stay inside their cell', async () => {
  const finance = records((await exportCsv('finance', `/forms/finance-enquiries?${RANGE}`)).text);
  assert.equal(finance.find((r) => r.category === 'corpus-fund').name, `'=HYPERLINK("http://evil.example","x")`);
  assert.equal(finance.find((r) => r.category === 'donation-enquiry').message, 'Line one\nLine "two", with comma');
  assert.equal(finance.find((r) => r.category === 'donation-enquiry').subject, 'Donation query');
  const marketing = records((await exportCsv('marketing', `/forms/marketing-enquiries?${RANGE}`)).text);
  assert.ok(marketing.some((r) => r.organization === "'@SUM(1+1)"));
  assert.ok(marketing.some((r) => r.name === "'+cmd"));
  assert.ok(marketing.some((r) => r.name === "'-2+3"));
  assert.ok(marketing.every((r) => r.mobile === "'+919900001111"), 'a leading + is neutralised even for phone numbers');
  assert.equal(records((await exportCsv('hr', `/forms/career-applications?${RANGE}`)).text)[0].name, "'\tTabbed");
});

test('csv encoding unit rules', () => {
  assert.equal(csvCell('plain'), '"plain"');
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('=1+1'), `"'=1+1"`);
  assert.equal(csvCell('  =1+1'), `"'  =1+1"`);
  assert.equal(csvCell('\r=1'), `"'\r=1"`);
  assert.equal(csvCell(-5), '"-5"', 'numbers are not prefixed');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(true), '"yes"');
  assert.equal(csvCell('x'.repeat(6000)), `"${'x'.repeat(5000)}…"`, 'cells are length-limited');
  assert.equal(csvRow(['a', 'b']), '"a","b"\r\n');
});

// --- Limits and validation -------------------------------------------------------------------------

test('exports require a bounded date range and refuse unknown parameters and operator injection', async () => {
  const from = encodeURIComponent(ago(400).toISOString());
  const to = encodeURIComponent(new Date().toISOString());
  for (const path of [
    '/forms/finance-enquiries',
    `/forms/finance-enquiries?dateFrom=${from}`,
    `/forms/finance-enquiries?dateFrom=${from}&dateTo=${to}`,
    `/forms/finance-enquiries?dateFrom=${to}&dateTo=${from}`,
    `/forms/finance-enquiries?${RANGE}&category=general-inquiry`,
    `/forms/finance-enquiries?dateFrom[$gt]=x&dateTo=${to}`,
    `/donations?${RANGE}&status[$ne]=x`,
    `/donations?${RANGE}&donor.email=asha`,
    '/donations',
  ]) {
    // eslint-disable-next-line no-await-in-loop
    const res = await exportCsv('super', path);
    assert.equal(res.status, 422, path);
  }
});

test('an export over the record limit is refused, not truncated', async () => {
  await mongoose.connection.collection('formsubmissions').insertMany(Array.from({ length: MAX_ROWS }, (_, i) => ({ formKey: 'newsletter', values: { email: `n${i}@example.test` }, status: 'new', submittedAt: ago(1) })));
  const res = await exportCsv('marketing', `/forms/newsletter-signups?${RANGE}`);
  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'EXPORT_TOO_LARGE');
  assert.equal(res.body.fieldErrors.matched, MAX_ROWS + 1);
  assert.equal(await AuditLogModel.countDocuments({ action: 'exports.generated' }), 0, 'nothing exported, nothing audited as exported');
});

test('each export is audited with dataset, range and row count, without any exported personal data', async () => {
  await exportCsv('finance', `/forms/finance-enquiries?${RANGE}`);
  await exportCsv('finance', `/donations?${RANGE}&currency=INR`);
  const entries = await AuditLogModel.find({ action: 'exports.generated' }).lean();
  assert.equal(entries.length, 2);
  const forms = entries.find((e) => e.details.dataset === 'finance-enquiries');
  assert.equal(forms.details.rowCount, 2);
  const donations = entries.find((e) => e.details.dataset === 'donations');
  assert.deepEqual(donations.details.filters, { currency: 'INR' });
  // The required entry is written before the data; completion is recorded afterwards.
  const completions = await AuditLogModel.find({ action: 'exports.completed' }).lean();
  assert.equal(completions.length, 2);
  const formsDone = completions.find((e) => e.details.dataset === 'finance-enquiries');
  assert.equal(formsDone.details.completed, true);
  assert.equal(formsDone.details.rowCount, 2);
  assert.ok(forms.createdAt <= formsDone.createdAt);
  assert.equal(completions.find((e) => e.details.dataset === 'donations').details.completed, true);
  const text = JSON.stringify([...entries, ...completions].map((e) => e.details));
  for (const personal of ['ravi', 'Ravi', 'asha', 'Asha', '+9199']) assert.ok(!text.includes(personal), personal);
});

// --- Newsletter opt-out suppression ----------------------------------------------------------------

const formSubmissions = () => mongoose.connection.collection('formsubmissions');
const allSubmissions = () => formSubmissions().find({}).sort({ _id: 1 }).toArray();
async function recordOptOut(email, at = ago(3)) {
  await NewsletterSubscriberStatusModel.create({
    emailKey: normaliseEmail(email),
    status: 'unsubscribed',
    optOut: { at, by: { id: 'staff', email: 'staff@example.test' }, reason: 'PRIVATE-OPT-OUT-REASON', source: 'subscriber-request' },
    events: [{ action: 'opted_out', at, by: { id: 'staff', email: 'staff@example.test' }, reason: 'PRIVATE-OPT-OUT-REASON', source: 'subscriber-request' }],
  });
}
const newsletterRows = async (who = 'marketing') => {
  const res = await exportCsv(who, `/forms/newsletter-signups?${RANGE}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { res, rows: records(res.text) };
};

test('newsletter sign-ups export suppresses opted-out addresses in every case/whitespace variant, keeps active ones, and never changes the originals', async () => {
  await formSubmissions().insertMany([
    { formKey: 'newsletter', values: { email: 'Opted.Out@Example.test ' }, status: 'new', submittedAt: ago(5) },
    { formKey: 'newsletter', values: { email: '  OPTED.OUT@EXAMPLE.TEST' }, status: 'handled', submittedAt: ago(4) },
    { formKey: 'newsletter', values: { email: 'opted.out@example.test' }, status: 'new', submittedAt: ago(4) },
    { formKey: 'newsletter', values: { email: 'Active.Reader@Example.test' }, status: 'new', submittedAt: ago(2) },
    { formKey: 'newsletter', values: { email: 'rejoined@example.test' }, status: 'new', submittedAt: ago(2) },
    { formKey: 'newsletter', values: { email: 12345 }, status: 'new', submittedAt: ago(2) },
  ]);
  await recordOptOut('opted.out@example.test');
  // Reactivated by an administrator: active again, so exported.
  await NewsletterSubscriberStatusModel.create({ emailKey: 'rejoined@example.test', status: 'active', optOut: { at: ago(10), reason: 'x', source: 'administrative' }, reactivated: { at: ago(9), reason: 'y' } });
  // A public sign-up made AFTER the opt-out is still suppressed.
  await formSubmissions().insertOne({ formKey: 'newsletter', values: { email: ' Opted.OUT@example.test' }, status: 'new', submittedAt: ago(1) });

  const submissionsBefore = await allSubmissions();
  const statusBefore = await NewsletterSubscriberStatusModel.find({}).sort({ _id: 1 }).lean();

  for (const who of ['marketing', 'super']) {
    // eslint-disable-next-line no-await-in-loop
    const { res, rows } = await newsletterRows(who);
    assert.ok(!/opted\.out@example\.test/i.test(res.text), `${who}: an opted-out address is never exported`);
    assert.deepEqual(rows.map((r) => r.email).sort(), ['Active.Reader@Example.test', 'reader@example.test', 'rejoined@example.test', ''].sort(), who);
    assert.ok(!res.text.includes('PRIVATE-OPT-OUT-REASON'));
  }

  // Originals (and subscriber state) are deep-equal before and after.
  assert.deepEqual(await allSubmissions(), submissionsBefore);
  assert.deepEqual(await NewsletterSubscriberStatusModel.find({}).sort({ _id: 1 }).lean(), statusBefore);
  assert.equal(await formSubmissions().countDocuments({ 'values.email': { $regex: /opted\.out/i } }), 4, 'suppressed submissions still exist');

  // The audit records the suppressed count only.
  const entries = await AuditLogModel.find({ action: 'exports.generated', 'details.dataset': 'newsletter-signups' }).lean();
  assert.equal(entries.length, 2);
  for (const entry of entries) {
    assert.equal(entry.details.rowCount, 4);
    assert.equal(entry.details.suppressedOptedOut, 4);
    const text = JSON.stringify(entry.details);
    for (const personal of ['opted', 'OPTED', 'Active.Reader', 'rejoined', 'PRIVATE-OPT-OUT-REASON']) assert.ok(!text.includes(personal), personal);
  }
  // Other datasets carry no suppression count.
  await exportCsv('marketing', `/forms/marketing-enquiries?${RANGE}`);
  const enquiries = await AuditLogModel.findOne({ action: 'exports.generated', 'details.dataset': 'marketing-enquiries' }).lean();
  assert.equal(enquiries.details.suppressedOptedOut, undefined);
});

test('the newsletter row limit counts only rows left after suppression, and still refuses rather than truncates', async () => {
  // 1 existing + MAX_ROWS new = MAX_ROWS + 1 sign-ups; one address opted out leaves exactly MAX_ROWS.
  await formSubmissions().insertMany(Array.from({ length: MAX_ROWS }, (_, i) => ({ formKey: 'newsletter', values: { email: `n${i}@example.test` }, status: 'new', submittedAt: ago(1) })));
  await recordOptOut(' Reader@Example.TEST');
  const { rows } = await newsletterRows();
  assert.equal(rows.length, MAX_ROWS);
  assert.ok(!rows.some((r) => r.email === 'reader@example.test'));
  const entry = await AuditLogModel.findOne({ action: 'exports.generated', 'details.dataset': 'newsletter-signups' }).lean();
  assert.equal(entry.details.rowCount, MAX_ROWS);
  assert.equal(entry.details.suppressedOptedOut, 1);

  // One more active sign-up exceeds the limit after suppression: refused, not truncated.
  await formSubmissions().insertOne({ formKey: 'newsletter', values: { email: 'one-more@example.test' }, status: 'new', submittedAt: ago(1) });
  const refused = await exportCsv('marketing', `/forms/newsletter-signups?${RANGE}`);
  assert.equal(refused.status, 422);
  assert.equal(refused.body.code, 'EXPORT_TOO_LARGE');
  assert.equal(refused.body.fieldErrors.matched, MAX_ROWS + 1);
  assert.equal(await AuditLogModel.countDocuments({ action: 'exports.generated' }), 1);
});

test('exports fail closed: without a recorded audit entry no data is sent', async () => {
  const originalCreate = AuditLogModel.create;
  let attempts = 0;
  AuditLogModel.create = async () => { attempts += 1; throw new Error('audit store unavailable'); };
  try {
    for (const [who, path] of [
      ['marketing', `/forms/newsletter-signups?${RANGE}`],
      ['finance', `/forms/finance-enquiries?${RANGE}`],
      ['finance', `/donations?${RANGE}`],
    ]) {
      // eslint-disable-next-line no-await-in-loop
      const res = await exportCsv(who, path);
      assert.equal(res.status, 503, path);
      assert.equal(res.body.code, 'AUDIT_UNAVAILABLE', path);
      assert.equal(res.text, null, path);
      assert.equal(res.headers.get('content-disposition'), null, path);
      for (const personal of ['ravi', 'reader@', 'asha']) assert.ok(!JSON.stringify(res.body).includes(personal), `${path} ${personal}`);
    }
    assert.equal(attempts, 3);
  } finally {
    AuditLogModel.create = originalCreate;
  }
  assert.equal(await AuditLogModel.countDocuments({}), 0);
  assert.equal((await exportCsv('marketing', `/forms/newsletter-signups?${RANGE}`)).status, 200, 'works again once the audit store is back');
});

test('every dataset definition uses the department scope and an export permission of its own department', () => {
  for (const [name, dataset] of Object.entries(FORM_EXPORT_DATASETS)) {
    assert.equal(dataset.permission, `forms:${dataset.department}:export`, name);
    assert.ok(dataset.parts.length > 0, name);
  }
});
