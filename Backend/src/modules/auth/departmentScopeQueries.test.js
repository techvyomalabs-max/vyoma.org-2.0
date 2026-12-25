// Query semantics of the department form and media scope filters, executed
// against a throwaway in-memory MongoDB owned by this file only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { buildFormScopeFilter, constrainFormFilter, buildMediaListFilter } from './departmentScopes.js';

let mem;
let submissions;
let media;

const subjectSubmission = (label, subject, formKey = 'contact') => ({ label, formKey, values: { subject }, status: 'new' });

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  submissions = mongoose.connection.collection('scope_test_submissions');
  media = mongoose.connection.collection('scope_test_media');
  await submissions.insertMany([
    subjectSubmission('careers', 'Careers'),
    subjectSubmission('internships', 'Internships'),
    subjectSubmission('volunteering', 'Volunteering'),
    subjectSubmission('press', 'Press & media'),
    subjectSubmission('testimonial', 'Testimonial submission'),
    subjectSubmission('institutional', 'Institutional partnership'),
    subjectSubmission('corpus', 'Corpus fund'),
    subjectSubmission('csr-partnership', 'CSR partnership'),
    subjectSubmission('general', 'General inquiry'),
    subjectSubmission('unknown-subject', 'Something else'),
    { label: 'no-subject', formKey: 'contact', values: {}, status: 'new' },
    { label: 'array-subject', formKey: 'contact', values: { subject: ['Careers'] }, status: 'new' },
    { label: 'newsletter', formKey: 'newsletter', values: { email: 'a@example.test' }, status: 'new' },
    { label: 'csr-enquiry', formKey: 'csr-enquiry', values: { subject: 'Careers' }, status: 'new' },
    { label: 'unknown-key-careers-subject', formKey: 'made-up', values: { subject: 'Careers' }, status: 'new' },
  ]);
  await media.insertMany([
    { label: 'legacy-null', kind: 'image', department: null },
    { label: 'legacy-missing', kind: 'image' },
    { label: 'finance-pdf', kind: 'pdf', department: 'finance', visibility: 'public' },
    { label: 'hr-image', kind: 'image', department: 'hr', visibility: 'public' },
    { label: 'blog-image', kind: 'image', department: 'blog', visibility: 'public' },
    { label: 'shared-with-blog', kind: 'image', department: null, visibility: 'public', sharedWithDepartments: ['blog'] },
    { label: 'shared-with-blog-but-pdf', kind: 'pdf', department: null, visibility: 'public', sharedWithDepartments: ['blog'] },
    { label: 'shared-with-blog-but-private', kind: 'image', department: 'hr', visibility: 'private', sharedWithDepartments: ['blog'] },
    { label: 'shared-with-marketing', kind: 'image', department: null, visibility: 'public', sharedWithDepartments: ['marketing'] },
  ]);
});

after(async () => {
  await mongoose.disconnect();
  await mem.stop();
});

async function labels(collection, filter) {
  return (await collection.find(filter).toArray()).map((doc) => doc.label).sort();
}

test('HR sees only careers, internship and volunteering contact submissions', async () => {
  assert.deepEqual(await labels(submissions, buildFormScopeFilter('hr_admin')), ['careers', 'internships', 'volunteering']);
});

test('Marketing sees newsletter, press, testimonial and institutional-partnership submissions only', async () => {
  assert.deepEqual(await labels(submissions, buildFormScopeFilter('marketing_admin')), ['institutional', 'newsletter', 'press', 'testimonial']);
});

test('Finance sees corpus-fund submissions only; CSR remains excluded pending an ownership decision', async () => {
  assert.deepEqual(await labels(submissions, buildFormScopeFilter('finance_admin')), ['corpus']);
});

test('the Blog Editor sees no submissions at all', async () => {
  assert.deepEqual(await labels(submissions, buildFormScopeFilter('blog_editor')), []);
});

test('unknown, ambiguous, CSR and non-contact keys with a matching subject stay with core administrators', async () => {
  const visibleToAnyDepartment = new Set();
  for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']) {
    for (const label of await labels(submissions, buildFormScopeFilter(roleKey))) visibleToAnyDepartment.add(label);
  }
  for (const label of ['csr-partnership', 'general', 'unknown-subject', 'no-subject', 'array-subject', 'csr-enquiry', 'unknown-key-careers-subject']) {
    assert.ok(!visibleToAnyDepartment.has(label), label);
  }
});

test('a user-supplied filter can narrow but never widen the department scope', async () => {
  const widening = [
    {},
    { formKey: 'csr-enquiry' },
    { $or: [{}, { formKey: { $exists: true } }] },
    { label: { $in: ['general', 'csr-partnership', 'careers'] } },
    { $where: undefined },
  ];
  for (const userFilter of widening) {
    const filter = constrainFormFilter('hr_admin', JSON.parse(JSON.stringify(userFilter)));
    const result = await labels(submissions, filter);
    for (const label of result) assert.ok(['careers', 'internships', 'volunteering'].includes(label), `${JSON.stringify(userFilter)} leaked ${label}`);
  }
  assert.deepEqual(await labels(submissions, constrainFormFilter('hr_admin', { label: 'careers' })), ['careers']);
});

test('core roles get the caller filter back unchanged', () => {
  const userFilter = { status: 'new' };
  assert.equal(buildFormScopeFilter('admin'), null);
  assert.equal(constrainFormFilter('super_admin', userFilter), userFilter);
});

test('department media lists exclude all existing media without an explicit department (null is not treated as safe)', async () => {
  for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']) {
    const result = await labels(media, buildMediaListFilter(roleKey));
    assert.ok(!result.includes('legacy-null') && !result.includes('legacy-missing'), roleKey);
  }
});

test('each department sees only its own media; the Blog Editor also sees explicitly shared public images only with media:shared-images:read', async () => {
  const shared = ['media:department:read', 'media:shared-images:read'];
  assert.deepEqual(await labels(media, buildMediaListFilter('finance_admin', shared)), ['finance-pdf'], 'the permission never widens other departments');
  assert.deepEqual(await labels(media, buildMediaListFilter('hr_admin', shared)), ['hr-image', 'shared-with-blog-but-private']);
  assert.deepEqual(await labels(media, buildMediaListFilter('marketing_admin', shared)), []);
  assert.deepEqual(await labels(media, buildMediaListFilter('blog_editor', shared)), ['blog-image', 'shared-with-blog']);
  assert.deepEqual(await labels(media, buildMediaListFilter('blog_editor', ['media:department:read'])), ['blog-image'], 'no shared images without the permission');
  assert.deepEqual(await labels(media, buildMediaListFilter('blog_editor')), ['blog-image'], 'no permissions given: fail closed');
  assert.deepEqual(await labels(media, buildMediaListFilter('blog_editor', '*')), ['blog-image'], 'a malformed permission list is ignored');
  assert.equal(buildMediaListFilter('admin'), null);
});
