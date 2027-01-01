// CMS-managed text for the Join Us pages (Phase 1, workstream A).
//
// ONE source of fallback text for both the public pages and the Admin forms:
// every default below is the exact text the public pages showed before these
// settings existed, so deploying them changes nothing visible. The general
// page-text rules live in lib/cmsPageText.mjs:
//   never saved -> the default below; saved text -> that text (trimmed);
//   saved empty -> the element is hidden (the default never comes back).
//
// Settings (content type pages/join-us, Super Admin only):
//   JOIN_US_TEXT, CAREERS_TEXT, INTERNSHIP_TEXT, VOLUNTEER_TEXT, CSR_TEXT,
//   CORPUS_FUND_TEXT (page text), VOLUNTEER_HIGHLIGHTS and
//   CORPUS_FUND_PILLARS (lists), CSR_FLAGSHIP (one project object).
// Per-role work mode / location note live INSIDE the existing CAREER_ROLES
// items (HR-editable): see resolveRoleWorkplace below.

import { isPlainObject, isSafeLink, resolveList, resolvePageText, resolveTextField, validatePageText } from './cmsPageText.mjs';

// ---------------------------------------------------------------------------
// Field definitions (key, Admin label, limits). `notShown`: only used as the
// hidden (screen-reader / search-engine) page heading -- decision D3.

const f = (key, label, extra = {}) => ({ key, label, ...extra });

export const JOIN_US_TEXT_DEFAULTS = Object.freeze({
  pageTitle: 'Careers, internships, and volunteering — one mission.',
  exploreLabel: 'Explore pathway',
});
export const JOIN_US_TEXT_FIELDS = [
  f('pageTitle', 'Page heading (hidden)', { required: true, maxLength: 160, notShown: true }),
  f('exploreLabel', '"Explore pathway" link text on each card', { maxLength: 60 }),
];

export const CAREERS_TEXT_DEFAULTS = Object.freeze({
  pageTitle: 'Build free Sanskrit education at scale.',
  openingsEyebrow: 'Openings',
  openingsLabel: 'Active Roles',
  teamsEyebrow: 'Teams',
  teamsLabel: 'Departments',
  campusEyebrow: 'Campus',
  campusLabel: 'Bengaluru On-site',
  processEyebrow: 'Process',
  processLabel: 'How We Hire',
  rolesEyebrow: 'Open Positions',
  rolesHeading: 'Explore open roles',
  noRolesTitle: 'No open roles right now',
  noRolesText: 'Check back soon, or send us an open application below.',
  noMatchTitle: 'No matching roles found',
  noMatchText: 'Try another keyword or reset your department filters.',
  noDescriptionText: 'For further information about this position, please contact our recruitment team.',
  detailsLabel: 'Details',
  applyLabel: 'Apply now',
  defaultWorkModeLabel: 'On-site',
  locationNoteLabel: 'Location note:',
  defaultLocationNote: 'This role is based on-site at our Bengaluru campus to collaborate closely with faculty and production teams.',
  hiringEyebrow: 'Candidate Journey',
  hiringHeading: 'How we hire',
  hiringSubtitle: 'A transparent, personal hiring process focused on craft, mission alignment, and team fit.',
  workplaceNoteLabel: 'Workplace note:',
  workplaceNote: 'Most roles are based on-site at our Bengaluru campus; work-from-home is not available.',
});

