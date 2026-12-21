// Employee records and private HR documents.
//
// Test-only harness: the REAL HR records router and error handler behind a
// stub that sets req.user from a fixture, so the (blocked, inactive) HR
// record permissions are exercised without approval or activation. The
// production permission cap is verified separately in hrRecords.cap.test.js.
// The module is disabled by hrRecordsActivation.js; this file enables it
// through the test-only override (refused in production) so the dormant
// foundation stays covered. The disabled state is verified in
// hrRecords.activation.test.js.
// Synthetic records only; private storage is the in-memory test double and
// is never a real store. Throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { hrRecordsAdminRouter } from './hrRecords.routes.js';
import { EmployeeRecordModel } from './employeeRecord.model.js';
import { HrDocumentModel } from './hrDocument.model.js';
import { hasHrRecordAccess } from './hrRecords.access.js';
import { contentDispositionFor } from './hrRecords.controller.js';
import { overrideHrRecordsEnabledForTests } from './hrRecordsActivation.js';
import {
  setHrDocumentStorageAdapter,
  createInMemoryHrDocumentStorage,
  isHrDocumentStorageConfigured,
} from './hrDocumentStorage.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const ALL_HR = ['hr-records:read', 'hr-records:write', 'hr-records:documents:read', 'hr-records:documents:upload'];
const ADMIN_PERMISSIONS = [
  'content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write',
  'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write',
];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  superWithoutWildcard: user('super_admin', ADMIN_PERMISSIONS),
  hr: user('hr_admin', ['hr:dashboard', ...ALL_HR]),
  hrReadOnly: user('hr_admin', ['hr:dashboard', 'hr-records:read']),
  hrDocsReadOnly: user('hr_admin', ['hr:dashboard', 'hr-records:read', 'hr-records:documents:read']),
  hrDashboardOnly: user('hr_admin', ['hr:dashboard', 'forms:hr:read', 'forms:hr:update']),
  hrWithWildcard: user('hr_admin', ['hr:dashboard', '*']),
  admin: user('admin', ADMIN_PERMISSIONS),
  adminWithHr: user('admin', [...ADMIN_PERMISSIONS, ...ALL_HR]),
  finance: user('finance_admin', ['finance:dashboard', ...ALL_HR]),
  marketing: user('marketing_admin', ['marketing:dashboard', ...ALL_HR]),
  blog: user('blog_editor', ['blog:dashboard', ...ALL_HR]),
  customWildcard: user('legacy_reviewer', ['*', ...ALL_HR]),
};

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('synthetic test document body'), Buffer.alloc(32, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);
const HTML = Buffer.from('<html><script>alert(1)</script></html>');
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(64, 4)]);

const SYNTHETIC = {
  employeeCode: 'TEST-001',
  fullName: 'Test Employee 1',
  workEmail: 'test.employee1@example.test',
  department: 'Synthetic Department',
  designation: 'Test Coordinator',
  employmentType: 'full_time',
  status: 'active',
  dateOfJoining: '2024-04-01',
};

let mem;
let server;
let baseUrl;
let storage;

