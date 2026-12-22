// Department dashboard APIs: authorization, department isolation, summary-only
// output, metric calculations, and "unavailable" vs zero. Real routers behind
// a stub user; throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { departmentDashboardsRouter } from './departmentDashboards.routes.js';
import { donationsAdminRouter } from '../donations/donations.admin.routes.js';
import { formsAdminRouter } from '../forms/forms.admin.routes.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { effectivePermissions } from '../auth/departmentAccess.js';
import { DEPARTMENT_ROLE_DEFINITIONS } from '../auth/roleDefinitions.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['content:read', 'content:write', 'donations:read', 'forms:read', 'forms:write', 'media:read', 'settings:read']),
  finance: user('finance_admin', ['finance:dashboard']),
  marketing: user('marketing_admin', ['marketing:dashboard']),
  hr: user('hr_admin', ['hr:dashboard']),
  blog: user('blog_editor', ['blog:dashboard']),
  // A misassigned extra permission must still not open another department.
  financeWithMarketing: user('finance_admin', ['finance:dashboard', 'marketing:dashboard']),
  financeNoPermission: user('finance_admin', []),
};
const DEPARTMENTS = ['finance', 'marketing', 'hr', 'blog'];
const PII = ['PII-DONOR-NAME', 'pii-donor@example.test', '919900000001', 'ABCDE1234F', 'PII-FORM-MESSAGE', 'pii-applicant@example.test'];
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  app.use('/api/v1/admin/department-dashboards', departmentDashboardsRouter);
  app.use('/api/v1/admin/donations', donationsAdminRouter);
  app.use('/api/v1/admin/forms', formsAdminRouter);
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
});