const CARD_HINT = 'Leave both texts of a card empty to hide that card. The number is always counted automatically.';
export const CAREERS_PAGE_FIELDS = [
  f('pageTitle', 'Page heading (hidden)', { required: true, maxLength: 160, notShown: true }),
  f('openingsEyebrow', 'Summary card 1 (open roles count): small label', { maxLength: 40 }),
  f('openingsLabel', 'Summary card 1: text', { maxLength: 40, hint: CARD_HINT }),
  f('teamsEyebrow', 'Summary card 2 (departments count): small label', { maxLength: 40 }),
  f('teamsLabel', 'Summary card 2: text', { maxLength: 40, hint: CARD_HINT }),
  f('campusEyebrow', 'Summary card 3 (campus): small label', { maxLength: 40 }),
  f('campusLabel', 'Summary card 3: text', { maxLength: 40, hint: 'Leave both texts empty to hide this card.' }),
  f('processEyebrow', 'Summary card 4 (link to hiring process): small label', { maxLength: 40 }),
  f('processLabel', 'Summary card 4: text', { maxLength: 40, hint: 'Leave both texts empty to hide this card.' }),
  f('rolesEyebrow', 'Roles board: small label', { maxLength: 60 }),
  f('rolesHeading', 'Roles board: heading', { maxLength: 120 }),
  f('noRolesTitle', 'When there are no open roles: title', { maxLength: 120 }),
  f('noRolesText', 'When there are no open roles: text', { multiline: true, maxLength: 300 }),
  f('noMatchTitle', 'When a search finds no roles: title', { maxLength: 120 }),
  f('noMatchText', 'When a search finds no roles: text', { multiline: true, maxLength: 300 }),
  f('noDescriptionText', 'Role details: text shown when a role has no description', { multiline: true, maxLength: 300 }),
  f('detailsLabel', '"Details" button text', { required: true, maxLength: 40 }),
  f('applyLabel', '"Apply now" button text', { required: true, maxLength: 40 }),
  f('defaultWorkModeLabel', 'Default work mode shown after the location in role details', {
    maxLength: 40,
    hint: 'Used for roles whose own work mode is "Use page default". Empty = no work mode shown for those roles.',
  }),
  f('locationNoteLabel', 'Role details: location note label', { maxLength: 40 }),
  f('defaultLocationNote', 'Role details: default location note', {
    multiline: true,
    maxLength: 300,
    hint: 'Used for roles whose own location note is "Use page default". Empty = no note for those roles.',
  }),
  f('workplaceNoteLabel', 'Workplace note: label', { maxLength: 40 }),
  f('workplaceNote', 'Workplace note: text', {
    multiline: true,
    maxLength: 300,
    hint: 'Shown below the hiring steps. Leave the text empty to remove the whole note.',
  }),
];
export const CAREERS_HIRING_FIELDS = [
  f('hiringEyebrow', '"How we hire": small label', { maxLength: 60 }),
  f('hiringHeading', '"How we hire": heading', { maxLength: 120 }),
  f('hiringSubtitle', '"How we hire": subtitle', { multiline: true, maxLength: 300 }),
];
export const CAREERS_TEXT_FIELDS = [...CAREERS_PAGE_FIELDS, ...CAREERS_HIRING_FIELDS];

export const INTERNSHIP_TEXT_DEFAULTS = Object.freeze({
  pageTitle: 'Internship',
  reasonsHeading: 'Why intern at Vyoma?',
  openingsHeading: 'Current Internship Opportunities',
  emptyStateText:
    'Vyoma welcomes internship applications throughout the year. We encourage interested candidates to apply. Our team will review your application based on suitable opportunities.',
  skillLabel: 'Skill required:',
  startLabel: 'Start:',
  durationLabel: 'Duration:',
  stipendLabel: 'Stipend:',
  eligibilityLabel: 'Eligibility:',
  applyLabel: 'Apply →',
});
export const INTERNSHIP_TEXT_FIELDS = [
  f('pageTitle', 'Page heading (hidden)', { required: true, maxLength: 160, notShown: true }),
  f('reasonsHeading', '"Why intern at Vyoma?" heading', { maxLength: 120 }),
  f('openingsHeading', 'Openings heading', { maxLength: 120 }),
  f('emptyStateText', 'Message when there are no openings', { multiline: true, maxLength: 400 }),
  f('skillLabel', 'Opening label: skill', { maxLength: 40, hint: 'Shown before each value. Empty = the value is shown without a label.' }),
  f('startLabel', 'Opening label: start date', { maxLength: 40 }),
  f('durationLabel', 'Opening label: duration', { maxLength: 40 }),
  f('stipendLabel', 'Opening label: stipend', { maxLength: 40 }),
  f('eligibilityLabel', 'Opening label: eligibility', { maxLength: 40 }),
  f('applyLabel', 'Opening "Apply" button text', { required: true, maxLength: 40 }),
];