before(async () => {
  overrideHrRecordsEnabledForTests(true);
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const key = req.get('x-test-user');
    if (key) req.user = USERS[key];
    next();
  });
  app.use('/api/v1/admin/hr-records', hrRecordsAdminRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/admin/hr-records`;
});

after(async () => {
  overrideHrRecordsEnabledForTests(null);
  setHrDocumentStorageAdapter(null);
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await EmployeeRecordModel.createIndexes();
  await HrDocumentModel.createIndexes();
  storage = createInMemoryHrDocumentStorage();
  setHrDocumentStorageAdapter(storage);
});

async function call(who, method, path = '', body) {
  const headers = {};
  if (who) headers['x-test-user'] = who;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json, headers: res.headers };
}

async function upload(who, recordId, { buffer, type, name, fields = {} }) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  if (buffer) form.append('file', new Blob([buffer], { type }), name);
  const res = await fetch(`${baseUrl}/${recordId}/documents`, { method: 'POST', headers: { 'x-test-user': who }, body: form });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}

async function createRecord(overrides = {}) {
  const res = await call('super', 'POST', '', { ...SYNTHETIC, ...overrides });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

async function uploadPdf(recordId, name = 'Test Employee 1 offer.pdf') {
  const res = await upload('hr', recordId, { buffer: PDF, type: 'application/pdf', name });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

// --- Access boundary -----------------------------------------------------------------

test('access matrix: only hr_admin with the exact permission and super_admin with * pass', () => {
  for (const permission of ALL_HR) {
    assert.equal(hasHrRecordAccess(USERS.hr, permission), true);
    assert.equal(hasHrRecordAccess(USERS.super, permission), true);
    for (const key of ['superWithoutWildcard', 'hrDashboardOnly', 'hrWithWildcard', 'admin', 'adminWithHr', 'finance', 'marketing', 'blog', 'customWildcard']) {
      assert.equal(hasHrRecordAccess(USERS[key], permission), false, `${key} must be refused ${permission}`);
    }
  }
  assert.equal(hasHrRecordAccess(USERS.hrReadOnly, 'hr-records:read'), true);
  assert.equal(hasHrRecordAccess(USERS.hrReadOnly, 'hr-records:write'), false);
  assert.equal(hasHrRecordAccess(null, 'hr-records:read'), false);
  assert.throws(() => hasHrRecordAccess(USERS.super, 'hr-documents:read'), /Unknown HR record permission/);
});

test('every endpoint refuses other departments, core admin (even holding HR permissions), custom roles and anonymous callers', async () => {
  const record = await createRecord();
  const doc = await uploadPdf(record.id);
  const before = await AuditLogModel.countDocuments();
  const endpoints = [
    ['GET', ''],
    ['POST', '', { ...SYNTHETIC, employeeCode: 'TEST-999' }],
    ['GET', `/${record.id}`],
    ['PATCH', `/${record.id}`, { revision: 1, designation: 'Changed' }],
    ['GET', `/${record.id}/documents`],
    ['GET', `/${record.id}/documents/${doc.id}/download`],
  ];
  for (const who of ['admin', 'adminWithHr', 'superWithoutWildcard', 'finance', 'marketing', 'blog', 'hrDashboardOnly', 'hrWithWildcard', 'customWildcard']) {
    for (const [method, path, body] of endpoints) {
      const res = await call(who, method, path, body);
      assert.equal(res.status, 403, `${who} ${method} ${path}`);
      assert.equal(res.body.code, 'FORBIDDEN');
    }
    const up = await upload(who, record.id, { buffer: PDF, type: 'application/pdf', name: 'x.pdf' });
    assert.equal(up.status, 403, `${who} upload`);
  }
  const anon = await call(null, 'GET', '');
  assert.equal(anon.status, 401);
  assert.equal(await AuditLogModel.countDocuments(), before, 'refused requests are not processed');
  assert.equal(await EmployeeRecordModel.countDocuments(), 1);
  assert.equal(await HrDocumentModel.countDocuments(), 1);
  assert.equal((await EmployeeRecordModel.findById(record.id).lean()).designation, SYNTHETIC.designation);
});

test('permissions are separate: read-only HR cannot write, upload or download', async () => {
  const record = await createRecord();
  const doc = await uploadPdf(record.id);
  assert.equal((await call('hrReadOnly', 'GET', '')).status, 200);
  assert.equal((await call('hrReadOnly', 'GET', `/${record.id}`)).status, 200);
  assert.equal((await call('hrReadOnly', 'POST', '', { ...SYNTHETIC, employeeCode: 'TEST-002' })).status, 403);
  assert.equal((await call('hrReadOnly', 'PATCH', `/${record.id}`, { revision: 1, designation: 'X' })).status, 403);
  assert.equal((await call('hrReadOnly', 'GET', `/${record.id}/documents`)).status, 403);
  assert.equal((await call('hrReadOnly', 'GET', `/${record.id}/documents/${doc.id}/download`)).status, 403);
  assert.equal((await upload('hrDocsReadOnly', record.id, { buffer: PDF, type: 'application/pdf', name: 'a.pdf' })).status, 403);
  assert.equal((await call('hrDocsReadOnly', 'GET', `/${record.id}/documents/${doc.id}/download`)).status, 200);
});

// --- Records: create, validation, list, detail, update ----------------------------------

test('create returns an allow-listed view and stamps server-managed fields', async () => {
  const res = await call('hr', 'POST', '', { ...SYNTHETIC, employeeCode: 'test-010' });
  assert.equal(res.status, 201);
  const data = res.body.data;
  assert.equal(data.employeeCode, 'TEST-010');
  assert.equal(data.dateOfJoining, '2024-04-01');
  assert.equal(data.revision, 1);
  assert.deepEqual(Object.keys(data).sort(), [
    'createdAt', 'dateOfExit', 'dateOfJoining', 'department', 'designation', 'employeeCode', 'employmentType',
    'fullName', 'id', 'revision', 'status', 'updatedAt', 'workEmail',
  ]);
  const stored = await EmployeeRecordModel.findById(data.id).lean();
  assert.equal(String(stored.createdBy), USERS.hr.id);
});

test('create and update reject unknown, server-managed and sensitive fields', async () => {
  for (const extra of [
    { salary: 100 }, { bankAccount: '000' }, { panNumber: 'X' }, { aadhaar: '1' }, { dateOfBirth: '1990-01-01' },
    { notes: 'free text' }, { revision: 5 }, { createdBy: USERS.hr.id }, { _id: String(new mongoose.Types.ObjectId()) },
    { $where: '1' }, { 'nested.field': 1 },
  ]) {
    const res = await call('hr', 'POST', '', { ...SYNTHETIC, employeeCode: 'TEST-020', ...extra });
    assert.equal(res.status, 422, JSON.stringify(extra));
    assert.equal(res.body.code, 'VALIDATION_ERROR');
    assert.ok(res.body.fieldErrors[Object.keys(extra)[0]]);
  }
  assert.equal(await EmployeeRecordModel.countDocuments(), 0);
  const record = await createRecord();
  for (const extra of [{ employeeCode: 'TEST-777' }, { salary: 1 }, { createdBy: USERS.hr.id }]) {
    const res = await call('hr', 'PATCH', `/${record.id}`, { revision: 1, ...extra });
    assert.equal(res.status, 422, JSON.stringify(extra));
  }
  assert.equal((await EmployeeRecordModel.findById(record.id).lean()).employeeCode, 'TEST-001');
});

test('create rejects bad types, lengths, formats, enums and dates without echoing values', async () => {
  const cases = [
    [{ employeeCode: undefined }, 'employeeCode'],
    [{ employeeCode: 'A' }, 'employeeCode'],
    [{ employeeCode: 'BAD CODE!' }, 'employeeCode'],
    [{ employeeCode: { $ne: null } }, 'employeeCode'],
    [{ fullName: undefined }, 'fullName'],
    [{ fullName: '' }, 'fullName'],
    [{ fullName: 42 }, 'fullName'],
    [{ fullName: ['Test'] }, 'fullName'],
    [{ fullName: 'x'.repeat(121) }, 'fullName'],
    [{ fullName: 'Test\u202eEmployee' }, 'fullName'],
    [{ fullName: 'Test\nEmployee' }, 'fullName'],
    [{ workEmail: 'not-an-email' }, 'workEmail'],
    [{ workEmail: { $gt: '' } }, 'workEmail'],
    [{ employmentType: 'freelance' }, 'employmentType'],
    [{ status: 'deleted' }, 'status'],
    [{ status: null }, 'status'],
    [{ dateOfJoining: '2024-02-30' }, 'dateOfJoining'],
    [{ dateOfJoining: '01/04/2024' }, 'dateOfJoining'],
    [{ dateOfJoining: 1711929600000 }, 'dateOfJoining'],
    [{ dateOfJoining: '1900-01-01' }, 'dateOfJoining'],
    [{ dateOfExit: '2024-01-01' }, 'dateOfExit'],
  ];
  for (const [override, field] of cases) {
    const body = { ...SYNTHETIC, ...override };
    if (override[field] === undefined && field in override) delete body[field];
    const res = await call('hr', 'POST', '', body);
    assert.equal(res.status, 422, `${field}: ${JSON.stringify(override)}`);
    assert.ok(res.body.fieldErrors?.[field], `${field} error expected`);
    assert.ok(!JSON.stringify(res.body).includes('not-an-email'));
  }
  // (Non-object JSON such as null or a bare string is refused earlier by
  // express.json's strict mode; arrays reach the validator.)
  for (const body of [[], [SYNTHETIC]]) {
    const res = await fetch(baseUrl, { method: 'POST', headers: { 'x-test-user': 'hr', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(res.status, 422);
  }
  assert.equal(await EmployeeRecordModel.countDocuments(), 0);
});

test('duplicate employee codes are refused (case-insensitive input)', async () => {
  await createRecord();
  const res = await call('hr', 'POST', '', { ...SYNTHETIC, employeeCode: 'test-001', fullName: 'Test Employee 2' });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'EMPLOYEE_CODE_EXISTS');
  assert.equal(await EmployeeRecordModel.countDocuments(), 1);
});

test('list: summary fields only, search, status filter, pagination and strict query parameters', async () => {
  for (let i = 1; i <= 7; i += 1) {
    await createRecord({ employeeCode: `TEST-${String(i).padStart(3, '0')}`, fullName: `Test Employee ${i}`, workEmail: `e${i}@example.test`, status: i === 7 ? 'exited' : 'active' });
  }
  const page1 = await call('hr', 'GET', '?limit=3');
  assert.equal(page1.status, 200);
  assert.equal(page1.body.data.length, 3);
  assert.deepEqual(page1.body.meta, { page: 1, limit: 3, total: 7, totalPages: 3 });
  assert.deepEqual(Object.keys(page1.body.data[0]).sort(), ['department', 'designation', 'employeeCode', 'employmentType', 'fullName', 'id', 'status']);
  const page3 = await call('hr', 'GET', '?limit=3&page=3');
  assert.equal(page3.body.data.length, 1);

  const search = await call('hr', 'GET', `?q=${encodeURIComponent('Employee 5')}`);
  assert.deepEqual(search.body.data.map((r) => r.employeeCode), ['TEST-005']);
  const regexy = await call('hr', 'GET', `?q=${encodeURIComponent('.*')}`);
  assert.equal(regexy.body.data.length, 0, 'search terms are literal, not patterns');
  const byEmail = await call('hr', 'GET', `?q=${encodeURIComponent('e3@example.test')}`);
  assert.equal(byEmail.body.data.length, 0, 'work email is not a search field');
  const exited = await call('hr', 'GET', '?status=exited');
  assert.deepEqual(exited.body.data.map((r) => r.employeeCode), ['TEST-007']);
  const capped = await call('hr', 'GET', '?limit=1000');
  assert.equal(capped.body.meta.limit, 100);

  for (const query of ['?foo=1', '?status=deleted', '?status[$ne]=active', '?q[$regex]=.*', '?page=0', '?limit=-1', '?page=abc']) {
    const res = await call('hr', 'GET', query);
    assert.equal(res.status, 422, query);
  }
});

test('detail: malformed and unknown ids return the same 404', async () => {
  for (const id of ['not-an-id', String(new mongoose.Types.ObjectId()), '123']) {
    const res = await call('hr', 'GET', `/${id}`);
    assert.equal(res.status, 404, id);
    assert.equal(res.body.code, 'EMPLOYEE_RECORD_NOT_FOUND');
  }
});

test('update: revision-guarded, partial, clears optional fields, never silently overwrites', async () => {
  const record = await createRecord();
  const first = await call('hr', 'PATCH', `/${record.id}`, { revision: 1, designation: 'Senior Test Coordinator', workEmail: null });
  assert.equal(first.status, 200);
  assert.equal(first.body.data.revision, 2);
  assert.equal(first.body.data.designation, 'Senior Test Coordinator');
  assert.equal(first.body.data.workEmail, null);
  assert.equal(first.body.data.fullName, SYNTHETIC.fullName);

  const stale = await call('super', 'PATCH', `/${record.id}`, { revision: 1, designation: 'Stale edit' });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'EMPLOYEE_RECORD_CONFLICT');
  assert.equal((await EmployeeRecordModel.findById(record.id).lean()).designation, 'Senior Test Coordinator');

  const noRevision = await call('hr', 'PATCH', `/${record.id}`, { designation: 'X' });
  assert.equal(noRevision.status, 422);
  assert.ok(noRevision.body.fieldErrors.revision);
  const empty = await call('hr', 'PATCH', `/${record.id}`, { revision: 2 });
  assert.equal(empty.status, 422);
  const badDates = await call('hr', 'PATCH', `/${record.id}`, { revision: 2, status: 'exited', dateOfExit: '2023-01-01' });
  assert.equal(badDates.status, 422);
  assert.ok(badDates.body.fieldErrors.dateOfExit);

  const unchanged = await call('hr', 'PATCH', `/${record.id}`, { revision: 2, designation: 'Senior Test Coordinator' });
  assert.equal(unchanged.status, 200);
  assert.equal(unchanged.body.data.revision, 2, 'a no-op update does not bump the revision');

  const missing = await call('hr', 'PATCH', `/${String(new mongoose.Types.ObjectId())}`, { revision: 1, designation: 'X' });
  assert.equal(missing.status, 404);
});

test('update: two concurrent edits based on the same revision -- exactly one wins', async () => {
  const record = await createRecord();
  const results = await Promise.all([
    call('hr', 'PATCH', `/${record.id}`, { revision: 1, designation: 'Edit A' }),
    call('super', 'PATCH', `/${record.id}`, { revision: 1, department: 'Edit B' }),
  ]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [200, 409]);
  const stored = await EmployeeRecordModel.findById(record.id).lean();
  assert.equal(stored.revision, 2);
});

// --- Private documents -----------------------------------------------------------------

test('upload stores bytes in private storage only: never the media collection, no URL, opaque key', async () => {
  const record = await createRecord();
  const doc = await uploadPdf(record.id, '../../etc/Test Employee 1 letter.pdf');
  assert.deepEqual(Object.keys(doc).sort(), ['createdAt', 'filename', 'id', 'mimeType', 'size', 'uploadedByEmail']);
  assert.equal(doc.filename, 'Test Employee 1 letter.pdf');
  assert.ok(!JSON.stringify(doc).match(/https?:|storageKey|hr-documents\//));

  const collections = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name);
  assert.ok(!collections.includes('media') || (await mongoose.connection.collection('media').countDocuments()) === 0);
  const stored = await HrDocumentModel.findById(doc.id).lean();
  assert.equal(stored.url, undefined);
  assert.match(stored.storageKey, /^hr-documents\/[0-9a-f-]{36}$/);
  assert.ok(!stored.storageKey.includes('Test'), 'storage key carries no personal data');
  assert.equal(storage.objects.size, 1);
  assert.ok(storage.objects.get(stored.storageKey).buffer.equals(PDF));

  const list = await call('hr', 'GET', `/${record.id}/documents`);
  assert.equal(list.status, 200);
  assert.equal(list.body.data.length, 1);
  assert.ok(!JSON.stringify(list.body).match(/storageKey|sha256|https?:/));
});

test('upload validation: type allow-list, content sniffing, filename rules, size limit, single file only', async () => {
  const record = await createRecord();
  const refused = [
    [{ buffer: HTML, type: 'text/html', name: 'x.html' }, 415],
    [{ buffer: DOCX, type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'x.docx' }, 415],
    [{ buffer: Buffer.from('<svg/>'), type: 'image/svg+xml', name: 'x.svg' }, 415],
    [{ buffer: HTML, type: 'application/pdf', name: 'x.pdf' }, 415],
    [{ buffer: PNG, type: 'image/jpeg', name: 'x.jpg' }, 415],
    [{ buffer: PDF, type: 'application/pdf', name: 'x.png' }, 422],
    [{ buffer: PDF, type: 'application/pdf', name: 'payload.exe.pdf' }, 422],
    [{ buffer: PDF, type: 'application/pdf', name: 'noextension' }, 422],
    [{ buffer: Buffer.alloc(0), type: 'application/pdf', name: 'empty.pdf' }, 422],
    [{ buffer: Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]), type: 'application/pdf', name: 'big.pdf' }, 413],
    [{ buffer: PDF, type: 'application/pdf', name: 'x.pdf', fields: { department: 'public' } }, 422],
    [{ buffer: null, fields: { note: 'x' } }, 422],
    [{ buffer: null }, 422],
  ];
  for (const [input, status] of refused) {
    const res = await upload('hr', record.id, input);
    assert.equal(res.status, status, `${input.name} ${input.type} -> ${res.status} ${JSON.stringify(res.body)}`);
  }
  assert.equal(await HrDocumentModel.countDocuments(), 0);
  assert.equal(storage.objects.size, 0);

  assert.equal((await upload('hr', record.id, { buffer: PNG, type: 'image/png', name: 'scan.png' })).status, 201);
  assert.equal((await upload('hr', record.id, { buffer: JPEG, type: 'image/jpeg', name: 'scan.jpeg' })).status, 201);
  assert.equal((await upload('hr', String(new mongoose.Types.ObjectId()), { buffer: PDF, type: 'application/pdf', name: 'a.pdf' })).status, 404);
});

test('download streams through the endpoint with attachment, no-store and nosniff headers', async () => {
  const record = await createRecord();
  const doc = await uploadPdf(record.id, 'Test Employee 1 "offer"; letter ॐ.pdf');
  const res = await fetch(`${baseUrl}/${record.id}/documents/${doc.id}/download`, { headers: { 'x-test-user': 'hr' } });
  assert.equal(res.status, 200);
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(PDF));
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="[^"]+"; filename\*=UTF-8''/);
  assert.ok(!res.headers.get('content-disposition').includes('\\'));
  assert.equal(res.headers.get('cache-control'), 'no-store, private');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; sandbox");

  assert.equal(contentDispositionFor('a"b\\c;d%e.pdf'), `attachment; filename="abcde.pdf"; filename*=UTF-8''${encodeURIComponent('a"b\\c;d%e.pdf')}`);
});

test('download authorisation: a document is only reachable through its own record; bad ids are 404', async () => {
  const a = await createRecord();
  const b = await createRecord({ employeeCode: 'TEST-002', fullName: 'Test Employee 2' });
  const doc = await uploadPdf(a.id);
  assert.equal((await call('hr', 'GET', `/${b.id}/documents/${doc.id}/download`)).status, 404);
  assert.equal((await call('hr', 'GET', `/${a.id}/documents/not-an-id/download`)).status, 404);
  assert.equal((await call('hr', 'GET', `/${a.id}/documents/${String(new mongoose.Types.ObjectId())}/download`)).status, 404);
  assert.equal((await call('hr', 'GET', `/${b.id}/documents`)).body.data.length, 0);
});

test('download fails closed when the stored bytes do not match the recorded checksum', async () => {
  const record = await createRecord();
  const doc = await uploadPdf(record.id);
  const stored = await HrDocumentModel.findById(doc.id).lean();
  storage.objects.get(stored.storageKey).buffer = Buffer.from('%PDF-tampered');
  const res = await call('hr', 'GET', `/${record.id}/documents/${doc.id}/download`);
  assert.equal(res.status, 500);
  assert.equal(res.body.code, 'HR_DOCUMENT_INTEGRITY');
});

test('storage not configured: upload and download fail closed with 503, nothing stored or read', async () => {
  const record = await createRecord();
  const doc = await uploadPdf(record.id);
  setHrDocumentStorageAdapter(null);
  assert.equal(isHrDocumentStorageConfigured(), false);
  const up = await upload('hr', record.id, { buffer: PDF, type: 'application/pdf', name: 'b.pdf' });
  assert.equal(up.status, 503);
  assert.equal(up.body.code, 'HR_STORAGE_NOT_CONFIGURED');
  const down = await call('hr', 'GET', `/${record.id}/documents/${doc.id}/download`);
  assert.equal(down.status, 503);
  assert.equal(down.body.code, 'HR_STORAGE_NOT_CONFIGURED');
  assert.equal(await HrDocumentModel.countDocuments(), 1);
  // Access is still checked first: a refused caller gets 403, not 503.
  assert.equal((await upload('finance', record.id, { buffer: PDF, type: 'application/pdf', name: 'b.pdf' })).status, 403);
});

test('if metadata cannot be saved, the stored bytes are removed again', async () => {
  const record = await createRecord();
  const original = HrDocumentModel.create;
  HrDocumentModel.create = async () => { throw new Error('simulated metadata failure'); };
  try {
    const res = await upload('hr', record.id, { buffer: PDF, type: 'application/pdf', name: 'a.pdf' });
    assert.equal(res.status, 500);
  } finally {
    HrDocumentModel.create = original;
  }
  assert.equal(storage.objects.size, 0);
});

test('the in-memory storage adapter is refused outside the test runner; incomplete adapters are refused', () => {
  const saved = { ctx: process.env.NODE_TEST_CONTEXT, env: process.env.NODE_ENV };
  try {
    delete process.env.NODE_TEST_CONTEXT;
    process.env.NODE_ENV = 'production';
    assert.throws(() => setHrDocumentStorageAdapter(createInMemoryHrDocumentStorage()), /only be used by automated tests/);
  } finally {
    if (saved.ctx === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = saved.ctx;
    if (saved.env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = saved.env;
  }
  assert.throws(() => setHrDocumentStorageAdapter({ put() {} }), /must implement/);
  assert.throws(() => setHrDocumentStorageAdapter('s3://bucket'), /must implement/);
});

// --- Audit -----------------------------------------------------------------------------

test('every detail read, create, update, list, upload and download is audited without sensitive values', async () => {
  const record = await createRecord();
  await call('hr', 'GET', `/${record.id}`);
  await call('hr', 'PATCH', `/${record.id}`, { revision: 1, designation: 'Audited Designation Value' });
  await call('hr', 'GET', `?q=${encodeURIComponent('Secret Search Term')}`);
  const doc = await uploadPdf(record.id, 'Confidential Filename Test.pdf');
  await call('hr', 'GET', `/${record.id}/documents`);
  const dl = await fetch(`${baseUrl}/${record.id}/documents/${doc.id}/download`, { headers: { 'x-test-user': 'hr' } });
  assert.equal(dl.status, 200);
  await dl.arrayBuffer();

  const logs = await AuditLogModel.find({}).sort({ createdAt: 1, _id: 1 }).lean();
  const actions = logs.map((l) => l.action);
  for (const action of ['hr_records.created', 'hr_records.viewed', 'hr_records.updated', 'hr_records.listed', 'hr_documents.uploaded', 'hr_documents.listed', 'hr_documents.downloaded']) {
    assert.ok(actions.includes(action), `missing audit ${action}`);
  }
  const updated = logs.find((l) => l.action === 'hr_records.updated');
  assert.deepEqual(updated.details.changedFields, ['designation']);
  assert.equal(updated.targetId, record.id);
  const downloaded = logs.find((l) => l.action === 'hr_documents.downloaded');
  assert.equal(downloaded.targetId, doc.id);
  assert.equal(downloaded.actorEmail, USERS.hr.email);

  const serialized = JSON.stringify(logs);
  for (const secret of [
    SYNTHETIC.fullName, SYNTHETIC.workEmail, SYNTHETIC.designation, SYNTHETIC.department, 'Audited Designation Value',
    'Secret Search Term', 'Confidential Filename Test', 'synthetic test document body', 'hr-documents/', '2024-04-01',
  ]) {
    assert.ok(!serialized.includes(secret), `audit log must not contain "${secret}"`);
  }
});

test('sensitive JSON responses are marked no-store, private (list, detail, create, update, documents list, refusals)', async () => {
  const assertNoStore = (res, label) => {
    assert.equal(res.headers.get('cache-control'), 'no-store, private', `${label} Cache-Control`);
    assert.equal(res.headers.get('pragma'), 'no-cache', `${label} Pragma`);
  };
  const created = await call('hr', 'POST', '', { ...SYNTHETIC, employeeCode: 'TEST-NS1' });
  assert.equal(created.status, 201);
  assertNoStore(created, 'create');
  const id = created.body.data.id;
  const list = await call('hr', 'GET', '');
  assert.equal(list.status, 200);
  assertNoStore(list, 'list');
  const detail = await call('hr', 'GET', `/${id}`);
  assert.equal(detail.status, 200);
  assertNoStore(detail, 'detail');
  const updated = await call('hr', 'PATCH', `/${id}`, { revision: 1, designation: 'Changed Designation' });
  assert.equal(updated.status, 200);
  assertNoStore(updated, 'update');
  const docs = await call('hr', 'GET', `/${id}/documents`);
  assert.equal(docs.status, 200);
  assertNoStore(docs, 'documents list');
  assertNoStore(await call('admin', 'GET', `/${id}`), 'refusal');
});
