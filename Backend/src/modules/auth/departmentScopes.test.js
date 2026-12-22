// Department scope definitions: CMS ownership completeness and rules, form,
// media and settings scopes, change-controlled resources. Pure -- no
// database (query semantics are covered in departmentScopeQueries.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as home from '../../../scripts/seedData/home.js';
import * as about from '../../../scripts/seedData/about.js';
import * as ourWork from '../../../scripts/seedData/ourWork.js';
import * as impact from '../../../scripts/seedData/impact.js';
import * as credibility from '../../../scripts/seedData/credibility.js';
import * as joinUs from '../../../scripts/seedData/joinUs.js';
import * as donate from '../../../scripts/seedData/donate.js';
import * as faq from '../../../scripts/seedData/faq.js';
import * as contact from '../../../scripts/seedData/contact.js';
import * as media from '../../../scripts/seedData/media.js';
import * as privacy from '../../../scripts/seedData/privacy.js';
import * as terms from '../../../scripts/seedData/terms.js';
import { ALLOWED_TOP_LEVEL_KEYS } from '../settings/setting.model.js';
import {
  CHANGE_CONTROLLED_RESOURCES,
  CMS_CORE_ONLY_SECTIONS,
  CMS_CORE_ONLY_TYPES,
  CMS_SECTION_OWNERSHIP,
  FORM_CORE_ONLY,
  FORM_SCOPES,
  FORM_SUBMISSION_UPDATABLE_FIELDS,
  KNOWN_FORM_CATEGORIES,
  MEDIA_RULES,
  MEDIA_SCOPES,
  SETTINGS_CORE_ONLY_FIELDS,
  SETTINGS_FIELD_SCOPES,
  canDeleteMedia,
  changeRequestFingerprint,
  classifySettingsUpdate,
  classifySubmissionUpdate,
  cmsSectionsFor,
  cmsTypesFor,
  departmentOf,
  filterContentSections,
  isMediaUploadPermitted,
  mediaUploadAttributes,
  pickReadableSettings,
  planSectionDraft,
  planSectionPublish,
} from './departmentScopes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEPARTMENT_ROLES = ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor'];
const CORE_ROLES = ['super_admin', 'admin'];

// Section keys of every Content type, rebuilt exactly as scripts/runSeed.js
// builds `data` (module exports; DONATION_SCHEMES is stripped from
// pages/donate but kept here as a known legacy key), plus keys written only
// by the admin editors (verified in Frontend/app/admin/content and
// Frontend/components/admin/cms).
const keys = (mod) => Object.keys(mod);
const KNOWN_SECTIONS = {
  'pages/home': keys(home),
  'pages/about': [...keys(about), 'PATRON_TIERS', 'PATRON_TIER_ROWS'],
  'pages/our-work': keys(ourWork),
  'pages/impact': keys(impact),
  'pages/credibility': [...keys(credibility), 'AUDIT_REPORTS_ITEMS'],
  'pages/join-us': keys(joinUs),
  'pages/donate': keys(donate),
  'pages/faq': keys(faq),
  'pages/contact': keys(contact),
  'pages/media': [...keys(media), 'GALLERY_VIDEOS'],
  'pages/privacy': keys(privacy),
  'pages/terms': keys(terms),
};

// --- CMS ownership -----------------------------------------------------------

test('every known section of every content type is classified exactly once (owned or core-only)', () => {
  for (const [type, known] of Object.entries(KNOWN_SECTIONS)) {
    const owned = Object.keys(CMS_SECTION_OWNERSHIP[type] || {});
    const coreOnly = Object.keys(CMS_CORE_ONLY_SECTIONS[type] || {});
    const overlap = owned.filter((s) => coreOnly.includes(s));
    assert.deepEqual(overlap, [], `${type}: classified twice`);
    assert.deepEqual([...owned, ...coreOnly].sort(), [...new Set(known)].sort(), `${type}: classification must match the verified keys`);
  }
});