export const VOLUNTEER_TEXT_DEFAULTS = Object.freeze({
  pageTitle: 'Volunteer',
  openingsEyebrow: 'Openings',
  openingsLabel: 'Requirements',
  waysEyebrow: 'Ways to Help',
  waysLabel: 'Streams',
  spotlightsEyebrow: 'Spotlights',
  spotlightsLabel: 'Community',
  formatEyebrow: 'Format',
  formatLabel: 'Remote · Office',
  sevaCallBadge: 'Seva Call',
  sevaCallText: "To accomplish our vision, we need more volunteers who can join hands with us and make a difference in other people's lives.",
  sevaCallApplyLabel: 'Become a Volunteer',
  sevaCallLink: 'Explore roles',
  requirementsEyebrow: 'Open Seva Tasks',
  requirementsHeading: 'Current Volunteer Requirements',
  requirementsSubtitle: 'Active hands-on requirements where you can contribute right now.',
  requirementEffortLabel: 'Est.',
  requirementSanskritLabel: 'Sanskrit:',
  requirementLanguagesLabel: 'Required languages:',
  requirementApplyLabel: 'Apply to volunteer',
  whyHeading: 'Why volunteer at Vyoma? You Learn while you Serve!',
  whyText:
    'Vyoma is a special place where a volunteer becomes a student too in the process of serving and getting impacted at various levels. Thus, you step in for seva and get in return abundant knowledge related to the 3‘S’ (Saṃskṛta · Saṃskṛti · Saṃskāra) apart from the joy of helping others.',
  whyStep1: 'You become a volunteer at Vyoma',
  whyStep2: 'You utilize your skills for seva',
  whyStep3: 'You end up learning and gaining knowledge with sense of fulfillment',
  areasEyebrow: 'Areas of Seva',
  areasHeading: 'How You Can Help Us?',
  areasSubtitle: 'Contribute across content development, online pathashala support, technology, outreach, student programmes, or flexible seva schedules.',
  areaCountOne: 'way to contribute',
  areaCountMany: 'ways to contribute',
  featuredEyebrow: 'Volunteers of the Ayanam & Spotlights',
  featuredHeading: 'Featured volunteers',
  spotlightBadge: 'Volunteer Spotlight',
  reflectionsEyebrow: 'Volunteer Reflections',
  reflectionsHeading: 'Transformation Stories from our Volunteers',
  reflectionsSubtitle: 'Click any story card to zoom in and read how volunteers experience seva and Sanskrit learning at Vyoma.',
  directoryEyebrow: 'Our Volunteer Community',
  directoryHeading: 'Meet Our Volunteers',
  directoryAllTab: 'All Volunteers',
});
export const VOLUNTEER_TEXT_FIELDS = [
  f('pageTitle', 'Page heading (hidden)', { required: true, maxLength: 160, notShown: true }),
  f('openingsEyebrow', 'Summary card 1 (requirements count): small label', { maxLength: 40 }),
  f('openingsLabel', 'Summary card 1: text', { maxLength: 40, hint: CARD_HINT }),
  f('waysEyebrow', 'Summary card 2 (ways to help count): small label', { maxLength: 40 }),
  f('waysLabel', 'Summary card 2: text after the number of categories', {
    maxLength: 40,
    hint: 'Shown as "<number of categories> Streams". ' + CARD_HINT,
  }),
  f('spotlightsEyebrow', 'Summary card 3 (featured volunteers count): small label', { maxLength: 40 }),
  f('spotlightsLabel', 'Summary card 3: text', { maxLength: 40, hint: CARD_HINT }),
  f('formatEyebrow', 'Summary card 4 (format): small label', { maxLength: 40 }),
  f('formatLabel', 'Summary card 4: text', { maxLength: 40, hint: 'Leave both texts empty to hide this card.' }),
  f('sevaCallBadge', '"Seva Call" banner: badge', { maxLength: 40 }),
  f('sevaCallText', '"Seva Call" banner: text', { multiline: true, maxLength: 300, hint: 'Leave the badge and the text empty to hide the banner.' }),
  f('sevaCallApplyLabel', '"Seva Call" banner: button text (when a Volunteer Apply URL is set)', { maxLength: 40, hint: 'Opens the Volunteer Apply URL. Empty = no button.' }),
  f('sevaCallLink', '"Seva Call" banner: link text (when no Volunteer Apply URL is set)', { maxLength: 40, hint: 'Scrolls to "How You Can Help Us?". Empty = no link.' }),
  f('requirementsEyebrow', 'Volunteer requirements: small label', { maxLength: 60 }),
  f('requirementsHeading', 'Volunteer requirements: heading', { maxLength: 120 }),
  f('requirementsSubtitle', 'Volunteer requirements: subtitle', { multiline: true, maxLength: 300 }),
  f('requirementEffortLabel', 'Requirement card: label before the estimated effort', { maxLength: 40, hint: 'Empty = the effort is shown without a label.' }),
  f('requirementSanskritLabel', 'Requirement card: label before the Sanskrit knowledge', { maxLength: 40 }),
  f('requirementLanguagesLabel', 'Requirement card: label before the languages', { maxLength: 40 }),
  f('requirementApplyLabel', 'Requirement card: apply button text', { required: true, maxLength: 40 }),
  f('whyHeading', '"Why volunteer at Vyoma?": heading', { maxLength: 160 }),
  f('whyText', '"Why volunteer at Vyoma?": text', { multiline: true, maxLength: 600 }),
  f('whyStep1', '"Why volunteer": step 1', { maxLength: 160, hint: 'Empty = the step is not shown; the remaining steps are renumbered.' }),
  f('whyStep2', '"Why volunteer": step 2', { maxLength: 160 }),
  f('whyStep3', '"Why volunteer": step 3', { maxLength: 160 }),
  f('areasEyebrow', '"Areas of Seva": small label', { maxLength: 60 }),
  f('areasHeading', '"How You Can Help Us?": heading', { maxLength: 120 }),
  f('areasSubtitle', '"How You Can Help Us?": subtitle', { multiline: true, maxLength: 300 }),
  f('areaCountOne', 'Category card footer after the number (one item)', { maxLength: 40, hint: 'Shown as "1 way to contribute".' }),
  f('areaCountMany', 'Category card footer after the number (several items)', {
    maxLength: 40,
    hint: 'Shown as "5 ways to contribute". Leave both footer texts empty to hide the footer.',
  }),
  f('featuredEyebrow', 'Featured volunteers: small label', { maxLength: 60 }),
  f('featuredHeading', '"Featured volunteers": heading', { maxLength: 120 }),
  f('spotlightBadge', 'Featured volunteer badge when the volunteer has no role', {
    maxLength: 60,
    hint: 'Shown on a featured volunteer card whose "Role / Location" is blank. Empty = no badge.',
  }),
  f('reflectionsEyebrow', 'Stories gallery: small label', { maxLength: 60 }),
  f('reflectionsHeading', 'Stories gallery: heading', { maxLength: 120 }),
  f('reflectionsSubtitle', 'Stories gallery: subtitle', { multiline: true, maxLength: 300 }),
  f('directoryEyebrow', 'Volunteer directory: small label', { maxLength: 60 }),
  f('directoryHeading', 'Volunteer directory: heading', { maxLength: 120 }),
  f('directoryAllTab', 'Volunteer directory: "All" tab text', { required: true, maxLength: 40 }),
];

