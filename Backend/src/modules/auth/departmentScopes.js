import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { buildCategoryFilter, CATEGORY_KEYS } from '../forms/formCategoryFilter.js';
import { SCHEME_PROPOSABLE_FIELDS } from '../donations/donationSchemeChanges.js';

// Central department scope definitions: which CMS sections, form
// submissions, media items and settings fields each department
// administrator role may reach. Everything here is an explicit allow-list:
// a CMS type, section, form key, category or settings field that is not
// listed is denied to every department role (core roles are unaffected --
// every helper returns null, meaning "no department restriction", for a
// non-department role). No wildcard or prefix matching is used anywhere, so
// a section added in future is never exposed automatically.
//
// These definitions grant nothing on their own: they are consumed by the
// scoped API implementations, which only become reachable once the matching
// grant set (departmentPermissionGrants.js) is approved and activated.

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

export const DEPARTMENT_OF_ROLE = deepFreeze({
  finance_admin: 'finance',
  marketing_admin: 'marketing',
  hr_admin: 'hr',
  blog_editor: 'blog',
});

export function departmentOf(roleKey) {
  return Object.prototype.hasOwnProperty.call(DEPARTMENT_OF_ROLE, roleKey) ? DEPARTMENT_OF_ROLE[roleKey] : null;
}

// --- CMS sections ------------------------------------------------------------
//
// Keys verified against the seed modules each Content type is built from
// (scripts/runSeed.js) and the admin editors (Frontend/app/admin/content,
// Frontend/components/admin/cms). changeControl:
//   'direct'   -- the owner may save drafts and publish its own sections;
//   'approval' -- changes must go through a Super Admin change request
//                 bound to the exact proposed value and draft version.

const direct = (owner) => ({ owner, changeControl: 'direct' });
const approval = (owner) => ({ owner, changeControl: 'approval' });

export const CMS_SECTION_OWNERSHIP = deepFreeze({
  'pages/home': {
    HERO_SLIDES: direct('hr'),
    HOME_ACTIVITIES: direct('hr'),
    TOPICS: direct('hr'),
    HOME_TESTIMONIALS: direct('marketing'),
    SPONSORS: direct('marketing'),
  },
  'pages/about': {
    TIMELINE_FULL: direct('hr'),
    PHASES: direct('hr'),
    EXPLORE_MORE_LINKS: direct('hr'),
    BOARD: direct('hr'),
    COMMITTEE: direct('hr'),
    ADVISORS: direct('hr'),
    CORE_TEAMS: direct('hr'),
    PATRON_CATEGORIES: direct('marketing'),
    PATRON_MATCHING_PARTNERS: direct('marketing'),
    PATRON_TESTIMONIALS: direct('marketing'),
    PATRON_TESTIMONIAL_GALLERY: direct('marketing'),
    GOLDEN_WALL: direct('marketing'),
  },
  'pages/our-work': {
    CW_PLATFORMS: direct('hr'),
    CW_PROGRAMMES: direct('hr'),
    SCHOOLS: direct('hr'),
  },
  'pages/credibility': {
    ANNUAL_REPORTS_ITEMS: direct('finance'),
    AUDIT_REPORTS_ITEMS: direct('finance'),
    COMPLIANCES_ITEMS: direct('finance'),
    AWARDS_ITEMS: direct('marketing'),
    COLLATERALS_ITEMS: direct('marketing'),
  },
  'pages/join-us': {
    CAREER_ROLES: direct('hr'),
    CAREER_STEPS: direct('hr'),
    INTERNSHIP_OPENINGS: direct('hr'),
    INTERNSHIP_REASONS: direct('hr'),
    TRACKS: direct('hr'),
    VOLUNTEER_CATEGORIES: direct('hr'),
    VOLUNTEER_FEATURED: direct('hr'),
    // Where volunteer applicants are sent: changing it changes where
    // applicant data goes, so it is approval-controlled.
    VOLUNTEER_APPLY_URL: approval('hr'),
  },
  'pages/donate': {
    BANK_TRANSFER: approval('finance'),
  },
  'pages/faq': {
    FAQ_GROUPS: direct('hr'),
  },
  'pages/contact': {
    HERO: direct('marketing'),
    ADDRESS: direct('marketing'),
    PHONE: direct('marketing'),
    OFFICE_HOURS: direct('marketing'),
    CLOSING_LINE: direct('marketing'),
  },
  'pages/media': {
    EVENT_CATEGORIES: direct('marketing'),
    PAST_EVENTS: direct('marketing'),
    UPCOMING_EVENTS: direct('marketing'),
    GALLERY_ALBUMS: direct('marketing'),
    GALLERY_VIDEOS: direct('marketing'),
    TESTIMONIALS_ALL: direct('marketing'),
    TESTIMONIALS_FEATURED: direct('marketing'),
    PRESS_CLIPPINGS: direct('marketing'),
    PRESS_CLIPPING_SECTIONS: direct('marketing'),
    PRESS_FEATURED: direct('marketing'),
    PRESS_PUBLICATIONS: direct('marketing'),
    PRESS_RADIO: direct('marketing'),
    NEWSLETTER_ARCHIVE: direct('marketing'),
    NEWSLETTER_LATEST: direct('marketing'),
    NEWSLETTER_SPECIAL: direct('marketing'),
    RESOURCE_CATEGORIES: direct('hr'),
    RESOURCE_ROWS: direct('hr'),
  },
  'pages/privacy': {
    TITLE: approval('hr'),
    BODY: approval('hr'),
    EFFECTIVE_DATE: approval('hr'),
  },
  'pages/terms': {
    TITLE: approval('hr'),
    BODY: approval('hr'),
    EFFECTIVE_DATE: approval('hr'),
  },
});