test('ownership covers only verified content types and keys (no invented sections)', () => {
  for (const [type, sections] of Object.entries(CMS_SECTION_OWNERSHIP)) {
    assert.ok(KNOWN_SECTIONS[type], `unknown type ${type}`);
    for (const section of Object.keys(sections)) assert.ok(KNOWN_SECTIONS[type].includes(section), `${type}.${section}`);
  }
  assert.ok(!Object.prototype.hasOwnProperty.call(CMS_SECTION_OWNERSHIP, 'media'), 'the duplicate "media" type stays core-only');
  assert.ok(CMS_CORE_ONLY_TYPES.media);
});

test('ownership uses explicit keys only and every owner is a real department', () => {
  const departments = new Set(['finance', 'marketing', 'hr', 'blog']);
  for (const [type, sections] of Object.entries(CMS_SECTION_OWNERSHIP)) {
    for (const [section, rule] of Object.entries(sections)) {
      assert.match(section, /^[A-Z][A-Z0-9_]*$/, `${type}.${section}`);
      assert.ok(departments.has(rule.owner), `${type}.${section}`);
      assert.ok(['direct', 'approval'].includes(rule.changeControl), `${type}.${section}`);
    }
  }
});

test('SEO, structural, routing, regulatory, legacy and ambiguous sections are never department-owned', () => {
  for (const sections of Object.values(CMS_SECTION_OWNERSHIP)) assert.ok(!('SEO' in sections));
  const mustBeCoreOnly = {
    'pages/contact': ['CONTACT_REASONS', 'REGISTRATION_NOTE'],
    'pages/home': ['CSR', 'STATS', 'COMPLIANCE_STRIP', 'SEO'],
    'pages/donate': ['COMPLIANCE_STRIP', 'OTHER_WAYS', 'HERO', 'CLOSING_TAGLINE', 'DONATION_SCHEMES'],
    'pages/join-us': ['CSR_PROJECTS'],
    'pages/media': ['MEDIA_SECTIONS'],
    'pages/credibility': ['CREDIBILITY_SECTIONS', 'SOCIAL_IMPACT_ITEMS'],
    'pages/impact': ['IMPACT', 'INPUT', 'OUTPUT'],
    'pages/about': ['PATRON_TIERS', 'PATRON_TIER_ROWS'],
  };
  for (const [type, sections] of Object.entries(mustBeCoreOnly)) {
    for (const section of sections) {
      assert.ok(CMS_CORE_ONLY_SECTIONS[type][section], `${type}.${section} must be core-only`);
      assert.ok(!CMS_SECTION_OWNERSHIP[type]?.[section], `${type}.${section} must not be owned`);
    }
  }
});

test('HR general content requirements map to verified sections', () => {
  const hr = (type) => cmsSectionsFor('hr_admin', type).all.sort();
  assert.deepEqual(hr('pages/home'), ['HERO_SLIDES', 'HOME_ACTIVITIES', 'TOPICS']);
  assert.deepEqual(hr('pages/about'), ['ADVISORS', 'BOARD', 'COMMITTEE', 'CORE_TEAMS', 'EXPLORE_MORE_LINKS', 'PHASES', 'TIMELINE_FULL']);
  assert.deepEqual(hr('pages/our-work'), ['CW_PLATFORMS', 'CW_PROGRAMMES', 'SCHOOLS']);
  assert.deepEqual(hr('pages/join-us'), ['CAREER_ROLES', 'CAREER_STEPS', 'INTERNSHIP_OPENINGS', 'INTERNSHIP_REASONS', 'TRACKS', 'VOLUNTEER_APPLY_URL', 'VOLUNTEER_CATEGORIES', 'VOLUNTEER_FEATURED']);
  assert.deepEqual(hr('pages/faq'), ['FAQ_GROUPS']);
  assert.deepEqual(hr('pages/media'), ['RESOURCE_CATEGORIES', 'RESOURCE_ROWS']);
  assert.deepEqual(cmsSectionsFor('hr_admin', 'pages/privacy'), { direct: [], approval: ['TITLE', 'BODY', 'EFFECTIVE_DATE'], all: ['TITLE', 'BODY', 'EFFECTIVE_DATE'] });
  assert.deepEqual(cmsSectionsFor('hr_admin', 'pages/terms').direct, []);
  assert.deepEqual(cmsSectionsFor('hr_admin', 'pages/join-us').approval, ['VOLUNTEER_APPLY_URL']);
});

