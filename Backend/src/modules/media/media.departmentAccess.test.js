// Department-scoped media access.
//
// Test-only harness: the REAL media admin and photo-processing routers and
// error handler behind a stub that sets req.user from a fixture (proposed
// department media permissions are exercised without approval or
// activation; the production cap is verified in media.departmentCap.test.js).
// All storage is mocked: mediaStorage.storeUpload never reaches S3 or disk,
// and S3 is not configured in tests, so delete never reaches S3 either.
// Throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { mediaAdminRouter } from './media.admin.routes.js';
import { photoProcessingAdminRouter } from '../photoProcessing/photoProcessing.admin.routes.js';
import { MediaModel } from './media.model.js';
import { mediaStorage } from './mediaStorage.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const ADMIN_PERMISSIONS = [
  'content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write',
  'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write',
];
const DEPT = ['media:department:read', 'media:department:upload'];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ADMIN_PERMISSIONS),
  finance: user('finance_admin', ['finance:dashboard', ...DEPT]),
  marketing: user('marketing_admin', ['marketing:dashboard', ...DEPT]),
  hr: user('hr_admin', ['hr:dashboard', ...DEPT]),
  blog: user('blog_editor', ['blog:dashboard', ...DEPT, 'media:shared-images:read']),
  blogReadOnly: user('blog_editor', ['blog:dashboard', 'media:department:read']),
  hrWithCoreMedia: user('hr_admin', ['media:read', 'media:write', '*']),
  customRoleWithDeptPermission: user('legacy_reviewer', DEPT),
};

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(64, 3)]);
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(64, 4)]);
const HTML = Buffer.from('<html><script>alert(1)</script></html>');

const legacyOwner = new mongoose.Types.ObjectId();
const FIXTURES = {
  'legacy-image': { kind: 'image', mimeType: 'image/png' },
  'legacy-pdf': { kind: 'pdf', mimeType: 'application/pdf' },
  'finance-pdf': { kind: 'pdf', mimeType: 'application/pdf', department: 'finance', visibility: 'public' },
  'finance-image': { kind: 'image', mimeType: 'image/png', department: 'finance', visibility: 'public' },
  'marketing-image': { kind: 'image', mimeType: 'image/png', department: 'marketing', visibility: 'public' },
  'hr-image': { kind: 'image', mimeType: 'image/jpeg', department: 'hr', visibility: 'public' },
  'blog-image': { kind: 'image', mimeType: 'image/png', department: 'blog', visibility: 'public' },
  'shared-legacy-image': { kind: 'image', mimeType: 'image/png', visibility: 'public', sharedWithDepartments: ['blog'], sharedBy: 'admin@example.test' },
  'shared-pdf-not-image': { kind: 'pdf', mimeType: 'application/pdf', visibility: 'public', sharedWithDepartments: ['blog'] },
  'shared-without-visibility': { kind: 'image', mimeType: 'image/png', sharedWithDepartments: ['blog'] },
};
const ids = {};
let mem;
let server;
let baseUrl;
let storeCalls;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  mock.method(mediaStorage, 'storeUpload', async (file) => {
    storeCalls.push({ originalname: file.originalname, mimetype: file.mimetype });
    const key = `media/test-${storeCalls.length}-${file.originalname}`;
    return { key, url: `https://cdn.example.test/${key}` };
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const key = req.get('x-test-user');
    if (key) req.user = USERS[key];
    next();
  });
  app.use('/api/v1/admin/media', mediaAdminRouter);
  app.use('/api/v1/admin/photo-processing', photoProcessingAdminRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/admin`;
});

after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  storeCalls = [];
  let n = 0;
  for (const [label, fields] of Object.entries(FIXTURES)) {
    n += 1;
    // Inserted directly (not via the model) so historical records carry no
    // new fields at all, exactly like existing production data.
    const result = await mongoose.connection.collection('media').insertOne({
      filename: `${label}.bin`,
      size: 10,
      storageKey: `media/${label}`,
      url: `https://cdn.example.test/media/${label}`,
      altText: '',
      uploadedBy: legacyOwner,
      uploadedByEmail: 'uploader@example.test',
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, n)),
      updatedAt: new Date(Date.UTC(2026, 0, 1, 0, n)),
      ...fields,
    });
    ids[label] = String(result.insertedId);
  }
});

