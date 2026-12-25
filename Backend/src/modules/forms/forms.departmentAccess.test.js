// Department-scoped form submission access.
//
// Test-only harness: the REAL forms admin router, public forms router and
// error handler behind a stub that sets req.user from a fixture, so the
// proposed department forms permissions are exercised without approving or
// activating them (the production cap is verified in
// forms.departmentCap.test.js). Throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { formsAdminRouter } from './forms.admin.routes.js';
import { formsRouter } from './forms.routes.js';
import { FormSubmissionModel } from './formSubmission.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const ADMIN_PERMISSIONS = [
  'content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write',
  'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write',
];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ADMIN_PERMISSIONS),
  hr: user('hr_admin', ['hr:dashboard', 'forms:hr:read', 'forms:hr:update']),
  hrReadOnly: user('hr_admin', ['hr:dashboard', 'forms:hr:read']),
  hrWithCoreForms: user('hr_admin', ['forms:read', 'forms:write']),
  marketing: user('marketing_admin', ['marketing:dashboard', 'forms:marketing:read', 'forms:marketing:update']),
  finance: user('finance_admin', ['finance:dashboard', 'forms:finance:read', 'forms:finance:update']),
  blog: user('blog_editor', ['blog:dashboard', 'blog:read', 'blog:write']),
  customRoleWithDeptPermission: user('legacy_reviewer', ['forms:hr:read', 'forms:hr:update']),
};

// label -> submission. Labels are stored in values.name for identification.
const FIXTURES = {
  careers: { formKey: 'contact', values: { subject: 'Careers' } },
  'careers-role': { formKey: 'contact', values: { subject: 'Careers: Editor' } },
  internships: { formKey: 'contact', values: { subject: 'Internships - Design' } },
  'volunteering-subject': { formKey: 'contact', values: { subject: 'Volunteering' } },
  'volunteering-reason': { formKey: 'contact', values: { reason: 'Volunteering' } },
  'press-subject': { formKey: 'contact', values: { subject: 'Press & media' } },
  'press-reason': { formKey: 'contact', values: { reason: 'Media & Press' } },
  testimonial: { formKey: 'contact', values: { subject: 'Testimonial submission' } },
  institutional: { formKey: 'contact', values: { subject: 'Institutional partnership' } },
  newsletter: { formKey: 'newsletter', values: { email: 'n@example.test' } },
  corpus: { formKey: 'contact', values: { subject: 'Corpus fund' } },
  'donation-reason': { formKey: 'contact', values: { reason: 'Donation query' } },
  'csr-subject': { formKey: 'contact', values: { subject: 'CSR partnership' } },
  'csr-reason': { formKey: 'contact', values: { reason: 'CSR partnership' } },
  'csr-enquiry': { formKey: 'csr-enquiry', values: { subject: 'Careers', projectOfInterest: 'x' } },
  'general-subject': { formKey: 'contact', values: { subject: 'General inquiry' } },
  'general-reason': { formKey: 'contact', values: { reason: 'General' } },
  'unknown-reason': { formKey: 'contact', values: { reason: 'Payment problem' } },
  'unknown-key': { formKey: 'made-up', values: { subject: 'Careers' } },
  'no-subject': { formKey: 'contact', values: {} },
};
const SCOPE = {
  hr: ['careers', 'careers-role', 'internships', 'volunteering-reason', 'volunteering-subject'],
  marketing: ['institutional', 'newsletter', 'press-reason', 'press-subject', 'testimonial'],
  finance: ['corpus', 'donation-reason'],
};
const CORE_ONLY = ['csr-subject', 'csr-reason', 'csr-enquiry', 'general-subject', 'general-reason', 'unknown-reason', 'unknown-key', 'no-subject'];