async function call(who, path) {
  const res = await fetch(`${baseUrl}${path}`, { headers: who ? { 'x-test-user': who } : {} });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
const dashboard = (who, department) => call(who, `/admin/department-dashboards/${department}`);
const db = (name) => mongoose.connection.collection(name);

async function seed() {
  const donor = { name: 'PII-DONOR-NAME', email: 'pii-donor@example.test', phone: '919900000001', pan: 'ABCDE1234F' };
  await db('donations').insertMany([
    { donor, schemeSlug: 'general', amount: 1000, currency: 'INR', status: 'paid_verified', paidAt: ago(2), receipt: { status: 'sent', email: { status: 'sent' }, whatsapp: { status: 'sent' } } },
    { donor, schemeSlug: 'general', amount: 2500, currency: 'INR', status: 'receipt_sent', paidAt: ago(40), receipt: { status: 'sent', email: { status: 'sent' }, whatsapp: { status: 'skipped' } } },
    { donor, schemeSlug: 'vedic', amount: 50, currency: 'USD', status: 'paid_verified', paidAt: ago(1), receipt: { status: 'failed', email: { status: 'failed' }, whatsapp: { status: 'pending' } } },
    { donor, schemeSlug: 'general', amount: 999, currency: 'INR', status: 'failed', receipt: { status: 'pending' } },
    { donor, schemeSlug: 'vedic', amount: 500, currency: 'INR', status: 'initiated', receipt: { status: 'pending' } },
  ]);
  await db('donationschemes').insertMany([
    { slug: 'general', name: 'General', description: 'd', status: 'active' },
    { slug: 'vedic', name: 'Vedic', description: 'd', status: 'active' },
    { slug: 'old', name: 'Old', description: 'd', status: 'inactive' },
  ]);
  const values = (extra) => ({ name: 'PII applicant', email: 'pii-applicant@example.test', message: 'PII-FORM-MESSAGE', ...extra });
  await db('formsubmissions').insertMany([
    { formKey: 'contact', values: values({ subject: 'Corpus fund' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ reason: 'Donation query' }), status: 'handled', submittedAt: ago(60) },
    { formKey: 'contact', values: values({ subject: 'Careers: Developer' }), status: 'new', submittedAt: ago(3) },
    { formKey: 'contact', values: values({ subject: 'Internships' }), status: 'new', submittedAt: ago(3) },
    { formKey: 'contact', values: values({ subject: 'Volunteering' }), status: 'handled', submittedAt: ago(3) },
    { formKey: 'contact', values: values({ subject: 'Press & media' }), status: 'new', submittedAt: ago(3) },
    { formKey: 'contact', values: values({ subject: 'Testimonial submission' }), status: 'new', submittedAt: ago(3) },
    { formKey: 'contact', values: values({ subject: 'Institutional partnership' }), status: 'new', submittedAt: ago(3) },
    { formKey: 'newsletter', values: { email: 'pii-applicant@example.test' }, status: 'new', submittedAt: ago(2) },
    { formKey: 'newsletter', values: { email: 'pii-applicant@example.test' }, status: 'new', submittedAt: ago(90) },
    // Core-only: never counted on any department dashboard.
    { formKey: 'csr-enquiry', values: values({}), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'General inquiry' }), status: 'new', submittedAt: ago(1) },
    { formKey: 'contact', values: values({ subject: 'CSR partnership' }), status: 'new', submittedAt: ago(1) },
  ]);
  await db('contents').insertMany([
    {
      type: 'pages/media', status: 'published',
      data: {
        UPCOMING_EVENTS: [], PAST_EVENTS: [{ title: 'a' }, { title: 'b' }], EVENT_CATEGORIES: ['x'], GALLERY_ALBUMS: [{ title: 'g', count: 4 }],
        TESTIMONIALS_ALL: [{ quote: 'q' }, { quote: 'r' }], TESTIMONIALS_FEATURED: [{ quote: 'q' }], PRESS_CLIPPINGS: [{ pub: 'p' }], PRESS_FEATURED: [],
        PRESS_PUBLICATIONS: ['p'], PRESS_RADIO: [], NEWSLETTER_ARCHIVE: [{ year: 2024 }],
      },
      draftSectionMeta: { PAST_EVENTS: { department: 'marketing', updatedAt: new Date() } },
    },
    { type: 'pages/home', status: 'published', data: { SPONSORS: [{ name: 's', active: true }, { name: 't', active: false }], HOME_TESTIMONIALS: [{ name: 'h' }] } },
    {
      type: 'pages/about', status: 'published',
      data: {
        BOARD: [{ name: 'b1' }, { name: 'b2', active: false }], COMMITTEE: [{ name: 'c' }], ADVISORS: [],
        CORE_TEAMS: [{ heading: 'T1', people: [{ name: 'p' }, { name: 'q' }] }, { heading: 'T2', people: [{ name: 'r' }] }],
        PATRON_TESTIMONIALS: [], PATRON_MATCHING_PARTNERS: [],
      },
    },
    { type: 'pages/join-us', status: 'published', data: { CAREER_ROLES: [{ title: 'r1', active: true }, { title: 'r2', active: false }, { title: 'r3' }], INTERNSHIP_OPENINGS: [], VOLUNTEER_CATEGORIES: [{ title: 'v' }], VOLUNTEER_FEATURED: [] } },
    { type: 'pages/credibility', status: 'published', data: { ANNUAL_REPORTS_ITEMS: [{ y: 1 }, { y: 2 }], AUDIT_REPORTS_ITEMS: [{ y: 1 }], COMPLIANCES_ITEMS: [] } },
  ]);
  await db('contentrevisions').insertMany([
    { contentType: 'pages/media', version: 1, data: {}, action: 'publish', state: 'committed', details: { scope: 'sections', department: 'marketing' }, createdAt: ago(5) },
    { contentType: 'pages/media', version: 2, data: {}, action: 'publish', state: 'abandoned', details: { scope: 'sections', department: 'marketing' }, createdAt: ago(1) },
    { contentType: 'pages/media', version: 3, data: {}, action: 'publish', state: 'pending', details: { scope: 'sections', department: 'marketing' }, createdAt: ago(1) },
    { contentType: 'pages/about', version: 1, data: {}, action: 'publish', state: 'committed', details: { scope: 'sections', department: 'hr' }, createdAt: ago(45) },
  ]);
  await db('media').insertMany([
    { kind: 'image', department: 'marketing', visibility: 'public', url: 'm1' },
    { kind: 'document', department: 'finance', visibility: 'public', url: 'f1' },
    { kind: 'image', url: 'legacy-no-department' },
    { kind: 'image', visibility: 'public', sharedWithDepartments: ['blog'], url: 'shared' },
    { kind: 'image', department: 'blog', visibility: 'public', url: 'b1' },
  ]);
  await db('blogposts').insertMany([
    { slug: 'p1', status: 'published', publishedAt: ago(3), data: { title: 'P1', categories: ['A', 'B'] }, draftData: null, updatedAt: ago(3) },
    { slug: 'p2', status: 'published', publishedAt: ago(100), data: { title: 'P2', categories: ['A'] }, draftData: { title: 'P2 edit' }, updatedAt: ago(1) },
    { slug: 'p3', status: 'draft', data: null, draftData: { title: 'P3', categories: ['A'] }, updatedAt: ago(200) },
  ]);
  await db('blogcategories').insertMany([{ name: 'A' }, { name: 'B' }]);
  await db('blogpostrevisions').insertMany([{ postId: new mongoose.Types.ObjectId(), version: 1, data: {}, action: 'publish', createdAt: ago(3) }]);
  await db('changerequests').insertMany([
    { targetKey: 'finance.finance-contact-email', department: 'finance', status: 'pending' },
    { targetKey: 'marketing.contact-inbox-email', department: 'marketing', status: 'approved' },
    { targetKey: 'hr.privacy-policy', department: 'hr', status: 'applying' },
  ]);
}