test('Finance and Marketing sections match the approved map; Blog Editor owns no CMS section', () => {
  assert.deepEqual(cmsSectionsFor('finance_admin', 'pages/credibility').direct.sort(), ['ANNUAL_REPORTS_ITEMS', 'AUDIT_REPORTS_ITEMS', 'COMPLIANCES_ITEMS']);
  assert.deepEqual(cmsSectionsFor('finance_admin', 'pages/donate'), { direct: [], approval: ['BANK_TRANSFER'], all: ['BANK_TRANSFER'] });
  assert.deepEqual(cmsSectionsFor('marketing_admin', 'pages/credibility').direct.sort(), ['AWARDS_ITEMS', 'COLLATERALS_ITEMS']);
  assert.deepEqual(cmsSectionsFor('marketing_admin', 'pages/contact').direct.sort(), ['ADDRESS', 'CLOSING_LINE', 'HERO', 'OFFICE_HOURS', 'PHONE']);
  assert.equal(cmsSectionsFor('marketing_admin', 'pages/media').direct.length, 15);
  assert.deepEqual(cmsTypesFor('blog_editor'), []);
  assert.deepEqual(cmsTypesFor('finance_admin').sort(), ['pages/credibility', 'pages/donate']);
});

test('core roles are never restricted by the CMS helpers (null = no department restriction)', () => {
  for (const roleKey of CORE_ROLES) {
    assert.equal(cmsSectionsFor(roleKey, 'pages/about'), null);
    assert.equal(cmsTypesFor(roleKey), null);
    const data = { SEO: 1, BOARD: 2 };
    assert.equal(filterContentSections(roleKey, 'pages/about', data), data);
    assert.equal(planSectionDraft(roleKey, 'pages/about', {}, {}), null);
    assert.equal(planSectionPublish(roleKey, 'pages/about', {}, {}), null);
  }
  assert.equal(departmentOf('constructor'), null);
  assert.equal(departmentOf('__proto__'), null);
});

test('unknown content types and future sections are denied to department roles', () => {
  for (const roleKey of DEPARTMENT_ROLES) {
    assert.deepEqual(cmsSectionsFor(roleKey, 'pages/new-page').all, []);
    assert.deepEqual(cmsSectionsFor(roleKey, 'media').all, []);
    assert.deepEqual(cmsSectionsFor(roleKey, '__proto__').all, []);
  }
  const plan = planSectionDraft('marketing_admin', 'pages/media', {}, { NEW_FUTURE_SECTION: [1] });
  assert.equal(plan.allowed, false);
  assert.deepEqual(plan.forbidden, ['NEW_FUTURE_SECTION']);
});

test('read filter returns only the role\'s own sections', () => {
  const data = { BOARD: ['b'], CORE_TEAMS: ['c'], PATRON_CATEGORIES: ['p'], SEO: { title: 't' }, TIMELINE_FULL: [] };
  assert.deepEqual(filterContentSections('hr_admin', 'pages/about', data), { BOARD: ['b'], CORE_TEAMS: ['c'], TIMELINE_FULL: [] });
  assert.deepEqual(filterContentSections('marketing_admin', 'pages/about', data), { PATRON_CATEGORIES: ['p'] });
  assert.deepEqual(filterContentSections('blog_editor', 'pages/about', data), {});
  assert.equal(filterContentSections('hr_admin', 'pages/about', null), null);
});

test('draft plan merges changed owned sections, ignores unchanged echoes and keeps omitted sections', () => {
  const base = { BOARD: ['old'], PATRON_CATEGORIES: ['p'], SEO: { title: 't' } };
  const plan = planSectionDraft('hr_admin', 'pages/about', base, { BOARD: ['new'], PATRON_CATEGORIES: ['p'], SEO: { title: 't' } });
  assert.equal(plan.allowed, true);
  assert.deepEqual(plan.changedDirect, ['BOARD']);
  assert.deepEqual(plan.merged, { BOARD: ['new'], PATRON_CATEGORIES: ['p'], SEO: { title: 't' } });
  const omitted = planSectionDraft('hr_admin', 'pages/about', base, { CORE_TEAMS: [] });
  assert.deepEqual(omitted.merged, { ...base, CORE_TEAMS: [] });
});