async function call(who, method, path, body) {
  const headers = { 'x-test-user': who };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
async function upload(who, { buffer, type, name, fields = {}, query = '' }) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('file', new Blob([buffer], { type }), name);
  const res = await fetch(`${baseUrl}/media${query}`, { method: 'POST', headers: { 'x-test-user': who }, body: form });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
const labelsOf = (res) => res.body.data.map((m) => m.filename.replace(/\.bin$/, '')).sort();
const rawAll = () => mongoose.connection.collection('media').find({}).sort({ _id: 1 }).toArray();

// --- Lists, counts, pagination -------------------------------------------------------

test('each department lists only its own media; historical media without a department is never included', async () => {
  const expected = {
    finance: ['finance-image', 'finance-pdf'],
    marketing: ['marketing-image'],
    hr: ['hr-image'],
    blog: ['blog-image', 'shared-legacy-image'],
  };
  for (const [who, labels] of Object.entries(expected)) {
    const res = await call(who, 'GET', '/media?limit=100');
    assert.equal(res.status, 200, who);
    assert.deepEqual(labelsOf(res), labels, who);
    assert.equal(res.body.meta.total, labels.length, `${who} total`);
  }
});

test('the Blog Editor sees only explicitly shared PUBLIC IMAGES, not shared PDFs or items without explicit visibility', async () => {
  const visible = labelsOf(await call('blog', 'GET', '/media?limit=100'));
  assert.ok(visible.includes('shared-legacy-image'));
  for (const label of ['shared-pdf-not-image', 'shared-without-visibility', 'legacy-image', 'legacy-pdf']) assert.ok(!visible.includes(label), label);
});

test('shared images require media:shared-images:read: without it the Blog Editor sees only its own media, in the list and the detail view', async () => {
  const withoutPermission = labelsOf(await call('blogReadOnly', 'GET', '/media?limit=100'));
  assert.deepEqual(withoutPermission, ['blog-image']);
  assert.equal((await call('blogReadOnly', 'GET', `/media/${ids['shared-legacy-image']}`)).status, 404, 'indistinguishable from a missing item');
  // A core administrator shares another image: still invisible without the permission, visible with it.
  assert.equal((await call('admin', 'PATCH', `/media/${ids['legacy-image']}/sharing`, { sharedWithDepartments: ['blog'] })).status, 200);
  assert.ok(!labelsOf(await call('blogReadOnly', 'GET', '/media?limit=100')).includes('legacy-image'));
  assert.ok(labelsOf(await call('blog', 'GET', '/media?limit=100')).includes('legacy-image'));
  assert.equal((await call('blog', 'GET', `/media/${ids['legacy-image']}`)).status, 200);
  // The permission never widens another department.
  const hrWithShared = { ...USERS.hr, permissions: [...USERS.hr.permissions, 'media:shared-images:read'] };
  USERS.hrWithShared = hrWithShared;
  try {
    assert.ok(!labelsOf(await call('hrWithShared', 'GET', '/media?limit=100')).includes('legacy-image'));
  } finally {
    delete USERS.hrWithShared;
  }
});

test('pagination and counts apply after the scope; filters cannot widen it', async () => {
  const p1 = await call('finance', 'GET', '/media?limit=1&page=1');
  const p2 = await call('finance', 'GET', '/media?limit=1&page=2');
  const p3 = await call('finance', 'GET', '/media?limit=1&page=3');
  assert.deepEqual([p1, p2, p3].map((p) => p.body.meta.total), [2, 2, 2]);
  assert.deepEqual([...labelsOf(p1), ...labelsOf(p2)].sort(), ['finance-image', 'finance-pdf']);
  assert.deepEqual(p3.body.data, []);
  assert.deepEqual(labelsOf(await call('finance', 'GET', '/media?kind=pdf')), ['finance-pdf']);
  assert.deepEqual(labelsOf(await call('marketing', 'GET', '/media?kind=pdf')), []);
});

test('query injection, repeated values, unknown parameters and unsupported kinds are refused', async () => {
  for (const query of ['?kind[$ne]=pdf', '?kind=image&kind=pdf', '?department=finance', '?q[$ne]=finance', '?q=a&q=b', '?search=x', '?kind=document', '?page[$gt]=0', '?$where=1']) {
    assert.equal((await call('marketing', 'GET', `/media${query}`)).status, 422, query);
  }
});

// --- Detail ---------------------------------------------------------------------------

test('detail: own media and explicitly shared images only; everything else is an indistinguishable 404', async () => {
  const own = await call('hr', 'GET', `/media/${ids['hr-image']}`);
  assert.equal(own.status, 200);
  assert.equal(own.body.data.department, 'hr');
  const shared = await call('blog', 'GET', `/media/${ids['shared-legacy-image']}`);
  assert.equal(shared.status, 200);
  assert.equal(shared.body.data.shared, true);
  assert.ok(!('uploadedByEmail' in shared.body.data) && !('sharedBy' in shared.body.data), 'no ownership/sharing metadata on shared items');
  const missing = await call('hr', 'GET', `/media/${new mongoose.Types.ObjectId()}`);
  assert.equal(missing.status, 404);
  for (const id of [ids['finance-pdf'], ids['legacy-image'], ids['blog-image'], ids['shared-legacy-image'], 'not-an-id', '123456789012', '%7B%24ne%3A1%7D']) {
    const res = await call('hr', 'GET', `/media/${id}`);
    assert.equal(res.status, 404, id);
    assert.deepEqual(res.body, missing.body, id);
  }
});

// --- Uploads ---------------------------------------------------------------------------

test('department uploads are stamped by the server with the uploader\'s department and public visibility', async () => {
  for (const [who, department, buffer, type, name] of [
    ['finance', 'finance', PDF, 'application/pdf', 'Annual Report 2025.pdf'],
    ['marketing', 'marketing', PDF, 'application/pdf', 'newsletter.pdf'],
    ['hr', 'hr', JPEG, 'image/jpeg', 'team-photo.JPG'],
    ['blog', 'blog', PNG, 'image/png', 'cover.png'],
  ]) {
    const res = await upload(who, { buffer, type, name, fields: { altText: ' Alt ' } });
    assert.equal(res.status, 201, `${who}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.data.department, department);
    assert.equal(res.body.data.visibility, 'public');
    assert.equal(res.body.data.altText, 'Alt');
    const stored = await MediaModel.findById(res.body.data._id).lean();
    assert.equal(stored.department, department);
    assert.equal(stored.uploadedByEmail, `${who === 'hr' ? 'hr_admin' : who === 'blog' ? 'blog_editor' : `${who}_admin`}@example.test`);
    assert.equal(stored.sharedWithDepartments, undefined);
  }
  assert.equal(storeCalls.length, 4, 'storage is only ever reached through the mocked storage step');
});

test('client-supplied ownership, visibility, sharing or storage fields are refused and nothing is stored', async () => {
  for (const fields of [
    { department: 'marketing' }, { visibility: 'public' }, { sharedWithDepartments: 'blog' }, { uploadedBy: String(legacyOwner) },
    { uploadedByEmail: 'x@example.test' }, { storageKey: 'media/x' }, { url: 'https://evil.example/x' }, { kind: 'image' }, { altText: 'ok', department: 'hr' },
  ]) {
    const res = await upload('finance', { buffer: PNG, type: 'image/png', name: 'a.png', fields });
    assert.equal(res.status, 403, JSON.stringify(fields));
    assert.equal(res.body.code, 'FIELD_FORBIDDEN');
  }
  assert.equal((await upload('finance', { buffer: PNG, type: 'image/png', name: 'a.png', query: '?department=marketing' })).status, 422);
  assert.equal(storeCalls.length, 0);
  assert.equal(await MediaModel.countDocuments({ department: 'marketing', filename: 'a.png' }), 0);
});

test('extension and type must agree; names are sanitised; paths and executable names are refused', async () => {
  const cases = [
    ['photo.pdf', PNG, 'image/png', 422], ['photo.html', PNG, 'image/png', 422], ['photo.png.exe', PNG, 'image/png', 422],
    ['noextension', PNG, 'image/png', 422], ['.png', PNG, 'image/png', 422], ['report.pdf.png', PDF, 'application/pdf', 422],
  ];
  for (const [name, buffer, type, status] of cases) {
    const res = await upload('marketing', { buffer, type, name });
    assert.equal(res.status, status, name);
    assert.equal(res.body.code, 'INVALID_FILENAME', name);
  }
  const traversal = await upload('marketing', { buffer: PNG, type: 'image/png', name: '..\\..\\windows\\evil<script>.png' });
  assert.equal(traversal.status, 201);
  assert.equal(traversal.body.data.filename, 'evilscript.png');
  assert.equal(storeCalls.at(-1).originalname, 'evilscript.png', 'the stored object key is built from the sanitised name');
});

test('declared type must match the actual content; active content and unsupported types are refused', async () => {
  const mismatch = await upload('blog', { buffer: HTML, type: 'image/png', name: 'x.png' });
  assert.equal(mismatch.status, 422);
  assert.equal(mismatch.body.code, 'FILE_CONTENT_MISMATCH');
  for (const [type, name] of [['text/html', 'x.html'], ['image/svg+xml', 'x.svg'], ['application/javascript', 'x.js'], ['application/x-msdownload', 'x.exe']]) {
    const res = await upload('blog', { buffer: HTML, type, name });
    assert.equal(res.status, 422, type);
    assert.equal(res.body.code, 'UNSUPPORTED_FILE_TYPE', type);
  }
  assert.equal(storeCalls.length, 0);
});

test('existing file size limits still apply', async () => {
  const big = Buffer.concat([PNG, Buffer.alloc(15 * 1024 * 1024 + 1)]);
  const res = await upload('blog', { buffer: big, type: 'image/png', name: 'big.png' });
  assert.equal(res.status, 413);
  assert.equal(storeCalls.length, 0);
});

test('HR cannot upload documents of any kind (confidential documents are blocked), only images', async () => {
  for (const [buffer, type, name] of [
    [PDF, 'application/pdf', 'contract.pdf'],
    [DOCX, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'offer-letter.docx'],
    [Buffer.from('a,b'), 'text/csv', 'salaries.csv'],
  ]) {
    const res = await upload('hr', { buffer, type, name });
    assert.equal(res.status, 403, type);
    assert.equal(res.body.code, 'CONFIDENTIAL_UPLOAD_BLOCKED', type);
  }
  assert.equal(storeCalls.length, 0);
});

test('the Blog Editor can upload images only; Finance and Marketing only images and PDFs', async () => {
  const blogPdf = await upload('blog', { buffer: PDF, type: 'application/pdf', name: 'x.pdf' });
  assert.equal(blogPdf.status, 403);
  assert.equal(blogPdf.body.code, 'FILE_TYPE_NOT_PERMITTED');
  for (const who of ['finance', 'marketing']) {
    const docx = await upload(who, { buffer: DOCX, type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'x.docx' });
    assert.equal(docx.status, 403, who);
    assert.equal(docx.body.code, 'FILE_TYPE_NOT_PERMITTED');
  }
  assert.equal((await upload('blogReadOnly', { buffer: PNG, type: 'image/png', name: 'x.png' })).status, 403, 'read-only cannot upload');
  assert.equal(storeCalls.length, 0);
});

// --- Shared and core-only operations --------------------------------------------------

test('departments cannot delete, share, re-share or photo-process any media, whatever permissions their session carries', async () => {
  const before = await rawAll();
  for (const who of ['finance', 'marketing', 'hr', 'blog', 'hrWithCoreMedia']) {
    for (const label of ['finance-pdf', 'blog-image', 'shared-legacy-image', 'legacy-image', 'hr-image']) {
      assert.equal((await call(who, 'DELETE', `/media/${ids[label]}`)).status, 403, `${who} delete ${label}`);
      assert.equal((await call(who, 'PATCH', `/media/${ids[label]}/sharing`, { sharedWithDepartments: ['blog'] })).status, 403, `${who} share ${label}`);
    }
    assert.equal((await call(who, 'POST', '/photo-processing', {})).status, 403, `${who} photo-processing`);
    assert.equal((await call(who, 'GET', `/photo-processing/${ids['hr-image']}`)).status, 403, `${who} photo-processing status`);
  }
  assert.deepEqual(await rawAll(), before, 'no media record changed');
});

test('department roles never reach core handlers, even with broad media permissions in the session', async () => {
  const res = await call('hrWithCoreMedia', 'GET', '/media');
  assert.equal(res.status, 403, 'a department role without its department permission is refused, not routed to the unrestricted list');
  assert.equal((await call('customRoleWithDeptPermission', 'GET', '/media')).status, 403);
  assert.equal((await upload('customRoleWithDeptPermission', { buffer: PNG, type: 'image/png', name: 'x.png' })).status, 403);
});

test('core administrators share and unshare images with the Blog Editor; only images can be shared', async () => {
  const shared = await call('admin', 'PATCH', `/media/${ids['legacy-image']}/sharing`, { sharedWithDepartments: ['blog'] });
  assert.equal(shared.status, 200);
  assert.deepEqual(shared.body.data.sharedWithDepartments, ['blog']);
  assert.equal(shared.body.data.sharedBy, 'admin@example.test');
  assert.ok(labelsOf(await call('blog', 'GET', '/media?limit=100')).includes('legacy-image'));
  assert.equal((await call('admin', 'PATCH', `/media/${ids['legacy-pdf']}/sharing`, { sharedWithDepartments: ['blog'] })).status, 422);
  for (const body of [{ sharedWithDepartments: ['finance'] }, { sharedWithDepartments: 'blog' }, { sharedWithDepartments: ['blog', 'blog'] }, { sharedWithDepartments: ['blog'], department: 'hr' }]) {
    assert.equal((await call('admin', 'PATCH', `/media/${ids['legacy-image']}/sharing`, body)).status, 422, JSON.stringify(body));
  }
  const unshared = await call('super', 'PATCH', `/media/${ids['legacy-image']}/sharing`, { sharedWithDepartments: [] });
  assert.equal(unshared.status, 200);
  assert.ok(!labelsOf(await call('blog', 'GET', '/media?limit=100')).includes('legacy-image'));
});

// --- Core administrators unchanged and public URLs preserved ------------------------------

test('Admin and Super Admin keep the existing list (all media, unpaginated array), upload and delete behaviour', async () => {
  for (const who of ['admin', 'super']) {
    const list = await call(who, 'GET', '/media');
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, Object.keys(FIXTURES).length);
    assert.equal(list.body.meta, undefined, 'core list response shape unchanged');
    assert.equal((await call(who, 'GET', `/media/${ids['legacy-pdf']}`)).status, 200);
  }
  const up = await upload('admin', { buffer: PNG, type: 'image/png', name: 'core.png', fields: { altText: 'x' } });
  assert.equal(up.status, 201);
  assert.equal(up.body.data.department, undefined, 'core uploads carry no department');
  const del = await call('admin', 'DELETE', `/media/${ids['legacy-pdf']}`);
  assert.equal(del.status, 200);
  assert.equal(await MediaModel.countDocuments({ _id: ids['legacy-pdf'] }), 0);
});

test('existing media records, ids, storage keys and public URLs are unchanged by department access', async () => {
  const before = await rawAll();
  await call('finance', 'GET', '/media');
  await call('blog', 'GET', `/media/${ids['shared-legacy-image']}`);
  await upload('blog', { buffer: PNG, type: 'image/png', name: 'new.png' });
  await call('hr', 'DELETE', `/media/${ids['hr-image']}`);
  const after = (await rawAll()).filter((doc) => before.some((b) => String(b._id) === String(doc._id)));
  assert.deepEqual(after, before);
  for (const doc of after) assert.equal(doc.url, `https://cdn.example.test/${doc.storageKey}`);
});
