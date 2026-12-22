import { DonationModel } from '../donations/donation.model.js';
import { DonationSchemeModel } from '../donations/donationScheme.model.js';
import { DONATION_STATUSES, VERIFIED_PAYMENT_STATUSES } from '../donations/donationStatuses.js';
import { FormSubmissionModel } from '../forms/formSubmission.model.js';
import { ContentModel } from '../content/content.model.js';
import { ContentRevisionModel } from '../content/contentRevision.model.js';
import { VISIBLE_REVISION_FILTER } from '../content/contentConcurrency.js';
import { MediaModel } from '../media/media.model.js';
import { BlogPostModel } from '../blog/blogPost.model.js';
import { BlogPostRevisionModel } from '../blog/blogPostRevision.model.js';
import { BlogCategoryModel } from '../blog/blogCategory.model.js';
import { BlogInlineImageModel } from '../blog/blogInlineImage.model.js';
import { ChangeRequestModel, CHANGE_REQUEST_STATUSES } from '../approvals/changeRequest.model.js';
import { APPROVAL_TARGETS } from '../approvals/approvalTargets.js';
import { buildCategoryFilter } from '../forms/formCategoryFilter.js';
import {
  CMS_SECTION_OWNERSHIP,
  FORM_SCOPES,
  FORM_MISSING_CATEGORIES,
  buildFormScopeFilter,
  buildMediaListFilter,
} from '../auth/departmentScopes.js';

// Department dashboard summaries.
//
// Rules:
// - Summaries only: counts, totals and dates. No donor, applicant or
//   submitter details and no individual records are returned; the dashboard
//   permission authorises these summaries, not the underlying records.
// - Scope: every form and media figure is computed through the same scope
//   filters the department APIs use, for the department's own role, so a
//   dashboard can never count data outside its department.
// - Bounded: counts and grouped aggregations only, each with a server-side
//   time limit; grouped outputs are capped.
// - "Unavailable" is never reported as zero: a figure with no source in the
//   current system is { status: 'unavailable', reason }.
// - CMS figures describe PUBLISHED content (what the public site shows).

export const DASHBOARD_WINDOW_DAYS = 30;
export const DAILY_ACTIVITY_DAYS = 14;
const MAX_TIME_MS = 5000;
const MAX_GROUPS = 50;

export const DASHBOARD_ROLE_OF_DEPARTMENT = Object.freeze({
  finance: 'finance_admin',
  marketing: 'marketing_admin',
  hr: 'hr_admin',
  blog: 'blog_editor',
});

// Verified successful payments only (shared contract, donationStatuses.js).
export const SUCCESSFUL_DONATION_STATUSES = VERIFIED_PAYMENT_STATUSES;
const RECEIPT_STATUSES = DonationModel.schema.path('receipt.status').enumValues;

const available = (value) => ({ status: 'available', ...value });
export const unavailable = (reason) => ({ status: 'unavailable', reason });

const since = (now, days) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
const zeroed = (keys) => Object.fromEntries(keys.map((key) => [key, 0]));

function aggregate(model, pipeline) {
  return model.aggregate(pipeline).option({ maxTimeMS: MAX_TIME_MS });
}
function count(model, filter) {
  return model.countDocuments(filter).maxTimeMS(MAX_TIME_MS);
}

// --- Shared building blocks ------------------------------------------------------------------

// Form submissions for one scoped category or form key, always intersected
// with the department's own scope filter.
async function formCounts(roleKey, clause, now) {
  const scoped = (extra) => ({ $and: [buildFormScopeFilter(roleKey), clause, extra] });
  const [total, unhandled, recent] = await Promise.all([
    count(FormSubmissionModel, scoped({})),
    count(FormSubmissionModel, scoped({ status: 'new' })),
    count(FormSubmissionModel, scoped({ submittedAt: { $gte: since(now, DASHBOARD_WINDOW_DAYS) } })),
  ]);
  return { total, unhandled, handled: total - unhandled, lastWindow: recent };
}