test('draft plan rejects any change to another department\'s or a core-only section', () => {
  const base = { BOARD: ['old'], PATRON_CATEGORIES: ['p'], SEO: { title: 't' } };
  const plan = planSectionDraft('hr_admin', 'pages/about', base, { BOARD: ['new'], PATRON_CATEGORIES: ['changed'], SEO: { title: 'x' } });
  assert.equal(plan.allowed, false);
  assert.deepEqual(plan.forbidden, ['PATRON_CATEGORIES', 'SEO']);
});

test('draft plan never merges approval-controlled sections; they are routed to a change request', () => {
  const plan = planSectionDraft('finance_admin', 'pages/donate', { BANK_TRANSFER: { heading: 'a' } }, { BANK_TRANSFER: { heading: 'b' } });
  assert.equal(plan.allowed, true);
  assert.deepEqual(plan.changedApproval, ['BANK_TRANSFER']);
  assert.deepEqual(plan.merged, { BANK_TRANSFER: { heading: 'a' } }, 'the draft is not changed directly');
  const legal = planSectionDraft('hr_admin', 'pages/privacy', { BODY: 'a' }, { BODY: 'b' });
  assert.deepEqual(legal.changedApproval, ['BODY']);
  assert.deepEqual(legal.merged, { BODY: 'a' });
});

test('draft plan is safe against prototype-shaped section names', () => {
  const requested = JSON.parse('{"__proto__": {"polluted": true}, "BOARD": ["x"]}');
  const plan = planSectionDraft('hr_admin', 'pages/about', {}, requested);
  assert.equal(plan.allowed, false);
  assert.deepEqual(plan.forbidden, ['__proto__']);
  assert.equal({}.polluted, undefined);
});

test('publish plan publishes only the role\'s own direct sections and never another department\'s pending changes', () => {
  const published = { BOARD: ['old'], PATRON_CATEGORIES: ['old'], SEO: 's' };
  const draft = { BOARD: ['new'], PATRON_CATEGORIES: ['marketing pending'], SEO: 'core pending' };
  const hr = planSectionPublish('hr_admin', 'pages/about', published, draft);
  assert.deepEqual(hr.next, { BOARD: ['new'], PATRON_CATEGORIES: ['old'], SEO: 's' });
  assert.deepEqual(hr.publishedSections, ['BOARD']);
  const legal = planSectionPublish('hr_admin', 'pages/privacy', { BODY: 'old' }, { BODY: 'new' });
  assert.deepEqual(legal.next, { BODY: 'old' }, 'approval-controlled legal content is never published by HR');
  const bank = planSectionPublish('finance_admin', 'pages/donate', { BANK_TRANSFER: 'old' }, { BANK_TRANSFER: 'new' });
  assert.deepEqual(bank.next, { BANK_TRANSFER: 'old' });
});

// --- Forms ---------------------------------------------------------------------

test('form scopes use only known categories and exclude CSR, general and unknown submissions', () => {
  const assigned = Object.values(FORM_SCOPES).flatMap((scope) => scope.contactCategories);
  for (const category of assigned) assert.ok(KNOWN_FORM_CATEGORIES.includes(category), category);
  assert.equal(new Set(assigned).size, assigned.length, 'no category is shared by two departments');
  for (const excluded of ['csr-partnership', 'general-inquiry', 'other-unknown']) {
    assert.ok(!assigned.includes(excluded), excluded);
    assert.ok(FORM_CORE_ONLY.contactCategories[excluded], excluded);
  }
  const keysAssigned = Object.values(FORM_SCOPES).flatMap((scope) => scope.formKeys);
  assert.deepEqual(keysAssigned, ['newsletter']);
  assert.ok(FORM_CORE_ONLY.formKeys['csr-enquiry']);
  assert.deepEqual(FORM_SCOPES.blog_editor, { formKeys: [], contactCategories: [] });
});