let mem;
let server;
let baseUrl;
const ids = {};

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const key = req.get('x-test-user');
    if (key) req.user = USERS[key];
    next();
  });
  app.use('/api/v1/admin/forms', formsAdminRouter);
  app.use('/api/v1/forms', formsRouter);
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
  let minute = 0;
  for (const [label, fixture] of Object.entries(FIXTURES)) {
    minute += 1;
    const doc = await FormSubmissionModel.create({
      formKey: fixture.formKey,
      values: { name: label, email: `${label}@example.test`, message: 'm', ...fixture.values },
      submittedAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
    });
    ids[label] = String(doc._id);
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
const list = (who, query = '') => call(who, 'GET', `/admin/forms${query}`);
const labelsOf = (res) => res.body.data.map((s) => s.values.name).sort();
const rawById = (label) => mongoose.connection.collection('formsubmissions').findOne({ _id: new mongoose.Types.ObjectId(ids[label]) });

// --- Lists, counts and pagination ------------------------------------------------

test('each department lists exactly its own submissions, with an accurate scoped total', async () => {
  for (const [who, expected] of Object.entries(SCOPE)) {
    const res = await list(who, '?limit=100');
    assert.equal(res.status, 200, who);
    assert.deepEqual(labelsOf(res), [...expected].sort(), who);
    assert.equal(res.body.meta.total, expected.length, `${who} total`);
  }
});

test('CSR, general, unknown and unrecognised submissions are visible to no department', async () => {
  for (const who of Object.keys(SCOPE)) {
    const visible = labelsOf(await list(who, '?limit=100'));
    for (const label of CORE_ONLY) assert.ok(!visible.includes(label), `${who} sees ${label}`);
  }
});

test('pagination and counts are applied after the scope (no out-of-scope rows or totals leak)', async () => {
  const page1 = await list('hr', '?limit=2&page=1');
  const page2 = await list('hr', '?limit=2&page=2');
  const page3 = await list('hr', '?limit=2&page=3');
  const page9 = await list('hr', '?limit=2&page=9');
  for (const page of [page1, page2, page3, page9]) assert.equal(page.body.meta.total, 5);
  assert.deepEqual([page1, page2, page3].map((p) => p.body.data.length), [2, 2, 1]);
  assert.deepEqual([...labelsOf(page1), ...labelsOf(page2), ...labelsOf(page3)].sort(), [...SCOPE.hr].sort());
  assert.deepEqual(page9.body.data, []);
  const hugeLimit = await list('hr', '?limit=100000&page=-5');
  assert.equal(hugeLimit.body.meta.limit, 100);
  assert.deepEqual(labelsOf(hugeLimit), [...SCOPE.hr].sort());
});

test('user-supplied filters narrow but never widen the department scope', async () => {
  const empty = [
    '?formKey=csr-enquiry', '?formKey=made-up', '?formKey=newsletter', '?category=general-inquiry', '?category=other-unknown',
    '?category=csr-partnership', '?category=press-media', '?category=donation-enquiry',
  ];
  for (const query of empty) {
    const res = await list('hr', query);
    assert.equal(res.status, 200, query);
    assert.deepEqual(res.body.data, [], query);
    assert.equal(res.body.meta.total, 0, query);
  }
  assert.deepEqual(labelsOf(await list('hr', '?category=careers')), ['careers', 'careers-role']);
  assert.deepEqual(labelsOf(await list('hr', '?category=volunteering')), ['volunteering-reason', 'volunteering-subject']);
  assert.deepEqual(labelsOf(await list('finance', '?category=donation-enquiry')), ['donation-reason']);
  assert.deepEqual(labelsOf(await list('marketing', '?formKey=newsletter')), ['newsletter']);
});

// 'q' is now the approved scoped search parameter (departmentSearch.test.js);
// operator-shaped or repeated 'q' values are still refused.
test('operator injection, repeated values, unapproved search parameters and unknown parameters are refused', async () => {
  const refused = [
    '?formKey[$ne]=x', '?formKey[$regex]=.*', '?category[$in][]=careers', '?status[$ne]=new', '?formKey=contact&formKey=csr-enquiry',
    '?category=careers&category=general-inquiry', '?q[$ne]=careers', '?q=a&q=b', '?search=careers', '?values.subject=Careers', '?$where=1', '?category=__proto__',
    '?dateFrom[$gt]=2020-01-01',
  ];
  for (const query of refused) {
    const res = await list('hr', query);
    assert.equal(res.status, 422, query);
  }
});

// --- Detail -------------------------------------------------------------------------

test('in-scope details are returned; out-of-scope, missing and malformed ids all return the same 404', async () => {
  const ok = await call('hr', 'GET', `/admin/forms/${ids.careers}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.values.name, 'careers');
  const missing = await call('hr', 'GET', `/admin/forms/${new mongoose.Types.ObjectId()}`);
  assert.equal(missing.status, 404);
  for (const id of [ids['csr-subject'], ids['general-reason'], ids.newsletter, ids.corpus, 'not-an-id', '123456789012', '%7B%22%24ne%22%3A1%7D']) {
    const res = await call('hr', 'GET', `/admin/forms/${id}`);
    assert.equal(res.status, 404, id);
    assert.deepEqual(res.body, missing.body, `${id} must be indistinguishable from a missing record`);
  }
});

// --- Updates --------------------------------------------------------------------------

test('a department can update status and append a note on its own submissions only', async () => {
  const res = await call('hr', 'PATCH', `/admin/forms/${ids.careers}`, { status: 'handled', note: 'Shortlisted' });
  assert.equal(res.status, 200);
  const doc = await rawById('careers');
  assert.equal(doc.status, 'handled');
  assert.equal(doc.handledBy, 'hr_admin@example.test');
  assert.match(doc.notes, /hr_admin@example\.test\] Shortlisted$/);
  await call('hr', 'PATCH', `/admin/forms/${ids.careers}`, { note: 'Interview booked' });
  assert.equal((await rawById('careers')).notes.split('\n').length, 2, 'notes are appended, never overwritten');
});

test('changes to form key, values, subject, category or other fields are refused and nothing is written', async () => {
  const before = await rawById('careers');
  for (const body of [
    { formKey: 'newsletter' }, { values: { subject: 'General inquiry' } }, { 'values.subject': 'General inquiry' },
    { category: 'general-inquiry' }, { subject: 'x' }, { status: 'handled', formKey: 'contact' }, { notes: 'overwrite' },
    { handledBy: 'someone' }, { _id: ids.corpus }, { status: 'handled', $set: { formKey: 'x' } },
  ]) {
    const res = await call('hr', 'PATCH', `/admin/forms/${ids.careers}`, body);
    assert.equal(res.status, 403, JSON.stringify(body));
    assert.equal(res.body.code, 'FIELD_FORBIDDEN');
  }
  assert.deepEqual(await rawById('careers'), before);
});

test('updates outside the scope return 404 and change nothing; read-only and invalid updates are refused', async () => {
  for (const label of ['csr-subject', 'corpus', 'general-reason', 'newsletter']) {
    const before = await rawById(label);
    const res = await call('hr', 'PATCH', `/admin/forms/${ids[label]}`, { status: 'handled' });
    assert.equal(res.status, 404, label);
    assert.deepEqual(await rawById(label), before, label);
  }
  assert.equal((await call('hrReadOnly', 'PATCH', `/admin/forms/${ids.careers}`, { status: 'handled' })).status, 403);
  assert.equal((await call('hr', 'PATCH', `/admin/forms/${ids.careers}`, { status: 'archived' })).status, 422);
  assert.equal((await call('hr', 'PATCH', `/admin/forms/${ids.careers}`, { note: '   ' })).status, 422);
  assert.equal((await call('hr', 'PATCH', `/admin/forms/${ids.careers}`, {})).status, 422);
  assert.equal((await rawById('careers')).status, 'new');
});

// --- Role restrictions ---------------------------------------------------------------

test('the Blog Editor, department roles without forms permissions and other roles are refused everywhere', async () => {
  for (const who of ['blog', 'hrWithCoreForms', 'customRoleWithDeptPermission']) {
    assert.equal((await list(who)).status, 403, who);
    assert.equal((await call(who, 'GET', `/admin/forms/${ids.careers}`)).status, 403, who);
    assert.equal((await call(who, 'PATCH', `/admin/forms/${ids.careers}`, { status: 'handled' })).status, 403, who);
  }
});

// --- Core administrators unchanged ------------------------------------------------------

test('Admin and Super Admin keep full list, detail, update and filtering behaviour', async () => {
  for (const who of ['admin', 'super']) {
    const all = await list(who, '?limit=100');
    assert.equal(all.status, 200);
    assert.equal(all.body.meta.total, Object.keys(FIXTURES).length);
    assert.equal((await call(who, 'GET', `/admin/forms/${ids['csr-enquiry']}`)).status, 200);
    assert.deepEqual(labelsOf(await list(who, '?formKey=csr-enquiry')), ['csr-enquiry']);
    assert.deepEqual(labelsOf(await list(who, '?category=careers')), ['careers', 'careers-role', 'csr-enquiry', 'unknown-key'], 'existing subject-based category filter is unchanged (formKey-agnostic)');
    assert.equal((await list(who, '?q=anything')).status, 200, 'unknown parameters are still ignored for core administrators, as before');
  }
  const res = await call('admin', 'PATCH', `/admin/forms/${ids['csr-subject']}`, { status: 'handled', note: 'Core note' });
  assert.equal(res.status, 200);
  assert.equal((await rawById('csr-subject')).handledBy, 'admin@example.test');
});

test('core administrators see /contact page reasons classified, and unknown reasons stay Other/Unknown', async () => {
  assert.deepEqual(labelsOf(await list('admin', '?category=press-media')), ['press-reason', 'press-subject']);
  assert.deepEqual(labelsOf(await list('admin', '?category=general-inquiry')), ['general-reason', 'general-subject']);
  assert.deepEqual(labelsOf(await list('admin', '?category=donation-enquiry')), ['donation-reason']);
  assert.deepEqual(labelsOf(await list('admin', '?category=other-unknown&limit=100')), ['newsletter', 'no-subject', 'unknown-reason']);
});

// --- Public submission compatibility ----------------------------------------------------

test('public /contact page and pop-up submissions are accepted and stored exactly as sent, then routed by category', async () => {
  const contactPage = { values: { name: 'Asha', email: 'asha@example.test', reason: 'Volunteering', message: 'I would like to help.' }, sourceUrl: '/contact' };
  const popup = { values: { name: 'Ravi', email: 'ravi@example.test', message: 'Open application', subject: 'Careers' } };
  for (const payload of [contactPage, popup]) {
    const res = await fetch(`${baseUrl}/forms/contact/submissions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    assert.equal(res.status, 201);
    const { submissionId } = (await res.json()).data;
    const stored = await mongoose.connection.collection('formsubmissions').findOne({ _id: new mongoose.Types.ObjectId(submissionId) });
    assert.deepEqual(stored.values, payload.values, 'values are stored unchanged (no reclassification is written)');
    assert.equal(stored.formKey, 'contact');
  }
  const hr = labelsOf(await list('hr', '?limit=100'));
  assert.ok(hr.includes('Asha') && hr.includes('Ravi'));
});

// --- Attachments ------------------------------------------------------------------------

test('form submissions have no attachment storage: the schema has no file fields and the public endpoint is JSON-only', async () => {
  const paths = Object.keys(FormSubmissionModel.schema.paths).sort();
  assert.deepEqual(paths, ['__v', '_id', 'consent', 'createdAt', 'formKey', 'handledBy', 'notes', 'notificationSent', 'sourceUrl', 'status', 'submittedAt', 'updatedAt', 'values']);
  const form = new FormData();
  form.append('formKey', 'contact');
  form.append('file', new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), 'cv.pdf');
  const before = await FormSubmissionModel.countDocuments();
  const res = await fetch(`${baseUrl}/forms/contact/submissions`, { method: 'POST', body: form });
  assert.ok(res.status >= 400 && res.status < 500, `multipart upload must be refused, got ${res.status}`);
  assert.equal(await FormSubmissionModel.countDocuments(), before, 'nothing stored from a multipart upload');
});