export const VOLUNTEER_HIGHLIGHTS_DEFAULT = Object.freeze([
  Object.freeze({
    title: 'Sanskrit Expertise Not Required',
    body: 'Vyoma is where Sanskrit meets technology — bring your craft, teaching, or tech skills',
    active: true,
  }),
  Object.freeze({
    title: 'Students Are Also Welcome',
    body: 'Ideal for students & working professionals seeking short-term or ongoing projects',
    active: true,
  }),
  Object.freeze({
    title: 'Your Seva, Your Time',
    body: 'Contribute from home or at our Bengaluru office on weekdays, weekends, or special events',
    active: true,
  }),
]);

export const CSR_TEXT_DEFAULTS = Object.freeze({
  pageTitle: 'CSR Projects',
  intro: 'We have registered for undertaking CSR activities in Sanskrit education and Indian Knowledge Systems.',
  registrationBadge: 'CSR-registered with MCA · Registration No. CSR00025464',
  mandatesBadge: 'CSR 2026 – 2027',
  mandatesText:
    'Explore Vyoma’s listed CSR initiatives across education, heritage preservation, research, and institutional infrastructure.',
  partnerButton: 'Enquire',
  enquiryHeading: 'Kindly share your details, we will get in touch with you',
  submitLabel: 'Submit',
});
export const CSR_TEXT_FIELDS = [
  f('pageTitle', 'Page heading', { required: true, maxLength: 120 }),
  f('intro', 'Introduction', { multiline: true, maxLength: 300 }),
  f('registrationBadge', 'Registration badge', { maxLength: 120, hint: 'Shown under the introduction. Empty = no badge.' }),
  f('mandatesBadge', 'Summary banner: badge', { maxLength: 60 }),
  f('mandatesText', 'Summary banner: text', { multiline: true, maxLength: 400, hint: 'Leave the badge and the text empty to hide the banner.' }),
  f('partnerButton', '"Enquire" button text (mission project and project rows)', { required: true, maxLength: 40 }),
  f('enquiryHeading', 'Enquiry form heading', { maxLength: 120 }),
  f('submitLabel', 'Enquiry form submit button text', { required: true, maxLength: 40 }),
];

