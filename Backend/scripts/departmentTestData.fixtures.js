import { createHash } from 'node:crypto';
import mongoose from 'mongoose';

// Synthetic, deterministic records for local department functional testing
// (used only by scripts/prepareDepartmentTestData.js).
//
// - Every value is obviously synthetic: "Test ..." names, @example.test
//   addresses, https://example.test/... placeholder URLs, test- slugs and
//   TEST- receipt numbers. No phone numbers, PAN or postal addresses are
//   included for donors.
// - Every record has a deterministic natural key (the `key` filter) and a
//   deterministic _id derived from that key, so repeated runs plan exactly
//   the same records.
// - Dates are relative to `now` (so dashboard windows such as "last 30 days"
//   contain data) but never part of a natural key.

export const TEST_FIXTURE_TAG = 'department-functional-test-data';

// Deterministic ObjectId from a stable string (first 12 bytes of SHA-1).
export function fixtureObjectId(seed) {
  return new mongoose.Types.ObjectId(createHash('sha1').update(`${TEST_FIXTURE_TAG}:${seed}`).digest('hex').slice(0, 24));
}

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n, width = 2) => String(n).padStart(width, '0');

// UTC midnight of the day `daysAgo` days before `now`.
function utcDay(now, daysAgo) {
  const d = new Date(now.getTime() - daysAgo * DAY_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
function at(now, daysAgo, hh, mm = 0, ss = 0) {
  return new Date(utcDay(now, daysAgo).getTime() + ((hh * 60 + mm) * 60 + ss) * 1000);
}

// ---------------------------------------------------------------- schemes
const SCHEMES = [
  { slug: 'test-annadanam-support', name: 'Test Scheme: Annadanam Support', status: 'active', displayOrder: 901 },
  { slug: 'test-scholarship-fund', name: 'Test Scheme: Scholarship Fund', status: 'active', displayOrder: 902 },
  { slug: 'test-archived-appeal', name: 'Test Scheme: Archived Appeal', status: 'inactive', displayOrder: 903 },
];

function buildSchemes() {
  return SCHEMES.map((s) => ({
    key: { slug: s.slug },
    doc: {
      _id: fixtureObjectId(`scheme:${s.slug}`),
      slug: s.slug,
      name: s.name,
      description: 'Synthetic donation scheme for local department functional testing only.',
      note: 'Synthetic test record.',
      amountOptions: [500, 1000, 2500],
      paymentMode: 'razorpay',
      status: s.status,
      displayOrder: s.displayOrder,
    },
  }));
}

// -------------------------------------------------------------- donations
// [ref, scheme, status, currency, amount, paidDaysAgo|null, hh, mm, ss, receipt]
// receipt: 'sent' = issued receipt sub-document, 'failed' = delivery failed,
// null = model default (pending, no receipt number).
const DONATION_ROWS = [
  // Verified INR payments, spread over ~45 days.
  ['001', 'test-annadanam-support', 'paid_verified', 'INR', 1000, 0, 5, 15, 0, 'sent'],
  ['002', 'test-annadanam-support', 'paid_verified', 'INR', 2500, 1, 9, 0, 0, 'sent'],
  ['003', 'test-scholarship-fund', 'paid_verified', 'INR', 5000, 2, 12, 30, 0, null],
  // Either side of midnight Asia/Kolkata (18:30:00Z is 00:00 IST next day).
  ['004', 'test-scholarship-fund', 'paid_verified', 'INR', 1111, 3, 18, 29, 59, 'sent'],
  ['005', 'test-scholarship-fund', 'paid_verified', 'INR', 2222, 3, 18, 30, 0, 'sent'],
  ['006', 'test-annadanam-support', 'paid_verified', 'INR', 3333, 10, 18, 29, 59, null],
  ['007', 'test-annadanam-support', 'paid_verified', 'INR', 4444, 10, 18, 30, 0, 'failed'],
  ['008', 'test-archived-appeal', 'paid_verified', 'INR', 750, 14, 7, 45, 0, 'sent'],
  ['009', 'test-scholarship-fund', 'paid_verified', 'INR', 10000, 21, 11, 0, 0, 'sent'],
  ['010', 'test-annadanam-support', 'paid_verified', 'INR', 1500, 29, 16, 20, 0, null],
  ['011', 'test-scholarship-fund', 'paid_verified', 'INR', 2000, 31, 6, 10, 0, 'sent'],
  ['012', 'test-annadanam-support', 'paid_verified', 'INR', 600, 44, 13, 5, 0, 'sent'],
  // Legacy verified status value still present in the model enum.
  ['013', 'test-annadanam-support', 'receipt_sent', 'INR', 1800, 6, 10, 0, 0, 'sent'],
  ['014', 'test-scholarship-fund', 'receipt_sent', 'INR', 2700, 38, 15, 0, 0, 'sent'],
  // Verified USD payments (foreign contributions).
  ['015', 'test-scholarship-fund', 'paid_verified', 'USD', 50, 4, 2, 0, 0, 'sent'],
  ['016', 'test-annadanam-support', 'paid_verified', 'USD', 120, 18, 20, 0, 0, null],
  ['017', 'test-scholarship-fund', 'receipt_sent', 'USD', 75, 33, 23, 59, 0, 'sent'],
  // Not verified: never counted as successful donations.
  ['018', 'test-annadanam-support', 'initiated', 'INR', 1000, null, 0, 0, 0, null],
  ['019', 'test-scholarship-fund', 'initiated', 'USD', 25, null, 0, 0, 0, null],
  ['020', 'test-annadanam-support', 'order_created', 'INR', 2500, null, 0, 0, 0, null],
  ['021', 'test-scholarship-fund', 'order_created', 'INR', 5000, null, 0, 0, 0, null],
  ['022', 'test-annadanam-support', 'failed', 'INR', 1000, null, 0, 0, 0, null],
  ['023', 'test-scholarship-fund', 'failed', 'USD', 40, null, 0, 0, 0, null],
  ['024', 'test-annadanam-support', 'cancelled', 'INR', 3000, null, 0, 0, 0, null],
  ['025', 'test-scholarship-fund', 'verification_failed', 'INR', 4000, null, 0, 0, 0, null],
];

function receiptFor(kind, ref, paidAt) {
  if (kind === 'sent') {
    const sentAt = new Date(paidAt.getTime() + 2 * 60 * 1000);
    return {
      status: 'sent',
      receiptNo: `TEST-RCPT-${ref}`,
      claimedAt: sentAt,
      sentAt,
      lastAttemptAt: sentAt,
      failureReason: null,
      email: { status: 'sent', sentAt, failureReason: null },
      whatsapp: { status: 'skipped', sentAt: null, messageId: null, failureReason: null },
    };
  }
  if (kind === 'failed') {
    const attempt = new Date(paidAt.getTime() + 2 * 60 * 1000);
    return {
      status: 'failed',
      receiptNo: `TEST-RCPT-${ref}`,
      claimedAt: attempt,
      sentAt: null,
      lastAttemptAt: attempt,
      failureReason: 'Synthetic delivery failure (test data).',
      email: { status: 'failed', sentAt: null, failureReason: 'Synthetic delivery failure (test data).' },
      whatsapp: { status: 'skipped', sentAt: null, messageId: null, failureReason: null },
    };
  }
  return undefined; // model default: pending, no receipt number
}

function buildDonations(now, schemeIdFor) {
  const rows = DONATION_ROWS.map(([ref, slug, status, currency, amount, paidDaysAgo, hh, mm, ss, receipt], i) => {
    const verified = status === 'paid_verified' || status === 'receipt_sent';
    const paidAt = verified ? at(now, paidDaysAgo, hh, mm, ss) : null;
    const createdAt = paidAt ? new Date(paidAt.getTime() - 3 * 60 * 1000) : at(now, 2 + (i % 40), 8, i % 60, 0);
    const orderId = `order_TESTDEPT${ref}`;
    const donorNo = pad((i % 12) + 1);
    const doc = {
      _id: fixtureObjectId(`donation:${orderId}`),
      donor: { name: `Test Donor ${donorNo}`, email: `test-donor-${donorNo}@example.test` },
      source: 'checkout',
      fcra: currency !== 'INR',
      paidAt,
      schemeId: schemeIdFor(slug),
      schemeSlug: slug,
      amount,
      currency,
      razorpayOrderId: orderId,
      status,
      createdAt,
      updatedAt: paidAt || createdAt,
    };
    if (verified) doc.razorpayPaymentId = `pay_TESTDEPT${ref}`;
    const r = receiptFor(receipt, ref, paidAt);
    if (r) doc.receipt = r;
    return doc;
  });
  // One hosted Payment Page donation (no schemeId, by model rule).
  const ppPaidAt = at(now, 8, 4, 40, 0);
  rows.push({
    _id: fixtureObjectId('donation:order_TESTDEPT026'),
    donor: { name: 'Test Donor 13', email: 'test-donor-13@example.test' },
    source: 'payment_page',
    razorpayPaymentPageId: 'pl_TESTDEPT0001',
    fcra: false,
    paymentNotes: { purpose: 'Synthetic payment page test record' },
    paidAt: ppPaidAt,
    schemeSlug: 'test-annadanam-support',
    amount: 1250,
    currency: 'INR',
    razorpayOrderId: 'order_TESTDEPT026',
    razorpayPaymentId: 'pay_TESTDEPT026',
    status: 'paid_verified',
    createdAt: new Date(ppPaidAt.getTime() - 60 * 1000),
    updatedAt: ppPaidAt,
  });
  return rows.map((doc) => ({
    key: doc.razorpayPaymentId
      ? { $or: [{ razorpayOrderId: doc.razorpayOrderId }, { razorpayPaymentId: doc.razorpayPaymentId }] }
      : { razorpayOrderId: doc.razorpayOrderId },
    doc,
  }));
}

// ------------------------------------------------------- form submissions
// Contact categories are read from values.subject, or (for /contact page
// submissions without a subject) values.reason -- formCategoryFilter.js.
const CAREER_ROLES = ['Content Writer', 'Sanskrit Teacher', 'Video Editor', 'Web Developer', 'Research Associate'];
const INTERN_ROLES = ['Design Intern', 'Research Intern', 'Social Media Intern', 'Data Intern', 'Editorial Intern'];

function formSpecs() {
  const specs = [];
  const add = (group, count, make) => {
    for (let i = 1; i <= count; i += 1) specs.push({ group, n: i, ...make(i) });
  };
  // Finance
  add('corpus-fund', 6, () => ({ formKey: 'contact', subject: 'Corpus fund' }));
  add('donation-enquiry', 6, () => ({ formKey: 'contact', reason: 'Donation query' }));
  // Marketing
  add('newsletter', 8, () => ({ formKey: 'newsletter', newsletter: true }));
  add('press-media', 4, (i) => (i % 2 ? { formKey: 'contact', subject: 'Press & media' } : { formKey: 'contact', reason: 'Media & Press' }));
  add('testimonial-submission', 3, () => ({ formKey: 'contact', subject: 'Testimonial submission' }));
  add('institutional-partnership', 3, () => ({ formKey: 'contact', subject: 'Institutional partnership', organization: true }));
  // HR (30 rows in total: more than one 25-row page)
  add('careers', 10, (i) => ({ formKey: 'contact', subject: i <= 2 ? 'Careers' : `Careers: ${CAREER_ROLES[i % CAREER_ROLES.length]}` }));
  add('internships', 10, (i) => ({ formKey: 'contact', subject: i <= 2 ? 'Internships' : `Internships - ${INTERN_ROLES[i % INTERN_ROLES.length]}` }));
  add('volunteering', 10, (i) => (i % 3 ? { formKey: 'contact', subject: 'Volunteering' } : { formKey: 'contact', reason: 'Volunteering' }));
  // Core-only (existing authorised administrators)
  add('csr-partnership', 2, (i) => (i === 1 ? { formKey: 'contact', subject: 'CSR partnership', organization: true } : { formKey: 'contact', reason: 'CSR partnership', organization: true }));
  add('general-inquiry', 2, (i) => (i === 1 ? { formKey: 'contact', subject: 'General inquiry' } : { formKey: 'contact', reason: 'General' }));
  add('csr-enquiry', 2, () => ({ formKey: 'csr-enquiry', organization: true, mobile: true }));
  add('other-unknown', 1, () => ({ formKey: 'contact', subject: 'Something else entirely' }));
  return specs;
}

function buildFormSubmissions(now) {
  return formSpecs().map((spec, index) => {
    const ref = `${spec.group}-${pad(spec.n)}`;
    const email = `test-enquirer-${ref}@example.test`;
    const values = { email };
    if (!spec.newsletter) {
      values.name = `Test Enquirer ${spec.group.replace(/-/g, ' ')} ${pad(spec.n)}`;
      values.message = `Synthetic ${spec.group} enquiry ${pad(spec.n)} for local department functional testing.`;
    }
    if (spec.subject !== undefined) values.subject = spec.subject;
    if (spec.reason !== undefined) values.reason = spec.reason;
    if (spec.organization) values.organization = `Test Organisation ${pad(spec.n)}`;
    if (spec.mobile) values.mobile = '0000000000';
    const handled = spec.n % 3 === 0;
    const submittedAt = at(now, (index * 7) % 45, 3 + (index % 15), (index * 11) % 60, 0);
    return {
      key: { formKey: spec.formKey, 'values.email': email },
      doc: {
        _id: fixtureObjectId(`form:${spec.formKey}:${email}`),
        formKey: spec.formKey,
        values,
        status: handled ? 'handled' : 'new',
        sourceUrl: `https://example.test/forms/${spec.group}`,
        submittedAt,
        handledBy: handled ? 'test-core-admin@example.test' : null,
        notes: handled ? 'Synthetic note: followed up (test data).' : spec.n % 4 === 0 ? 'Synthetic note: awaiting reply (test data).' : null,
        notificationSent: false,
        createdAt: submittedAt,
        updatedAt: submittedAt,
      },
    };
  });
}

// ------------------------------------------------------------------ media
// Metadata only: the placeholder URLs/keys point to example.test and no
// storage object is created anywhere.
const MEDIA_ROWS = [
  // [name, kind, department|null, opts]
  ['finance-receipt-template', 'pdf', 'finance'],
  ['finance-campaign-banner', 'image', 'finance'],
  ['marketing-event-poster', 'image', 'marketing'],
  ['marketing-social-tile', 'image', 'marketing'],
  ['marketing-press-kit', 'pdf', 'marketing'],
  ['hr-careers-banner', 'image', 'hr'],
  ['hr-volunteer-handbook', 'pdf', 'hr'],
  ['blog-header-illustration', 'image', 'blog'],
  ['blog-inline-diagram', 'image', 'blog'],
  ['core-annual-report', 'pdf', null],
  ['core-homepage-hero', 'image', null],
  ['core-shared-festival-photo', 'image', null, { shared: true }],
  ['core-shared-classroom-photo', 'image', null, { shared: true }],
];

function buildMedia(now) {
  return MEDIA_ROWS.map(([name, kind, department, opts = {}], i) => {
    const ext = kind === 'pdf' ? 'pdf' : 'png';
    const storageKey = `department-test-data/${department || 'core'}/${name}.${ext}`;
    const owner = department || 'core';
    const createdAt = at(now, (i * 3) % 40, 10, i, 0);
    const doc = {
      _id: fixtureObjectId(`media:${storageKey}`),
      filename: `${name}.${ext}`,
      mimeType: kind === 'pdf' ? 'application/pdf' : 'image/png',
      size: 1024 * (i + 1),
      kind,
      storageKey,
      url: `https://example.test/${storageKey}`,
      altText: kind === 'image' ? `Synthetic test image: ${name.replace(/-/g, ' ')}` : '',
      // Synthetic uploader id: no user account is created or referenced.
      uploadedBy: fixtureObjectId(`uploader:${owner}`),
      uploadedByEmail: `test-uploader-${owner}@example.test`,
      createdAt,
      updatedAt: createdAt,
    };
    if (department) {
      doc.department = department;
      doc.visibility = 'public';
    }
    if (opts.shared) {
      doc.visibility = 'public';
      doc.sharedWithDepartments = ['blog'];
      doc.sharedBy = 'test-core-admin@example.test';
      doc.sharedAt = new Date(createdAt.getTime() + DAY_MS);
    }
    return { key: { storageKey }, doc };
  });
}

// --------------------------------------------------------------- settings
// Singleton document: inserted only when NO settings document exists.
function buildSettings(now) {
  return [
    {
      key: {},
      doc: {
        _id: fixtureObjectId('settings:singleton'),
        contactInboxEmail: 'test-contact-inbox@example.test',
        socialLinks: {
          linkedin: 'https://www.linkedin.com/company/example-test',
          x: 'https://x.com/example-test',
          youtube: 'https://www.youtube.com/@example-test',
          instagram: 'https://www.instagram.com/example-test',
          facebook: 'https://www.facebook.com/example-test',
        },
        donationBankDetails: {
          indiaAccountName: 'Test Account Name (Synthetic)',
          indiaBankName: 'Test Bank (Synthetic)',
          fcraAccountName: 'Test FCRA Account Name (Synthetic)',
          fcraBankName: 'Test FCRA Bank (Synthetic)',
        },
        financeContactEmail: 'test-finance-contact@example.test',
        maintenanceMode: false,
        createdAt: now,
        updatedAt: now,
      },
    },
  ];
}

// ------------------------------------------------------------------- blog
const BLOG_CATEGORIES = ['Test Category Learning', 'Test Category Events', 'Test Category Announcements'];

function buildBlogCategories(now) {
  return BLOG_CATEGORIES.map((name) => ({
    key: { name },
    doc: { _id: fixtureObjectId(`blogcategory:${name}`), name, createdAt: now, updatedAt: now },
  }));
}

const BLOG_POSTS = [
  // [slug, title, status, daysAgo, categories]
  ['test-published-learning-update', 'Test Post: Learning Update', 'published', 20, ['Test Category Learning']],
  ['test-published-event-recap', 'Test Post: Event Recap', 'published', 9, ['Test Category Events']],
  ['test-published-announcement', 'Test Post: Announcement', 'published', 2, ['Test Category Announcements', 'Test Category Events']],
  ['test-draft-upcoming-workshop', 'Test Draft: Upcoming Workshop', 'draft', 1, ['Test Category Events']],
  ['test-draft-reading-list', 'Test Draft: Reading List', 'draft', 0, ['Test Category Learning']],
];

function buildBlogPosts(now) {
  return BLOG_POSTS.map(([slug, title, status, daysAgo, categories]) => {
    const when = at(now, daysAgo, 6, 0, 0);
    const content = {
      title,
      excerpt: `Synthetic excerpt for ${title} (local test data).`,
      body: `<p>Synthetic body for ${title}. This post exists only for local department functional testing.</p>`,
      featuredImage: { url: `https://example.test/department-test-data/blog/${slug}.png`, alt: `Synthetic image for ${title}` },
      author: 'Test Author',
      categories,
      tags: ['test-data'],
      seo: {},
    };
    const published = status === 'published';
    return {
      key: { slug },
      doc: {
        _id: fixtureObjectId(`blogpost:${slug}`),
        slug,
        data: published ? content : null,
        draftData: published ? null : content,
        status,
        publishedAt: published ? when : null,
        createdAt: when,
        updatedAt: when,
      },
    };
  });
}

// All fixture groups, in insertion order. `schemeIdFor(slug)` resolves a
// scheme slug to the _id donations must reference (an already existing
// scheme's _id, or the fixture's deterministic _id).
export function buildDepartmentTestFixtures({ now = new Date(), schemeIdFor = (slug) => fixtureObjectId(`scheme:${slug}`) } = {}) {
  return {
    donationSchemes: buildSchemes(),
    donations: buildDonations(now, schemeIdFor),
    formSubmissions: buildFormSubmissions(now),
    media: buildMedia(now),
    siteSettings: buildSettings(now),
    blogCategories: buildBlogCategories(now),
    blogPosts: buildBlogPosts(now),
  };
}

export const FIXTURE_SCHEME_SLUGS = Object.freeze(SCHEMES.map((s) => s.slug));