// --- Authorization ---------------------------------------------------------------------------------

test('each department administrator can open only its own dashboard, decided by its role', async () => {
  for (const department of DEPARTMENTS) {
    for (const other of DEPARTMENTS) {
      // eslint-disable-next-line no-await-in-loop
      const res = await dashboard(department, other);
      assert.equal(res.status, department === other ? 200 : 403, `${department} -> ${other}`);
      if (department === other) assert.equal(res.body.data.department, department);
    }
  }
});

test('a misassigned extra dashboard permission still cannot open another department; a missing permission is refused', async () => {
  assert.equal((await dashboard('financeWithMarketing', 'marketing')).status, 403);
  assert.equal((await dashboard('financeWithMarketing', 'finance')).status, 200);
  assert.equal((await dashboard('financeNoPermission', 'finance')).status, 403);
});

test('Super Admin can open every department dashboard; Admin (Sub Admin) cannot; anonymous requests are refused', async () => {
  for (const department of DEPARTMENTS) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await dashboard('super', department)).status, 200);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await dashboard('admin', department)).status, 403);
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await dashboard(null, department)).status, 401);
  }
  assert.equal((await call('super', '/admin/department-dashboards/unknown')).status, 404);
});

test('dashboard permissions authorise summaries only, never the underlying record APIs', async () => {
  await seed();
  assert.equal((await call('finance', '/admin/donations')).status, 403, 'no donation records');
  assert.equal((await call('marketing', '/admin/forms')).status, 403, 'no form records');
  assert.equal((await call('hr', '/admin/forms')).status, 403);
});

test('the dashboard permissions are the only permissions departmental roles hold under the production cap', () => {
  assert.equal(DEPARTMENT_ROLE_DEFINITIONS.length, 4);
  for (const { key: roleKey, permissions } of DEPARTMENT_ROLE_DEFINITIONS) {
    const definition = { permissions };
    const department = { finance_admin: 'finance', marketing_admin: 'marketing', hr_admin: 'hr', blog_editor: 'blog' }[roleKey];
    assert.deepEqual(effectivePermissions(roleKey, definition.permissions), [`${department}:dashboard`]);
    assert.deepEqual(effectivePermissions(roleKey, ['*', 'donations:read', 'forms:read', `${department}:dashboard`]), [`${department}:dashboard`], 'nothing beyond the dashboard is ever effective');
  }
});

// --- Data isolation and summary-only output --------------------------------------------------------

test('no dashboard returns donor, applicant or submitter details', async () => {
  await seed();
  for (const department of DEPARTMENTS) {
    // eslint-disable-next-line no-await-in-loop
    const res = await dashboard(department, department);
    assert.equal(res.status, 200);
    const text = JSON.stringify(res.body);
    for (const value of PII) assert.ok(!text.includes(value), `${department} dashboard leaks ${value}`);
  }
});