export const CSR_FLAGSHIP_DEFAULTS = Object.freeze({
  name: 'SSS Experience Center – Vyoma HQ',
  category: 'Building Infrastructure / CAPEX',
  cost: 'Estimated cost: Rs 15.00 Crores (Excluding Land Cost)',
  body: 'Samskrita, Samskriti, and Samskara experience centre — a unique Sanskrit hub with classrooms, e-learning spaces, library, recording studio, auditorium, meeting rooms, and a research centre.',
  imageCaption: '',
});
export const CSR_FLAGSHIP_FIELDS = [
  f('name', 'Project name', {
    required: true,
    maxLength: 160,
    hint: 'Also offered as a "Project of interest" option in the enquiry form.',
  }),
  f('category', 'Category', { maxLength: 80 }),
  f('cost', 'Cost', { maxLength: 80 }),
  f('body', 'Description', { multiline: true, maxLength: 600 }),
  f('imageCaption', 'Placeholder caption (shown only while no image is chosen)', { maxLength: 80 }),
];

export const CORPUS_FUND_TEXT_DEFAULTS = Object.freeze({
  pageTitle: 'Corpus Fund',
  eyebrow: 'Endowment Seva',
  heading: 'Sustaining free Sanskrit for generations',
  body: 'For this Seva to continue, a corpus fund is needed, through the interest of which, regular activities of Vyoma can be conducted.',
  schemesText: 'Looking for active donation schemes or direct bank transfer today?',
  schemesLinkLabel: 'Explore active schemes',
  schemesLinkHref: '/donate',
});
export const CORPUS_FUND_TEXT_FIELDS = [
  f('pageTitle', 'Page heading (hidden)', { required: true, maxLength: 160, notShown: true }),
  f('eyebrow', 'Small label', { maxLength: 60 }),
  f('heading', 'Heading', { maxLength: 160 }),
  f('body', 'Text', { multiline: true, maxLength: 600 }),
  f('schemesText', 'Footer text', { maxLength: 200 }),
  f('schemesLinkLabel', 'Footer link text', { maxLength: 60, hint: 'Empty = no link.' }),
  f('schemesLinkHref', 'Footer link address', {
    maxLength: 300,
    hint: 'A site path such as /donate, or a full https:// address. Empty = no link.',
  }),
];

export const CORPUS_FUND_PILLARS_DEFAULT = Object.freeze([
  Object.freeze({
    title: 'Capital Preserved Permanently',
    body: 'Endowment principal stays intact while annual interest funds Vyoma’s ongoing programs sustainably.',
    active: true,
  }),
  Object.freeze({
    title: 'Powers Free Sanskrit Access',
    body: 'Supports faculty, course hosting, open Sanskrit archives, and rural value-education outreach.',
    active: true,
  }),
  Object.freeze({
    title: 'Audited 80G & FCRA Governance',
    body: 'Registered non-profit with transparent annual reporting and verified statutory compliance.',
    active: true,
  }),
]);

// ---------------------------------------------------------------------------
// Public resolvers

export const resolveJoinUsText = (stored) => resolvePageText(stored, JOIN_US_TEXT_DEFAULTS);
export const resolveCareersText = (stored) => resolvePageText(stored, CAREERS_TEXT_DEFAULTS);
export const resolveInternshipText = (stored) => resolvePageText(stored, INTERNSHIP_TEXT_DEFAULTS);
export const resolveVolunteerText = (stored) => resolvePageText(stored, VOLUNTEER_TEXT_DEFAULTS);
export const resolveCsrText = (stored) => resolvePageText(stored, CSR_TEXT_DEFAULTS);
export const resolveCorpusFundText = (stored) => resolvePageText(stored, CORPUS_FUND_TEXT_DEFAULTS);

// "Label value" with the label left out when it was saved empty.
export function labelled(label, value) {
  return label ? `${label} ${value}` : String(value ?? '');
}