test('department roles may only send status and note when updating a submission', () => {
  assert.deepEqual([...FORM_SUBMISSION_UPDATABLE_FIELDS], ['status', 'note']);
  assert.deepEqual(classifySubmissionUpdate({ status: 'handled', note: 'x', formKey: 'newsletter', values: { subject: 'Careers' } }), {
    allowed: ['note', 'status'],
    forbidden: ['formKey', 'values'],
  });
});

// --- Media ---------------------------------------------------------------------

test('department upload types are a subset of the existing media allow-list; HR documents are blocked', () => {
  const controllerSource = fs.readFileSync(path.join(__dirname, '../media/media.admin.controller.js'), 'utf8');
  const allowBlock = controllerSource.slice(controllerSource.indexOf('const ALLOWED_MIME = new Set(['), controllerSource.indexOf(']);', controllerSource.indexOf('const ALLOWED_MIME')));
  for (const [roleKey, scope] of Object.entries(MEDIA_SCOPES)) {
    for (const mime of scope.uploadMimeTypes) assert.ok(allowBlock.includes(`'${mime}'`), `${roleKey}: ${mime}`);
  }
  assert.ok(!MEDIA_SCOPES.hr_admin.uploadMimeTypes.includes('application/pdf'));
  assert.ok(!MEDIA_SCOPES.blog_editor.uploadMimeTypes.includes('application/pdf'));
  assert.equal(isMediaUploadPermitted('hr_admin', 'application/pdf'), false);
  assert.equal(isMediaUploadPermitted('blog_editor', 'image/png'), true);
  assert.equal(isMediaUploadPermitted('blog_editor', 'image/svg+xml'), false);
  assert.equal(isMediaUploadPermitted('admin', 'application/pdf'), null);
});

test('no department role may delete media; core roles are unaffected', () => {
  assert.equal(MEDIA_RULES.departmentDeleteAllowed, false);
  for (const roleKey of DEPARTMENT_ROLES) assert.equal(canDeleteMedia(roleKey), false, roleKey);
  for (const roleKey of CORE_ROLES) assert.equal(canDeleteMedia(roleKey), null, roleKey);
});

test('department uploads are stamped with their department and only the Blog Editor reads shared images', () => {
  assert.deepEqual(mediaUploadAttributes('finance_admin'), { department: 'finance', visibility: 'public' });
  assert.equal(mediaUploadAttributes('super_admin'), null);
  assert.deepEqual(DEPARTMENT_ROLES.filter((roleKey) => MEDIA_SCOPES[roleKey].sharedImageRead), ['blog_editor']);
});

// --- Settings ------------------------------------------------------------------

test('settings scopes reference only existing allowed fields; maintenance mode is never department-accessible', () => {
  for (const [roleKey, scope] of Object.entries(SETTINGS_FIELD_SCOPES)) {
    for (const field of [...scope.read, ...scope.write, ...scope.changeRequest]) {
      assert.ok(ALLOWED_TOP_LEVEL_KEYS.includes(field), `${roleKey}: ${field}`);
      assert.ok(!SETTINGS_CORE_ONLY_FIELDS.includes(field), `${roleKey}: ${field}`);
    }
    for (const field of [...scope.write, ...scope.changeRequest]) assert.ok(scope.read.includes(field), `${roleKey}: ${field} must be readable`);
  }
  assert.deepEqual([...SETTINGS_CORE_ONLY_FIELDS], ['maintenanceMode']);
});