test('form figures use the department scopes: core-only and other departments\' submissions are never counted', async () => {
  await seed();
  const finance = (await dashboard('finance', 'finance')).body.data.metrics;
  assert.deepEqual(finance.enquiries.byCategory['corpus-fund'], { status: 'available', total: 1, unhandled: 1, handled: 0, lastWindow: 1 });
  assert.deepEqual(finance.enquiries.byCategory['donation-enquiry'], { status: 'available', total: 1, unhandled: 0, handled: 1, lastWindow: 0 });
  assert.equal(finance.enquiries.byCategory['payment-enquiry'].status, 'unavailable');
  assert.equal(finance.enquiries.byCategory['receipt-enquiry'].status, 'unavailable');
  assert.deepEqual(Object.keys(finance.enquiries.byCategory).sort(), ['corpus-fund', 'donation-enquiry', 'payment-enquiry', 'receipt-enquiry']);

  const marketing = (await dashboard('marketing', 'marketing')).body.data.metrics;
  assert.deepEqual(Object.keys(marketing.enquiries.byCategory).sort(), ['institutional-partnership', 'press-media', 'testimonial-submission']);
  assert.equal(marketing.newsletter.signUpSubmissions.total, 2);
  assert.equal(marketing.newsletter.signUpSubmissions.lastWindow, 1);
  // DASH-003: sign-up submissions, never presented as active subscribers.
  assert.match(marketing.newsletter.signUpSubmissions.description, /not a count of active subscribers/);
  assert.equal(marketing.newsletter.activeSubscribers.status, 'unavailable');

  const hr = (await dashboard('hr', 'hr')).body.data.metrics;
  assert.equal(hr.applications.careers.total, 1);
  assert.equal(hr.applications.internships.total, 1);
  assert.equal(hr.volunteerEnquiries.total, 1);
  assert.equal(hr.applications.attachments.status, 'unavailable');

  const counted = [finance, marketing, hr].reduce((n, m) => n + Object.values(m.enquiries?.byCategory || {}).reduce((k, c) => k + (c.total || 0), 0), 0)
    + hr.applications.careers.total + hr.applications.internships.total + hr.volunteerEnquiries.total;
  assert.equal(counted, 8, 'only the 8 department-scoped contact submissions; CSR and general enquiries excluded');
});

test('media figures use the department media scope: legacy media without a department is never counted', async () => {
  await seed();
  assert.equal((await dashboard('marketing', 'marketing')).body.data.metrics.media.items, 1);
  assert.equal((await dashboard('finance', 'finance')).body.data.metrics.media.items, 1);
  assert.equal((await dashboard('hr', 'hr')).body.data.metrics.media.items, 0);
  assert.equal((await dashboard('blog', 'blog')).body.data.metrics.media.library.items, 1, 'the department\'s own library; shared images are listed only with media:shared-images:read');
});

// --- Metric calculations ---------------------------------------------------------------------------

test('finance: donation status counts, successful totals per currency (never combined), schemes, receipts and daily activity', async () => {
  await seed();
  const m = (await dashboard('finance', 'finance')).body.data.metrics;
  assert.equal(m.donationsByStatus.total, 5);
  assert.deepEqual(m.donationsByStatus.byStatus, { initiated: 1, order_created: 0, paid_verified: 2, receipt_sent: 1, failed: 1, cancelled: 0, verification_failed: 0 });
  assert.deepEqual(m.successfulDonations.allTime, [{ currency: 'INR', amount: 3500, donations: 2 }, { currency: 'USD', amount: 50, donations: 1 }]);
  assert.deepEqual(m.successfulDonations.lastWindow, [{ currency: 'INR', amount: 1000, donations: 1 }, { currency: 'USD', amount: 50, donations: 1 }]);
  assert.equal(m.schemes.active, 2);
  assert.equal(m.schemes.inactive, 1);
  assert.deepEqual(m.schemes.successfulByScheme.find((s) => s.scheme === 'general'), { scheme: 'general', currency: 'INR', amount: 3500, donations: 2 });
  assert.deepEqual(m.receipts.ofSuccessfulDonations, { pending: 0, processing: 0, sent: 2, failed: 1 });
  assert.equal(m.receipts.emailFailed, 1);
  assert.equal(m.recentActivity.successfulByDay.reduce((n, d) => n + d.donations, 0), 2, 'only the last 14 days');
  assert.deepEqual(m.reports.publishedAnnualReports, { status: 'available', items: 2, active: 2, inactive: 0 });
  assert.deepEqual(m.reports.generatedFinancialReports, { status: 'available', onDemand: true });
  assert.equal(m.pendingApprovals.awaitingDecision, 1);
});