// A list of { title, body } cards. Missing -> default list; [] -> none;
// hidden (active:false) items and items with neither title nor body are dropped.
function resolveCards(stored, fallback) {
  return resolveList(stored, fallback)
    .filter(isPlainObject)
    .map((item) => ({ title: typeof item.title === 'string' ? item.title.trim() : '', body: typeof item.body === 'string' ? item.body.trim() : '' }))
    .filter((item) => item.title || item.body);
}
export const resolveVolunteerHighlights = (stored) => resolveCards(stored, VOLUNTEER_HIGHLIGHTS_DEFAULT);
export const resolveCorpusPillars = (stored) => resolveCards(stored, CORPUS_FUND_PILLARS_DEFAULT);

// Tailwind needs literal class names: columns for 1..3 cards from `sm` up.
const SM_COLS = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' };
export function smGridCols(count, max) {
  return SM_COLS[Math.max(1, Math.min(count, max))];
}

// The flagship CSR project. null = not shown (switched off, or no name).
export function resolveCsrFlagship(stored) {
  if (isPlainObject(stored) && stored.visible === false) return null;
  const text = resolvePageText(stored, CSR_FLAGSHIP_DEFAULTS);
  if (!text.name) return null;
  const image = isPlainObject(stored) && isPlainObject(stored.image) && typeof stored.image.url === 'string' && stored.image.url ? stored.image : null;
  return { ...text, image };
}

// The Corpus Fund footer link: only when both its text and a safe address exist.
export function resolveCorpusSchemesLink(text) {
  const href = text.schemesLinkHref;
  if (!text.schemesLinkLabel || !href || !isSafeLink(href)) return null;
  return { label: text.schemesLinkLabel, href };
}

// ---------------------------------------------------------------------------
// Per-role workplace details, stored on each CAREER_ROLES item (HR-editable).
//   workMode:      missing / null -> page default (CAREERS_TEXT.defaultWorkModeLabel,
//                  'On-site' unless changed); 'On-site' | 'Hybrid' | 'Remote' -> that
//                  label; '' -> no work mode label.
//   locationNote:  missing / null -> page default (CAREERS_TEXT.defaultLocationNote);
//                  text -> that text; '' -> no note.
export const WORK_MODES = Object.freeze(['On-site', 'Hybrid', 'Remote']);
export const ROLE_WORKPLACE_KEYS = Object.freeze(['workMode', 'locationNote']);

const ownString = (obj, key) => isPlainObject(obj) && Object.prototype.hasOwnProperty.call(obj, key) && typeof obj[key] === 'string';

export function resolveRoleWorkplace(role, careersText = CAREERS_TEXT_DEFAULTS) {
  let modeLabel;
  let explicitMode = false;
  if (ownString(role, 'workMode')) {
    const v = role.workMode.trim();
    modeLabel = v === '' || WORK_MODES.includes(v) ? v : careersText.defaultWorkModeLabel ?? '';
    explicitMode = v === '' || WORK_MODES.includes(v);
  } else {
    modeLabel = careersText.defaultWorkModeLabel ?? '';
  }
  const locationNote = ownString(role, 'locationNote') ? role.locationNote.trim() : careersText.defaultLocationNote ?? '';
  return { modeLabel, explicitMode, locationNote };
}