// Every other verified section, explicitly kept for core administrators,
// with the reason. 'core-decision' = ownership decided as core-only;
// 'proposed-inactive' = a department owner is proposed (see
// CMS_PROPOSED_SECTION_OWNERSHIP) but not yet approved, so it stays core-only;
// 'csr-pending' = CSR ownership awaiting management confirmation.
// 'page-text' = website-wide CMS page text, headings, notes and call-to-action
// strips (Phase 1, decision D2): Super Admin / core administrators only until
// management grants a department ownership of a specific setting.
export const CMS_CORE_ONLY_SECTIONS = deepFreeze({
  'pages/home': { SEO: 'seo', STATS: 'core-decision', STATS_UPDATED_ON: 'core-decision', CSR: 'csr-pending', COMPLIANCE_STRIP: 'regulatory', HOME_TEXT: 'page-text', ECOSYSTEM_CARDS: 'page-text' },
  'pages/about': { SEO: 'seo', PATRON_TIERS: 'legacy', PATRON_TIER_ROWS: 'legacy', CTA_STRIPS: 'page-text' },
  // The institution's approved Sanskrit name is a leadership decision, not an HR edit.
  'pages/our-work': { SEO: 'seo', CTA_STRIPS: 'page-text', INSTITUTION_SANSKRIT_NAME: 'core-decision' },
  'pages/impact': { SEO: 'seo', IMPACT: 'proposed-inactive', INPUT: 'core-decision', OUTPUT: 'core-decision', IMPACT_OVERVIEW: 'core-decision', SECTION_SUBTITLES: 'core-decision', IMPACT_PAGE_TEXT: 'page-text', SECTION_HEADINGS: 'page-text', CTA_STRIPS: 'page-text' },
  'pages/credibility': { SEO: 'seo', CREDIBILITY_SECTIONS: 'structural', SOCIAL_IMPACT_ITEMS: 'proposed-inactive', CTA_STRIPS: 'page-text' },
  'pages/join-us': {
    SEO: 'seo',
    CSR_PROJECTS: 'csr-pending',
    VOLUNTEER_STORIES: 'proposed-inactive',
    VOLUNTEER_DIRECTORY: 'proposed-inactive',
    VOLUNTEER_OPENINGS: 'proposed-inactive',
    VOLUNTEER_STATS: 'proposed-inactive',
    JOIN_US_TEXT: 'page-text',
    CAREERS_TEXT: 'page-text',
    INTERNSHIP_TEXT: 'page-text',
    VOLUNTEER_TEXT: 'page-text',
    VOLUNTEER_HIGHLIGHTS: 'page-text',
    CSR_TEXT: 'page-text',
    CSR_FLAGSHIP: 'page-text',
    CORPUS_FUND_TEXT: 'page-text',
    CORPUS_FUND_PILLARS: 'page-text',
    CTA_STRIPS: 'page-text',
  },
  'pages/donate': {
    SEO: 'seo',
    HERO: 'proposed-inactive',
    CLOSING_TAGLINE: 'proposed-inactive',
    OTHER_WAYS: 'proposed-inactive',
    COMPLIANCE_STRIP: 'regulatory',
    DONATION_SCHEMES: 'legacy',
  },
  'pages/faq': { SEO: 'seo', CTA_STRIPS: 'page-text' },
  'pages/contact': { SEO: 'seo', CONTACT_REASONS: 'form-routing', REGISTRATION_NOTE: 'regulatory', CONTACT_TEXT: 'page-text', CLOSING_LINK: 'page-text' },
  'pages/media': {
    MEDIA_SECTIONS: 'structural',
    // What Sanskrit / Where IKS: edited by core administrators and by the
    // dedicated IKS Editor role through the IKS studio (iksStudio.js), never
    // by a department through the generic CMS editor.
    WHAT_SANSKRIT_META: 'iks-studio',
    WHAT_SANSKRIT_BLOCKS: 'iks-studio',
    WHAT_SANSKRIT_CATEGORIES: 'iks-studio',
    WHAT_SANSKRIT_ROWS: 'iks-studio',
    WHERE_IKS_META: 'iks-studio',
    WHERE_IKS_BLOCKS: 'iks-studio',
    WHERE_IKS_SERIES: 'iks-studio',
    WHERE_IKS_CATEGORIES: 'iks-studio',
    WHERE_IKS_CATEGORY_META: 'iks-studio',
    WHERE_IKS_ROWS: 'iks-studio',
  },
  'pages/privacy': { SEO: 'seo' },
  'pages/terms': { SEO: 'seo' },
});