test('marketing: CMS counts from published content, pending drafts and committed department publishes only, analytics not connected', async () => {
  await seed();
  const m = (await dashboard('marketing', 'marketing')).body.data.metrics;
  assert.deepEqual(m.events.upcoming, { status: 'available', items: 0, active: 0, inactive: 0 }, 'an empty section is zero, not unavailable');
  assert.equal(m.events.past.items, 2);
  assert.equal(m.gallery.videos.status, 'unavailable', 'a missing section is unavailable, not zero');
  assert.deepEqual(m.partnerships.sponsors, { status: 'available', items: 2, active: 1, inactive: 1 });
  assert.equal(m.contentUpdates.pendingDraftSections, 1);
  assert.equal(m.contentUpdates.publishesLastWindow, 1, 'pending and abandoned revisions are not counted');
  assert.equal(m.pendingApprovals.awaitingDecision, 0);
  assert.equal(m.pendingApprovals.byStatus.approved, 1);
  assert.equal(m.websiteAnalytics.status, 'unavailable');
});

test('hr: vacancies, internships, volunteer opportunities and public profiles (labelled as not employee records)', async () => {
  await seed();
  const m = (await dashboard('hr', 'hr')).body.data.metrics;
  assert.deepEqual(m.vacancies, { status: 'available', items: 3, active: 2, inactive: 1 });
  assert.equal(m.internships.items, 0);
  assert.equal(m.volunteerOpportunities.categories.items, 1);
  assert.match(m.publicProfiles.description, /not employee records/);
  assert.deepEqual(m.publicProfiles.board, { status: 'available', items: 2, active: 1, inactive: 1 });
  assert.deepEqual(m.publicProfiles.coreTeams, { status: 'available', teams: 2, people: 3 });
  assert.equal(m.employeeRecords.status, 'unavailable');
  assert.equal(m.contentUpdates.publishesLastWindow, 0, 'the HR publish is outside the window');
  assert.ok(m.contentUpdates.lastPublishedAt);
  assert.equal(m.pendingApprovals.awaitingDecision, 1);
});

test('blog: post states, categories, activity, media and featured posts; analytics unavailable', async () => {
  await seed();
  const m = (await dashboard('blog', 'blog')).body.data.metrics;
  assert.deepEqual(m.posts, { status: 'available', total: 3, published: 2, drafts: 1, publishedWithPendingChanges: 1 });
  assert.equal(m.categories.total, 2);
  assert.deepEqual(m.categories.publishedPostsByCategory, [{ category: 'A', posts: 2 }, { category: 'B', posts: 1 }]);
  assert.deepEqual(m.featuredPosts, { status: 'available', featured: 0 }, 'DASH-004: featured published posts (none in this fixture)');
  assert.equal(m.recentActivity.publishesLastWindow, 1);
  assert.equal(m.recentActivity.postsUpdatedLastWindow, 2);
  assert.equal(m.blogAnalytics.status, 'unavailable');
  const res = (await dashboard('blog', 'blog')).body.data;
  assert.ok(res.unavailableMetrics.some((u) => u.metric === 'blogAnalytics'), 'unavailable metrics are listed');
  assert.ok(!res.unavailableMetrics.some((u) => u.metric === 'featuredPosts'), 'featured posts are no longer unavailable');
});

test('every dashboard works on an empty database: zeros where data could exist, unavailable where it cannot', async () => {
  for (const department of DEPARTMENTS) {
    // eslint-disable-next-line no-await-in-loop
    const res = await dashboard(department, department);
    assert.equal(res.status, 200, department);
  }
  const finance = (await dashboard('finance', 'finance')).body.data.metrics;
  assert.equal(finance.donationsByStatus.total, 0);
  assert.deepEqual(finance.successfulDonations.allTime, []);
  assert.equal(finance.reports.publishedAnnualReports.status, 'unavailable', 'content not created -> unavailable');
  const blog = (await dashboard('blog', 'blog')).body.data.metrics;
  assert.equal(blog.posts.total, 0);
});