test('bank details, finance contact and contact inbox can only change through a change request', () => {
  for (const scope of Object.values(SETTINGS_FIELD_SCOPES)) {
    for (const field of ['donationBankDetails', 'financeContactEmail', 'contactInboxEmail']) assert.ok(!scope.write.includes(field), field);
  }
  assert.deepEqual(classifySettingsUpdate('finance_admin', { donationBankDetails: {}, maintenanceMode: true }), {
    direct: [],
    changeRequest: ['donationBankDetails'],
    forbidden: ['maintenanceMode'],
  });
  assert.deepEqual(classifySettingsUpdate('marketing_admin', { socialLinks: {}, contactInboxEmail: 'x', donationBankDetails: {} }), {
    direct: ['socialLinks'],
    changeRequest: ['contactInboxEmail'],
    forbidden: ['donationBankDetails'],
  });
  assert.deepEqual(classifySettingsUpdate('hr_admin', { socialLinks: {} }).forbidden, ['socialLinks']);
  assert.equal(classifySettingsUpdate('admin', { maintenanceMode: true }), null);
});

test('settings read filter returns only permitted fields', () => {
  const doc = { donationBankDetails: { indiaBankName: 'x' }, financeContactEmail: 'f', socialLinks: {}, contactInboxEmail: 'c', maintenanceMode: false };
  assert.deepEqual(pickReadableSettings('finance_admin', doc), { donationBankDetails: { indiaBankName: 'x' }, financeContactEmail: 'f' });
  assert.deepEqual(pickReadableSettings('marketing_admin', doc), { socialLinks: {}, contactInboxEmail: 'c' });
  assert.deepEqual(pickReadableSettings('blog_editor', doc), {});
  assert.equal(pickReadableSettings('super_admin', doc), null);
});

// --- Change-controlled resources --------------------------------------------------

test('every bank-detail path is change-controlled, in settings and in the CMS', () => {
  const bank = CHANGE_CONTROLLED_RESOURCES.filter((r) => r.category === 'bank-details').map((r) => r.id).sort();
  assert.deepEqual(bank, ['cms.pages/donate.BANK_TRANSFER', 'settings.donationBankDetails']);
  const ids = CHANGE_CONTROLLED_RESOURCES.map((r) => r.id);
  for (const id of ['settings.financeContactEmail', 'settings.contactInboxEmail', 'cms.pages/privacy.BODY', 'cms.pages/terms.BODY', 'cms.pages/join-us.VOLUNTEER_APPLY_URL']) {
    assert.ok(ids.includes(id), id);
  }
});

test('approval fingerprints bind the exact value and base version', () => {
  const base = { resourceId: 'settings.donationBankDetails', proposedValue: { indiaBankName: 'A', indiaAccountName: 'B' }, baseVersion: '2026-12-16T00:00:00.000Z' };
  const fp = changeRequestFingerprint(base);
  assert.match(fp, /^[0-9a-f]{64}$/);
  assert.equal(changeRequestFingerprint({ ...base, proposedValue: { indiaAccountName: 'B', indiaBankName: 'A' } }), fp, 'key order does not matter');
  assert.notEqual(changeRequestFingerprint({ ...base, proposedValue: { indiaBankName: 'A', indiaAccountName: 'C' } }), fp, 'any value change invalidates');
  assert.notEqual(changeRequestFingerprint({ ...base, baseVersion: '2026-12-17T00:00:00.000Z' }), fp, 'a newer base version invalidates');
  assert.throws(() => changeRequestFingerprint({ ...base, resourceId: 'settings.maintenanceMode' }), /Unknown change-controlled resource/);
  assert.throws(() => changeRequestFingerprint({ ...base, baseVersion: undefined }), /base version is required/);
});

test('all scope tables are immutable at runtime', () => {
  assert.throws(() => { CMS_SECTION_OWNERSHIP['pages/about'].SEO = { owner: 'hr', changeControl: 'direct' }; }, TypeError);
  assert.throws(() => FORM_SCOPES.hr_admin.contactCategories.push('other-unknown'), TypeError);
  assert.throws(() => SETTINGS_FIELD_SCOPES.marketing_admin.write.push('maintenanceMode'), TypeError);
  assert.throws(() => { MEDIA_RULES.departmentDeleteAllowed = true; }, TypeError);
});

// --- Proposed ownership, CSR and concurrency token (CMS checkpoint) --------------