async function scopedEnquiries(roleKey, now) {
  const scope = FORM_SCOPES[roleKey];
  const out = {};
  for (const category of scope.contactCategories) {
    // eslint-disable-next-line no-await-in-loop
    out[category] = available(await formCounts(roleKey, { formKey: 'contact', ...buildCategoryFilter(category) }, now));
  }
  for (const [category, reason] of Object.entries(FORM_MISSING_CATEGORIES[roleKey] || {})) out[category] = unavailable(reason);
  return out;
}

// Published CMS documents of the given types, keyed by type (only the
// fields a summary needs).
async function publishedContent(types) {
  const docs = await ContentModel.find({ type: { $in: types } }, { type: 1, data: 1, draftSectionMeta: 1 }).maxTimeMS(MAX_TIME_MS).lean();
  return Object.fromEntries(docs.map((doc) => [doc.type, doc]));
}

// Item count of one published CMS section. Missing document or section ->
// unavailable (not zero); items with active: false are counted separately.
function sectionCount(contents, type, section) {
  const doc = contents[type];
  if (!doc) return unavailable(`content "${type}" has not been created`);
  const value = doc.data?.[section];
  if (value === undefined || value === null) return unavailable(`section ${section} is not present in published "${type}" content`);
  if (!Array.isArray(value)) return unavailable(`section ${section} is not a list`);
  const inactive = value.filter((item) => item && typeof item === 'object' && item.active === false).length;
  return available({ items: value.length, active: value.length - inactive, inactive });
}

function ownedSections(department) {
  const out = [];
  for (const [type, sections] of Object.entries(CMS_SECTION_OWNERSHIP)) {
    for (const [section, rule] of Object.entries(sections)) if (rule.owner === department) out.push({ type, section });
  }
  return out;
}

// Pending department drafts and recent department publishes for the
// department's own CMS sections.
async function contentUpdates(department, now) {
  const owned = ownedSections(department);
  if (!owned.length) return unavailable('this department owns no CMS sections');
  const types = [...new Set(owned.map((o) => o.type))];
  const docs = await publishedContent(types);
  let pendingDraftSections = 0;
  for (const { type, section } of owned) {
    if (docs[type]?.draftSectionMeta?.[section]?.department === department) pendingDraftSections += 1;
  }
  const filter = { ...VISIBLE_REVISION_FILTER, 'details.department': department, contentType: { $in: types } };
  const [publishesInWindow, latest] = await Promise.all([
    count(ContentRevisionModel, { ...filter, createdAt: { $gte: since(now, DASHBOARD_WINDOW_DAYS) } }),
    ContentRevisionModel.findOne(filter, { createdAt: 1 }).sort({ createdAt: -1 }).maxTimeMS(MAX_TIME_MS).lean(),
  ]);
  return available({
    ownedSections: owned.length,
    pendingDraftSections,
    publishesLastWindow: publishesInWindow,
    lastPublishedAt: latest?.createdAt ?? null,
  });
}