// Whole Content types kept for core administrators.
export const CMS_CORE_ONLY_TYPES = deepFreeze({
  media: 'duplicate of pages/media served to one public service call; core-only until its relationship with pages/media is verified',
});

// Proposed department ownership that is NOT active. Nothing in this table is
// read by any access helper: every section here is also listed in
// CMS_CORE_ONLY_SECTIONS and stays core-only until a reviewed change moves it
// into CMS_SECTION_OWNERSHIP.
export const CMS_PROPOSED_SECTION_OWNERSHIP = deepFreeze({
  'pages/impact': { IMPACT: { owner: 'marketing', changeControl: 'direct' } },
  'pages/credibility': { SOCIAL_IMPACT_ITEMS: { owner: 'marketing', changeControl: 'direct' } },
  'pages/donate': {
    HERO: { owner: 'finance', changeControl: 'direct' },
    CLOSING_TAGLINE: { owner: 'finance', changeControl: 'direct' },
    // Payment destinations, bank details, external payment links and other
    // sensitive values inside OTHER_WAYS must be approval-controlled.
    OTHER_WAYS: { owner: 'finance', changeControl: 'approval-for-sensitive-values' },
  },
});

// CSR ownership, pending management confirmation. Recorded for later
// approval; nothing here is active. CSR enquiries ('csr-enquiry'), CSR
// partnership submissions and CSR content (home.CSR, join-us.CSR_PROJECTS)
// remain with existing authorised administrators.
export const CSR_PROPOSED_RESPONSIBILITIES = deepFreeze({
  status: 'pending-management-confirmation',
  marketing: 'promotional CSR content and partner outreach (home.CSR copy, CSR_PROJECTS presentation)',
  finance: 'CSR financial matters (CSR funding enquiries, CSR-1 compliance, CSR receipts and reporting)',
});

export function cmsSectionsFor(roleKey, type) {
  const department = departmentOf(roleKey);
  if (!department) return null;
  const sections = Object.prototype.hasOwnProperty.call(CMS_SECTION_OWNERSHIP, type) ? CMS_SECTION_OWNERSHIP[type] : {};
  const directSections = [];
  const approvalSections = [];
  for (const [section, rule] of Object.entries(sections)) {
    if (rule.owner !== department) continue;
    (rule.changeControl === 'approval' ? approvalSections : directSections).push(section);
  }
  return { direct: directSections, approval: approvalSections, all: [...directSections, ...approvalSections] };
}