test('proposed ownership assignments are recorded but inactive (still core-only, never granted)', async () => {
  const { CMS_PROPOSED_SECTION_OWNERSHIP } = await import('./departmentScopes.js');
  const expected = {
    'pages/impact': ['IMPACT'],
    'pages/credibility': ['SOCIAL_IMPACT_ITEMS'],
    'pages/donate': ['HERO', 'CLOSING_TAGLINE', 'OTHER_WAYS'],
  };
  assert.deepEqual(Object.fromEntries(Object.entries(CMS_PROPOSED_SECTION_OWNERSHIP).map(([t, s]) => [t, Object.keys(s)])), expected);
  for (const [type, sections] of Object.entries(CMS_PROPOSED_SECTION_OWNERSHIP)) {
    for (const [section, rule] of Object.entries(sections)) {
      assert.equal(CMS_CORE_ONLY_SECTIONS[type][section], 'proposed-inactive', `${type}.${section}`);
      assert.ok(!CMS_SECTION_OWNERSHIP[type]?.[section], `${type}.${section} must not be active`);
      for (const roleKey of DEPARTMENT_ROLES) assert.ok(!cmsSectionsFor(roleKey, type).all.includes(section), `${roleKey} ${type}.${section}`);
      assert.ok(['marketing', 'finance'].includes(rule.owner));
    }
  }
  assert.equal(CMS_PROPOSED_SECTION_OWNERSHIP['pages/donate'].OTHER_WAYS.changeControl, 'approval-for-sensitive-values');
});

test('core-decision sections from this checkpoint stay core-only', () => {
  assert.equal(CMS_CORE_ONLY_SECTIONS['pages/home'].STATS, 'core-decision');
  assert.equal(CMS_CORE_ONLY_SECTIONS['pages/impact'].INPUT, 'core-decision');
  assert.equal(CMS_CORE_ONLY_SECTIONS['pages/impact'].OUTPUT, 'core-decision');
  assert.equal(CMS_CORE_ONLY_SECTIONS['pages/contact'].CONTACT_REASONS, 'form-routing');
  assert.equal(CMS_CORE_ONLY_SECTIONS['pages/contact'].REGISTRATION_NOTE, 'regulatory');
  assert.ok(CMS_CORE_ONLY_TYPES.media);
});

test('CSR remains with existing administrators; the proposed split is recorded only', async () => {
  const { CSR_PROPOSED_RESPONSIBILITIES } = await import('./departmentScopes.js');
  assert.equal(CSR_PROPOSED_RESPONSIBILITIES.status, 'pending-management-confirmation');
  assert.ok(CSR_PROPOSED_RESPONSIBILITIES.marketing && CSR_PROPOSED_RESPONSIBILITIES.finance);
  assert.equal(CMS_CORE_ONLY_SECTIONS['pages/home'].CSR, 'csr-pending');
  assert.equal(CMS_CORE_ONLY_SECTIONS['pages/join-us'].CSR_PROJECTS, 'csr-pending');
  assert.ok(FORM_CORE_ONLY.formKeys['csr-enquiry']);
  assert.ok(FORM_CORE_ONLY.contactCategories['csr-partnership']);
});

test('the section revision token covers only the role\'s own sections', async () => {
  const { sectionRevisionToken } = await import('./departmentScopes.js');
  const base = { BOARD: ['b'], CORE_TEAMS: ['c'], PATRON_CATEGORIES: ['p'], SEO: { t: 1 } };
  const hr = sectionRevisionToken('hr_admin', 'pages/about', base);
  assert.match(hr, /^[0-9a-f]{64}$/);
  assert.equal(sectionRevisionToken('hr_admin', 'pages/about', { ...base, PATRON_CATEGORIES: ['changed'], SEO: { t: 2 } }), hr, 'other sections do not affect it');
  assert.notEqual(sectionRevisionToken('hr_admin', 'pages/about', { ...base, CORE_TEAMS: ['changed'] }), hr, 'own sections do');
  assert.notEqual(sectionRevisionToken('hr_admin', 'pages/about', base), sectionRevisionToken('marketing_admin', 'pages/about', base));
  assert.equal(sectionRevisionToken('admin', 'pages/about', base), null);
});