export function validateCareerRoleWorkplace(roles) {
  if (!Array.isArray(roles)) return null;
  for (let i = 0; i < roles.length; i += 1) {
    const r = roles[i];
    if (!isPlainObject(r)) continue;
    const name = (typeof r.title === 'string' && r.title.trim()) || `Role ${i + 1}`;
    if (r.workMode !== undefined && r.workMode !== null) {
      if (typeof r.workMode !== 'string' || (r.workMode.trim() !== '' && !WORK_MODES.includes(r.workMode.trim()))) {
        return `Work mode for "${name}" must be On-site, Hybrid, Remote or none.`;
      }
    }
    if (r.locationNote !== undefined && r.locationNote !== null) {
      if (typeof r.locationNote !== 'string') return `Location note for "${name}" must be text.`;
      if (r.locationNote.trim().length > 300) return `Location note for "${name}" can be at most 300 characters.`;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Admin validation for every new pages/join-us setting.

function validateCardList(stored, label) {
  if (stored === undefined) return null;
  if (!Array.isArray(stored)) return `${label}: the saved list is invalid.`;
  for (let i = 0; i < stored.length; i += 1) {
    const item = stored[i];
    if (!isPlainObject(item)) return `${label}: item ${i + 1} is malformed.`;
    const err = validatePageText(
      item,
      [
        { key: 'title', label: 'Title', required: true, maxLength: 120 },
        { key: 'body', label: 'Text', maxLength: 300 },
      ],
      `${label}, item ${i + 1}`,
    );
    if (err) return err;
    if (!Object.prototype.hasOwnProperty.call(item, 'title')) return `${label}, item ${i + 1}: "Title" is required.`;
  }
  return null;
}

export function validateJoinUsPageSettings(data) {
  const d = isPlainObject(data) ? data : {};
  const checks = [
    () => validatePageText(d.JOIN_US_TEXT, JOIN_US_TEXT_FIELDS, 'Join Us page text'),
    () => validatePageText(d.CAREERS_TEXT, CAREERS_TEXT_FIELDS, 'Careers page text'),
    () => validatePageText(d.INTERNSHIP_TEXT, INTERNSHIP_TEXT_FIELDS, 'Internship page text'),
    () => validatePageText(d.VOLUNTEER_TEXT, VOLUNTEER_TEXT_FIELDS, 'Volunteer page text'),
    () => validatePageText(d.CSR_TEXT, CSR_TEXT_FIELDS, 'CSR page text'),
    () => validatePageText(d.CORPUS_FUND_TEXT, CORPUS_FUND_TEXT_FIELDS, 'Corpus Fund page text'),
    () => {
      const href = resolveTextField(d.CORPUS_FUND_TEXT, 'schemesLinkHref', '');
      return isPlainObject(d.CORPUS_FUND_TEXT) && href && !isSafeLink(href)
        ? 'Corpus Fund page text: the footer link address must start with / or https:// (or be left empty).'
        : null;
    },
    () => validateCardList(d.VOLUNTEER_HIGHLIGHTS, 'Volunteer highlights'),
    () => validateCardList(d.CORPUS_FUND_PILLARS, 'Corpus Fund pillars'),
    () => {
      const s = d.CSR_FLAGSHIP;
      if (s === undefined) return null;
      if (!isPlainObject(s)) return 'CSR flagship project: the saved settings are invalid.';
      if ('visible' in s && typeof s.visible !== 'boolean') return 'CSR flagship project: "Show" must be on or off.';
      if (s.image !== undefined && s.image !== null && !(isPlainObject(s.image) && typeof s.image.url === 'string')) {
        return 'CSR flagship project: the image is invalid.';
      }
      // A switched-off flagship may keep a blank name; a shown one needs it.
      const fields = s.visible === false ? CSR_FLAGSHIP_FIELDS.map((x) => ({ ...x, required: false })) : CSR_FLAGSHIP_FIELDS;
      return validatePageText(s, fields, 'CSR flagship project');
    },
    () => validateCareerRoleWorkplace(d.CAREER_ROLES),
  ];
  for (const check of checks) {
    const err = check();
    if (err) return err;
  }
  return null;
}

// Admin helpers for the per-role fields --------------------------------------

// What the role's two controls show. workMode: '__default' (field missing),
// a WORK_MODES value, or '' (no label). noteMode: 'default' | 'custom' | 'none'.
export function roleWorkplaceChoice(role) {
  const workMode = ownString(role, 'workMode') ? (WORK_MODES.includes(role.workMode.trim()) || role.workMode.trim() === '' ? role.workMode.trim() : '__default') : '__default';
  let noteMode = 'default';
  if (ownString(role, 'locationNote')) noteMode = role.locationNote === '' ? 'none' : 'custom';
  return { workMode, noteMode };
}

// A new role object with the change applied. "Use page default" removes the
// field again, so the role follows CAREERS_TEXT exactly like a role that
// never had it. Other fields are never touched.
export function setRoleWorkplace(role, change) {
  const next = { ...(isPlainObject(role) ? role : {}) };
  if ('workMode' in change) {
    if (change.workMode === '__default') delete next.workMode;
    else next.workMode = WORK_MODES.includes(change.workMode) ? change.workMode : '';
  }
  if ('noteMode' in change) {
    if (change.noteMode === 'default') delete next.locationNote;
    else if (change.noteMode === 'none') next.locationNote = '';
    else if (change.noteMode === 'custom') {
      const current = ownString(role, 'locationNote') && role.locationNote !== '' ? role.locationNote : null;
      // Start the custom note from the current page default so it is never blank by accident.
      next.locationNote = current ?? CAREERS_TEXT_DEFAULTS.defaultLocationNote;
    }
  }
  if ('locationNote' in change) next.locationNote = String(change.locationNote ?? '');
  return next;
}