export function cmsTypesFor(roleKey) {
  if (!departmentOf(roleKey)) return null;
  return Object.keys(CMS_SECTION_OWNERSHIP).filter((type) => cmsSectionsFor(roleKey, type).all.length > 0);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Read filter: only the role's own sections (direct and approval-controlled)
// of a content data object. null data stays null.
export function filterContentSections(roleKey, type, data) {
  const sections = cmsSectionsFor(roleKey, type);
  if (!sections) return data;
  if (!isPlainObject(data)) return data == null ? data : {};
  const out = {};
  for (const section of sections.all) {
    if (Object.prototype.hasOwnProperty.call(data, section)) out[section] = data[section];
  }
  return out;
}

// Draft-save plan for a department role. `baseData` is the current draft
// (or published data); `requestedData` is what the editor submitted.
// - Owned 'direct' sections that changed are merged into the result.
// - Owned 'approval' sections that changed are NOT merged; they are listed
//   so the caller can route them to a change request.
// - Any other section that differs from baseData is forbidden (the whole
//   save must be rejected). Unchanged foreign sections echoed back by the
//   editor are ignored; sections omitted from the request are kept as is.
export function planSectionDraft(roleKey, type, baseData, requestedData) {
  const sections = cmsSectionsFor(roleKey, type);
  if (!sections) return null;
  const base = isPlainObject(baseData) ? baseData : {};
  const requested = isPlainObject(requestedData) ? requestedData : {};
  const changedDirect = [];
  const changedApproval = [];
  const forbidden = [];
  for (const [section, value] of Object.entries(requested)) {
    if (isDeepStrictEqual(value, base[section])) continue;
    if (sections.direct.includes(section)) changedDirect.push(section);
    else if (sections.approval.includes(section)) changedApproval.push(section);
    else forbidden.push(section);
  }
  const merged = { ...base };
  for (const section of changedDirect) merged[section] = requested[section];
  return {
    allowed: forbidden.length === 0,
    merged,
    changedDirect: changedDirect.sort(),
    changedApproval: changedApproval.sort(),
    forbidden: forbidden.sort(),
  };
}

// Publish plan for a department role: copies only the role's own 'direct'
// sections from the draft into the published data. Other departments'
// pending changes and approval-controlled sections stay unpublished.
export function planSectionPublish(roleKey, type, publishedData, draftData) {
  const sections = cmsSectionsFor(roleKey, type);
  if (!sections) return null;
  const published = isPlainObject(publishedData) ? publishedData : {};
  const draft = isPlainObject(draftData) ? draftData : {};
  const next = { ...published };
  const publishedSections = [];
  for (const section of sections.direct) {
    if (Object.prototype.hasOwnProperty.call(draft, section) && !isDeepStrictEqual(draft[section], published[section])) {
      next[section] = draft[section];
      publishedSections.push(section);
    }
  }
  return { next, publishedSections: publishedSections.sort() };
}

// Optimistic-concurrency token over ONLY the role's own sections of a
// content data object. Changes to other departments' sections never alter
// it, so departments do not conflict with each other; a change to any of
// the role's own sections does, so stale edits are detected.
export function sectionRevisionToken(roleKey, type, data) {
  const sections = cmsSectionsFor(roleKey, type);
  if (!sections) return null;
  const source = isPlainObject(data) ? data : {};
  const own = {};
  for (const section of sections.all) {
    own[section] = Object.prototype.hasOwnProperty.call(source, section) ? source[section] : null;
  }
  return crypto.createHash('sha256').update(canonicalJson({ type, own })).digest('hex');
}

// --- Form submissions --------------------------------------------------------
//
// Public form keys in use: 'contact', 'csr-enquiry', 'newsletter'. Contact
// submissions are categorised from their subject, or, for /contact page
// submissions without a subject, from a verified reason value
// (formCategoryFilter.js CONTACT_REASON_ALIASES).

export const FORM_SCOPES = deepFreeze({
  finance_admin: { formKeys: [], contactCategories: ['corpus-fund', 'donation-enquiry'] },
  marketing_admin: { formKeys: ['newsletter'], contactCategories: ['press-media', 'testimonial-submission', 'institutional-partnership'] },
  hr_admin: { formKeys: [], contactCategories: ['careers', 'internships', 'volunteering'] },
  blog_editor: { formKeys: [], contactCategories: [] },
});

// Kept for existing authorised administrators only.
export const FORM_CORE_ONLY = deepFreeze({
  formKeys: { 'csr-enquiry': 'CSR ownership awaiting decision' },
  contactCategories: {
    'csr-partnership': 'CSR ownership awaiting decision',
    'general-inquiry': 'unassigned general enquiries',
    'other-unknown': 'unknown or ambiguous subject',
  },
  unknownFormKeys: 'any form key not listed in FORM_SCOPES',
});

// Frozen Finance requirements with no existing source: no form key, CTA
// subject or /contact reason produces payment- or receipt-related enquiries
// today. Recorded as missing functionality, not mapped.
export const FORM_MISSING_CATEGORIES = deepFreeze({
  finance_admin: {
    'payment-enquiry': 'no existing form key, subject or contact reason',
    'receipt-enquiry': 'no existing form key, subject or contact reason',
  },
});

// The only request-body fields a department role may send when updating a
// submission -- the same two the existing PATCH endpoint accepts ('note'
// is appended to the stored notes). formKey, values (including the subject
// that determines the category), consent and source are never writable, so
// ownership cannot be moved.
export const FORM_SUBMISSION_UPDATABLE_FIELDS = Object.freeze(['status', 'note']);

const MATCH_NOTHING = Object.freeze({ _id: { $in: [] } });

export function buildFormScopeFilter(roleKey) {
  if (!departmentOf(roleKey)) return null;
  const scope = FORM_SCOPES[roleKey];
  const clauses = [
    ...scope.formKeys.map((formKey) => ({ formKey })),
    ...scope.contactCategories.map((category) => ({ formKey: 'contact', ...buildCategoryFilter(category) })),
  ];
  return clauses.length ? { $or: clauses } : { ...MATCH_NOTHING };
}

// Combines a caller-built filter with the department scope. The scope is
// always an independent $and term, so no user-supplied filter can widen it.
export function constrainFormFilter(roleKey, userFilter = {}) {
  const scope = buildFormScopeFilter(roleKey);
  if (!scope) return userFilter;
  return { $and: [userFilter || {}, scope] };
}

export function classifySubmissionUpdate(body) {
  const fields = Object.keys(isPlainObject(body) ? body : {});
  return {
    allowed: fields.filter((field) => FORM_SUBMISSION_UPDATABLE_FIELDS.includes(field)).sort(),
    forbidden: fields.filter((field) => !FORM_SUBMISSION_UPDATABLE_FIELDS.includes(field)).sort(),
  };
}

// --- Media -------------------------------------------------------------------

const IMAGE_MIME_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export const MEDIA_SCOPES = deepFreeze({
  finance_admin: { department: 'finance', uploadMimeTypes: [...IMAGE_MIME_TYPES, 'application/pdf'], sharedImageRead: false },
  marketing_admin: { department: 'marketing', uploadMimeTypes: [...IMAGE_MIME_TYPES, 'application/pdf'], sharedImageRead: false },
  // Images only: documents are blocked for HR until secure private storage
  // exists, so confidential HR documents can never reach the public library.
  hr_admin: { department: 'hr', uploadMimeTypes: [...IMAGE_MIME_TYPES], sharedImageRead: false },
  blog_editor: { department: 'blog', uploadMimeTypes: [...IMAGE_MIME_TYPES], sharedImageRead: true },
});

export const MEDIA_RULES = deepFreeze({
  departmentDeleteAllowed: false,
  confidentialDocumentUploads: 'blocked until secure private storage is implemented',
});

// Upload filename and extension rules for every administrator upload live in
// ../media/mediaFilename.js (MEDIA-001 / MEDIA-002).

// List filter for department media. Items without the new department /
// sharing fields (all existing media) never match: a missing or null
// department is NOT treated as shared or safe. Images explicitly shared with
// the department are included only for a role that may read shared images
// AND a session holding media:shared-images:read; without the permission
// (or when no permissions are given) only the department's own media match.
export const SHARED_IMAGE_READ_PERMISSION = 'media:shared-images:read';
export function buildMediaListFilter(roleKey, permissions = []) {
  if (!departmentOf(roleKey)) return null;
  const scope = MEDIA_SCOPES[roleKey];
  const clauses = [{ department: scope.department }];
  if (scope.sharedImageRead && Array.isArray(permissions) && permissions.includes(SHARED_IMAGE_READ_PERMISSION)) {
    clauses.push({ kind: 'image', visibility: 'public', sharedWithDepartments: scope.department });
  }
  return { $or: clauses };
}

export function isMediaUploadPermitted(roleKey, mimeType) {
  if (!departmentOf(roleKey)) return null;
  return MEDIA_SCOPES[roleKey].uploadMimeTypes.includes(mimeType);
}

// Attributes a department upload is stamped with (never taken from input).
export function mediaUploadAttributes(roleKey) {
  if (!departmentOf(roleKey)) return null;
  return { department: MEDIA_SCOPES[roleKey].department, visibility: 'public' };
}

export function canDeleteMedia(roleKey) {
  if (!departmentOf(roleKey)) return null;
  return MEDIA_RULES.departmentDeleteAllowed;
}

// --- Settings fields ---------------------------------------------------------

export const SETTINGS_FIELD_SCOPES = deepFreeze({
  finance_admin: { read: ['donationBankDetails', 'financeContactEmail'], write: [], changeRequest: ['donationBankDetails', 'financeContactEmail'] },
  marketing_admin: { read: ['socialLinks', 'contactInboxEmail'], write: ['socialLinks'], changeRequest: ['contactInboxEmail'] },
  hr_admin: { read: [], write: [], changeRequest: [] },
  blog_editor: { read: [], write: [], changeRequest: [] },
});

export const SETTINGS_CORE_ONLY_FIELDS = Object.freeze(['maintenanceMode']);

export function pickReadableSettings(roleKey, settings) {
  if (!departmentOf(roleKey)) return null;
  const out = {};
  for (const field of SETTINGS_FIELD_SCOPES[roleKey].read) {
    if (settings && Object.prototype.hasOwnProperty.call(settings, field)) out[field] = settings[field];
  }
  return out;
}

export function classifySettingsUpdate(roleKey, body) {
  if (!departmentOf(roleKey)) return null;
  const scope = SETTINGS_FIELD_SCOPES[roleKey];
  const result = { direct: [], changeRequest: [], forbidden: [] };
  for (const field of Object.keys(isPlainObject(body) ? body : {})) {
    if (scope.write.includes(field)) result.direct.push(field);
    else if (scope.changeRequest.includes(field)) result.changeRequest.push(field);
    else result.forbidden.push(field);
  }
  for (const key of Object.keys(result)) result[key].sort();
  return result;
}

// --- Change-controlled resources ---------------------------------------------
//
// Every path through which an approval-controlled value can change for a
// department role. The approval workflow (later checkpoint) must cover all
// of them; core administrators keep their existing direct access.

export const CHANGE_CONTROLLED_RESOURCES = deepFreeze([
  { id: 'settings.donationBankDetails', kind: 'settings-field', field: 'donationBankDetails', category: 'bank-details' },
  { id: 'settings.financeContactEmail', kind: 'settings-field', field: 'financeContactEmail', category: 'finance-contact' },
  { id: 'settings.contactInboxEmail', kind: 'settings-field', field: 'contactInboxEmail', category: 'contact-recipient' },
  // Finance changes to an existing donation scheme (public payment page):
  // only these fields, never slug, payment configuration or image
  // (donations/donationSchemeChanges.js).
  { id: 'donations.scheme-fields', kind: 'donation-scheme-fields', fields: [...SCHEME_PROPOSABLE_FIELDS], category: 'donation-scheme' },
  ...Object.entries(CMS_SECTION_OWNERSHIP).flatMap(([type, sections]) =>
    Object.entries(sections)
      .filter(([, rule]) => rule.changeControl === 'approval')
      .map(([section, rule]) => ({
        id: `cms.${type}.${section}`,
        kind: 'cms-section',
        type,
        section,
        owner: rule.owner,
        category: type === 'pages/donate' && section === 'BANK_TRANSFER' ? 'bank-details' : type === 'pages/privacy' || type === 'pages/terms' ? 'legal' : 'applicant-destination',
      }))
  ),
]);

// Canonical JSON (sorted keys) so the same value always fingerprints the
// same way.
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

// Binds an approval to the exact resource, proposed value and base version.
// Any change to the proposed value or to the underlying record (a new
// version) yields a different fingerprint, invalidating a prior approval.
export function changeRequestFingerprint({ resourceId, proposedValue, baseVersion }) {
  if (!CHANGE_CONTROLLED_RESOURCES.some((resource) => resource.id === resourceId)) {
    throw new Error(`Unknown change-controlled resource "${resourceId}".`);
  }
  if (baseVersion === undefined || baseVersion === null || baseVersion === '') {
    throw new Error('A base version is required to bind an approval.');
  }
  return crypto
    .createHash('sha256')
    .update(canonicalJson({ resourceId, proposedValue, baseVersion: String(baseVersion) }))
    .digest('hex');
}

export { CATEGORY_KEYS as KNOWN_FORM_CATEGORIES };