async function approvalSummary(department) {
  if (!Object.values(APPROVAL_TARGETS).some((target) => target.department === department)) {
    return unavailable('this department has no approval-controlled targets');
  }
  const rows = await aggregate(ChangeRequestModel, [
    { $match: { department } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const byStatus = zeroed(CHANGE_REQUEST_STATUSES);
  for (const row of rows) if (row._id in byStatus) byStatus[row._id] = row.count;
  return available({ awaitingDecision: byStatus.pending + byStatus.applying, byStatus });
}

// The department's own library (shared images are listed only in a session
// holding media:shared-images:read, see the department media list).
async function mediaSummary(roleKey) {
  const filter = buildMediaListFilter(roleKey);
  const rows = await aggregate(MediaModel, [{ $match: filter }, { $group: { _id: '$kind', count: { $sum: 1 } } }, { $limit: MAX_GROUPS }]);
  const byKind = Object.fromEntries(rows.map((row) => [row._id ?? 'unknown', row.count]));
  return available({ items: rows.reduce((n, row) => n + row.count, 0), byKind });
}

// --- Finance -----------------------------------------------------------------------------------

async function donationTotalsByCurrency(match) {
  const rows = await aggregate(DonationModel, [
    { $match: match },
    { $group: { _id: { $ifNull: ['$currency', 'INR'] }, amount: { $sum: '$amount' }, donations: { $sum: 1 } } },
    { $sort: { _id: 1 } },
    { $limit: MAX_GROUPS },
  ]);
  return rows.map((row) => ({ currency: row._id, amount: row.amount, donations: row.donations }));
}

async function financeDashboard(now) {
  const roleKey = DASHBOARD_ROLE_OF_DEPARTMENT.finance;
  const successful = { status: { $in: [...SUCCESSFUL_DONATION_STATUSES] } };
  const windowStart = since(now, DASHBOARD_WINDOW_DAYS);
  const paidInWindow = { ...successful, paidAt: { $gte: windowStart } };

  const [statusCounts, allTime, lastWindow, schemeRows, schemeStatusRows, receiptRows, dailyRows, contents] = await Promise.all([
    // One index-backed count per defined status (DASH-001) instead of a
    // whole-collection $group.
    Promise.all(DONATION_STATUSES.map((status) => count(DonationModel, { status }))),
    donationTotalsByCurrency(successful),
    donationTotalsByCurrency(paidInWindow),
    aggregate(DonationModel, [
      { $match: successful },
      { $group: { _id: { scheme: '$schemeSlug', currency: { $ifNull: ['$currency', 'INR'] } }, amount: { $sum: '$amount' }, donations: { $sum: 1 } } },
      { $sort: { donations: -1 } },
      { $limit: MAX_GROUPS },
    ]),
    aggregate(DonationSchemeModel, [{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    aggregate(DonationModel, [
      { $match: successful },
      {
        $group: {
          _id: null,
          ...Object.fromEntries(RECEIPT_STATUSES.map((s) => [s, { $sum: { $cond: [{ $eq: ['$receipt.status', s] }, 1, 0] } }])),
          emailFailed: { $sum: { $cond: [{ $eq: ['$receipt.email.status', 'failed'] }, 1, 0] } },
          whatsappFailed: { $sum: { $cond: [{ $eq: ['$receipt.whatsapp.status', 'failed'] }, 1, 0] } },
        },
      },
    ]),
    aggregate(DonationModel, [
      { $match: { ...successful, paidAt: { $gte: since(now, DAILY_ACTIVITY_DAYS) } } },
      {
        $group: {
          _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: 'Asia/Kolkata' } }, currency: { $ifNull: ['$currency', 'INR'] } },
          amount: { $sum: '$amount' },
          donations: { $sum: 1 },
        },
      },
      { $sort: { '_id.day': 1, '_id.currency': 1 } },
      { $limit: DAILY_ACTIVITY_DAYS * 10 },
    ]),
    publishedContent(['pages/credibility']),
  ]);

  const byStatus = Object.fromEntries(DONATION_STATUSES.map((status, i) => [status, statusCounts[i]]));
  const schemeStatus = { active: 0, inactive: 0 };
  for (const row of schemeStatusRows) if (row._id in schemeStatus) schemeStatus[row._id] = row.count;
  const receipts = receiptRows[0] || {};

  return {
    donationsByStatus: available({ byStatus, total: Object.values(byStatus).reduce((a, b) => a + b, 0) }),
    // Amounts are summed per currency and never converted or combined.
    successfulDonations: available({ statuses: [...SUCCESSFUL_DONATION_STATUSES], allTime, lastWindow }),
    schemes: available({
      active: schemeStatus.active,
      inactive: schemeStatus.inactive,
      successfulByScheme: schemeRows.map((row) => ({ scheme: row._id.scheme, currency: row._id.currency, amount: row.amount, donations: row.donations })),
    }),
    receipts: available({
      ofSuccessfulDonations: Object.fromEntries(RECEIPT_STATUSES.map((s) => [s, receipts[s] ?? 0])),
      emailFailed: receipts.emailFailed ?? 0,
      whatsappFailed: receipts.whatsappFailed ?? 0,
    }),
    enquiries: available({ byCategory: await scopedEnquiries(roleKey, now) }),
    recentActivity: available({
      days: DAILY_ACTIVITY_DAYS,
      timezone: 'Asia/Kolkata',
      successfulByDay: dailyRows.map((row) => ({ day: row._id.day, currency: row._id.currency, amount: row.amount, donations: row.donations })),
    }),
    reports: available({
      publishedAnnualReports: sectionCount(contents, 'pages/credibility', 'ANNUAL_REPORTS_ITEMS'),
      publishedAuditReports: sectionCount(contents, 'pages/credibility', 'AUDIT_REPORTS_ITEMS'),
      publishedComplianceDocuments: sectionCount(contents, 'pages/credibility', 'COMPLIANCES_ITEMS'),
      // Financial reports are generated on demand (Finance reports screen); none are stored.
      generatedFinancialReports: available({ onDemand: true }),
    }),
    contentUpdates: await contentUpdates('finance', now),
    pendingApprovals: await approvalSummary('finance'),
    media: await mediaSummary(roleKey),
  };
}

// --- Marketing ---------------------------------------------------------------------------------

async function marketingDashboard(now) {
  const roleKey = DASHBOARD_ROLE_OF_DEPARTMENT.marketing;
  const contents = await publishedContent(['pages/media', 'pages/home', 'pages/about']);
  const media = (section) => sectionCount(contents, 'pages/media', section);
  const enquiries = await scopedEnquiries(roleKey, now);
  return {
    enquiries: available({ byCategory: enquiries }),
    // DASH-003: newsletter sign-up form submissions -- NOT active subscribers
    // (the system holds no subscription or unsubscribe state).
    newsletter: available({
      signUpSubmissions: available({
        description: 'newsletter sign-up form submissions; not a count of active subscribers',
        ...(await formCounts(roleKey, { formKey: 'newsletter' }, now)),
      }),
      activeSubscribers: unavailable('no subscription or unsubscribe records exist'),
      archive: media('NEWSLETTER_ARCHIVE'),
    }),
    events: available({ upcoming: media('UPCOMING_EVENTS'), past: media('PAST_EVENTS'), categories: media('EVENT_CATEGORIES') }),
    gallery: available({ albums: media('GALLERY_ALBUMS'), videos: media('GALLERY_VIDEOS') }),
    testimonials: available({
      all: media('TESTIMONIALS_ALL'),
      featured: media('TESTIMONIALS_FEATURED'),
      home: sectionCount(contents, 'pages/home', 'HOME_TESTIMONIALS'),
      patron: sectionCount(contents, 'pages/about', 'PATRON_TESTIMONIALS'),
      submissions: enquiries['testimonial-submission'],
    }),
    press: available({
      clippings: media('PRESS_CLIPPINGS'),
      featured: media('PRESS_FEATURED'),
      publications: media('PRESS_PUBLICATIONS'),
      radio: media('PRESS_RADIO'),
      enquiries: enquiries['press-media'],
    }),
    partnerships: available({
      sponsors: sectionCount(contents, 'pages/home', 'SPONSORS'),
      matchingPartners: sectionCount(contents, 'pages/about', 'PATRON_MATCHING_PARTNERS'),
      enquiries: enquiries['institutional-partnership'],
    }),
    contentUpdates: await contentUpdates('marketing', now),
    pendingApprovals: await approvalSummary('marketing'),
    media: await mediaSummary(roleKey),
    websiteAnalytics: unavailable('Google Analytics is not connected'),
  };
}

// --- HR ----------------------------------------------------------------------------------------

async function hrDashboard(now) {
  const roleKey = DASHBOARD_ROLE_OF_DEPARTMENT.hr;
  const contents = await publishedContent(['pages/join-us', 'pages/about']);
  const joinUs = (section) => sectionCount(contents, 'pages/join-us', section);
  const about = (section) => sectionCount(contents, 'pages/about', section);
  const enquiries = await scopedEnquiries(roleKey, now);
  const coreTeams = contents['pages/about']?.data?.CORE_TEAMS;
  return {
    vacancies: joinUs('CAREER_ROLES'),
    internships: joinUs('INTERNSHIP_OPENINGS'),
    volunteerOpportunities: available({ categories: joinUs('VOLUNTEER_CATEGORIES'), featured: joinUs('VOLUNTEER_FEATURED') }),
    applications: available({
      source: 'contact enquiries categorised as careers or internships',
      careers: enquiries.careers,
      internships: enquiries.internships,
      attachments: unavailable('no application form with attachments or private HR document storage exists'),
    }),
    volunteerEnquiries: enquiries.volunteering,
    // Public website profiles managed in the CMS -- not employee records.
    publicProfiles: available({
      description: 'public CMS profiles shown on the About page; not employee records',
      board: about('BOARD'),
      committee: about('COMMITTEE'),
      advisors: about('ADVISORS'),
      coreTeams: Array.isArray(coreTeams)
        ? available({
            teams: coreTeams.length,
            people: coreTeams.reduce((n, team) => n + (Array.isArray(team?.people) ? team.people.length : 0), 0),
          })
        : about('CORE_TEAMS'),
    }),
    employeeRecords: unavailable('the system holds no employee records'),
    contentUpdates: await contentUpdates('hr', now),
    pendingApprovals: await approvalSummary('hr'),
    media: await mediaSummary(roleKey),
  };
}

// --- Blog --------------------------------------------------------------------------------------

async function blogDashboard(now) {
  const roleKey = DASHBOARD_ROLE_OF_DEPARTMENT.blog;
  const windowStart = since(now, DASHBOARD_WINDOW_DAYS);
  const [total, published, drafts, publishedWithPendingChanges, categories, categoryRows, revisionsInWindow, updatedInWindow, lastPublished, inlineImages, featured] =
    await Promise.all([
      count(BlogPostModel, {}),
      count(BlogPostModel, { status: 'published' }),
      count(BlogPostModel, { status: 'draft' }),
      count(BlogPostModel, { status: 'published', draftData: { $ne: null } }),
      count(BlogCategoryModel, {}),
      aggregate(BlogPostModel, [
        { $match: { status: 'published' } },
        { $unwind: '$data.categories' },
        { $group: { _id: '$data.categories', posts: { $sum: 1 } } },
        { $sort: { posts: -1, _id: 1 } },
        { $limit: MAX_GROUPS },
      ]),
      count(BlogPostRevisionModel, { createdAt: { $gte: windowStart } }),
      count(BlogPostModel, { updatedAt: { $gte: windowStart } }),
      BlogPostModel.findOne({ status: 'published' }, { publishedAt: 1 }).sort({ publishedAt: -1 }).maxTimeMS(MAX_TIME_MS).lean(),
      count(BlogInlineImageModel, {}),
      count(BlogPostModel, { status: 'published', featured: true }),
    ]);
  return {
    posts: available({ total, published, drafts, publishedWithPendingChanges }),
    categories: available({ total: categories, publishedPostsByCategory: categoryRows.map((row) => ({ category: row._id, posts: row.posts })) }),
    // DASH-004: featured published posts (the flag is not shown on the public blog yet).
    featuredPosts: available({ featured }),
    recentActivity: available({ publishesLastWindow: revisionsInWindow, postsUpdatedLastWindow: updatedInWindow, lastPublishedAt: lastPublished?.publishedAt ?? null }),
    media: available({ library: await mediaSummary(roleKey), migratedInlineImages: inlineImages }),
    blogAnalytics: unavailable('blog analytics are pending (Google Analytics is not connected)'),
  };
}

const BUILDERS = Object.freeze({ finance: financeDashboard, marketing: marketingDashboard, hr: hrDashboard, blog: blogDashboard });

export async function buildDepartmentDashboard(department, { now = new Date() } = {}) {
  const build = BUILDERS[department];
  if (!build) throw new Error(`Unknown department dashboard "${department}".`);
  const metrics = await build(now);
  return {
    department,
    generatedAt: now.toISOString(),
    windowDays: DASHBOARD_WINDOW_DAYS,
    metrics,
    unavailableMetrics: listUnavailable(metrics),
  };
}

function listUnavailable(value, path = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  if (value.status === 'unavailable') return [{ metric: path.join('.'), reason: value.reason }];
  return Object.entries(value).flatMap(([key, child]) => listUnavailable(child, [...path, key]));
}
