// Versioned permission grant sets for the department administrator roles.
//
// Each grant set is the COMPLETE permission list for a role at that
// version, and each version is a superset of the previous one. A grant set
// takes effect only when BOTH controls are satisfied:
//   1. Code: its status is 'approved' here (reviewed change) AND it lists the
//      environment the server has verified itself to be
//      (departmentPermissionEnvironment.js) in approvedEnvironments. The
//      permission cap (departmentAccess.js) is the highest set approved for
//      the verified environment; version 1 (dashboard only) applies
//      everywhere. Without a verified environment -- missing, invalid or
//      production configuration, or a non-local database -- the cap is
//      version 1, so a local-only approval can never widen production
//      permissions. An unapproved set never widens a session, even if the
//      database already holds its permissions.
//   2. Database: scripts/activateDepartmentPermissions.js has added its
//      permissions to the stored role record (dry run by default, explicit
//      confirmation, exact-state precondition, local database only until a
//      wider environment is approved).
//
// Version 1 is the dashboard-only baseline that role provisioning inserts.
// Later versions are 'proposed': they document the intended, reviewed
// design but grant nothing until their API restrictions are implemented,
// verified and approved. Sensitive operations are staged in their own
// version so they can be approved separately.

import { KNOWN_PERMISSION_ENVIRONMENTS } from './departmentPermissionEnvironment.js';

export const GRANT_SET_STATUS = Object.freeze({ APPROVED: 'approved', PROPOSED: 'proposed' });

const ANALYTICS_BLOCKED = 'Google Analytics, website tracking and scheduled reports are not approved for activation.';
const HR_RECORDS_BLOCKED = 'Employee record fields, private document storage, retention and access rules await management approval.';

// Every permission a department grant set may contain. Existing broad
// permissions are reused only where the whole module belongs to one
// department (donations:read for Finance, blog:read/write for the Blog
// Editor). `sensitive` marks operations that need their own approval;
// `blockedReason` marks permissions that cannot be approved yet (no enforcing
// endpoint, or a capability that is not approved for activation at all).
export const DEPARTMENT_PERMISSION_CATALOGUE = Object.freeze({
  'finance:dashboard': { sensitive: false, description: 'Finance dashboard summary.' },
  'marketing:dashboard': { sensitive: false, description: 'Marketing dashboard summary.' },
  'hr:dashboard': { sensitive: false, description: 'HR & Administration dashboard summary.' },
  'blog:dashboard': { sensitive: false, description: 'Blog dashboard summary.' },

  'donations:read': { sensitive: false, description: 'Read donations, transactions and donation schemes (existing permission).' },
  'donations:export': { sensitive: true, description: 'Export donation records (CSV, scoped, row-limited, audited).' },
  'receipts:download': { sensitive: true, description: 'Download donation receipt PDFs.' },
  'receipts:resend': { sensitive: true, description: 'Retry delivering an undelivered receipt for a verified payment (rate-limited, audited).' },
  'donation-schemes:manage': { sensitive: true, description: 'Create and change donation schemes (public payment page).', blockedReason: 'No department endpoint yet: creating and changing schemes requires donations:write (core administrators only).' },

  'finance-reports:read': { sensitive: true, description: 'View date-range financial summaries of verified donations (per currency; no PAN or donor contact details).' },
  'finance-reports:export': { sensitive: true, description: 'Export financial summaries as CSV or PDF (date-bounded, audited).' },

  'cms:finance:edit': { sensitive: false, description: 'Edit Finance-owned CMS sections (drafts).' },
  'cms:finance:publish': { sensitive: false, description: 'Publish Finance-owned CMS sections only.' },
  'cms:marketing:edit': { sensitive: false, description: 'Edit Marketing-owned CMS sections (drafts).' },
  'cms:marketing:publish': { sensitive: false, description: 'Publish Marketing-owned CMS sections only.' },
  'cms:hr:edit': { sensitive: false, description: 'Edit HR-owned CMS sections (drafts).' },
  'cms:hr:publish': { sensitive: false, description: 'Publish HR-owned CMS sections only (never legal pages).' },
  'cms:change-request': { sensitive: true, description: 'Submit approval-controlled CMS changes (legal pages, bank transfer copy).' },

  'forms:finance:read': { sensitive: false, description: 'Read Finance-scoped form submissions.' },
  'forms:finance:update': { sensitive: false, description: 'Update status/notes of Finance-scoped submissions.' },
  'forms:marketing:read': { sensitive: false, description: 'Read Marketing-scoped form submissions.' },
  'forms:marketing:update': { sensitive: false, description: 'Update status/notes of Marketing-scoped submissions.' },
  'forms:hr:read': { sensitive: false, description: 'Read HR-scoped form submissions (applications).' },
  'forms:hr:update': { sensitive: false, description: 'Update status/notes of HR-scoped submissions.' },
  // Scoped CSV exports of form submissions (dataset per department; scoped,
  // date-bounded, row-limited, audited). All PROPOSED only (v3).
  'forms:finance:export': { sensitive: true, description: 'Export Finance enquiries (CSV, scoped, row-limited, audited).' },
  'forms:marketing:export': { sensitive: true, description: 'Export Marketing enquiries and newsletter sign-up submissions (CSV, scoped, row-limited, audited).' },
  'forms:hr:export': { sensitive: true, description: 'Export career and internship applications and volunteer enquiries (CSV, scoped, row-limited, audited).' },

  // Newsletter subscribers, derived from newsletter sign-up submissions
  // (originals are never changed). All PROPOSED only (Marketing v3).
  'newsletter-subscribers:read': { sensitive: false, description: 'List and search newsletter subscribers (deduplicated).' },
  'newsletter-subscribers:manage': { sensitive: true, description: 'Change a subscriber\'s status (opt-outs are kept; reactivation needs explicit confirmation).' },
  'newsletter-subscribers:export': { sensitive: true, description: 'Export active newsletter subscribers (CSV, row-limited, audited).' },

  // HR employee records and private HR documents. Blocked until the record
  // fields, private storage, retention and access rules are approved.
  'hr-records:read': { sensitive: true, description: 'Read employee records (HR only, field-limited, audited).', blockedReason: HR_RECORDS_BLOCKED },
  'hr-records:write': { sensitive: true, description: 'Create and update employee records (validated fields, audited).', blockedReason: HR_RECORDS_BLOCKED },
  'hr-records:documents:read': { sensitive: true, description: 'Download private HR documents through authorised, audited, short-lived access.', blockedReason: HR_RECORDS_BLOCKED },
  'hr-records:documents:upload': { sensitive: true, description: 'Upload private HR documents to private storage (never the public media library).', blockedReason: HR_RECORDS_BLOCKED },

  'media:department:read': { sensitive: false, description: "List the role's own department media." },
  'media:department:upload': { sensitive: false, description: 'Upload department media within the allowed file types.' },
  'media:shared-images:read': { sensitive: false, description: 'Read images a core administrator has explicitly shared with the Blog Editor.' },

  'settings:finance:read': { sensitive: false, description: 'Read Finance settings fields.' },
  'settings:finance:change-request': { sensitive: true, description: 'Request bank detail / finance contact changes (Super Admin approval).' },
  'settings:marketing:read': { sensitive: false, description: 'Read Marketing settings fields.' },
  'settings:marketing:write': { sensitive: false, description: 'Change social links directly.' },
  'settings:marketing:change-request': { sensitive: true, description: 'Request contact inbox changes (Super Admin approval).' },

  // Website analytics (Google Analytics reports). Kept in their own grant set
  // and blocked from approval until the Google Analytics connection, tracking
  // and scheduled delivery are separately approved. Configuration is never
  // grantable (analytics:configure is core-only; Super Admin holds it through '*').
  'analytics:read': { sensitive: false, description: 'View website analytics reports (aggregate Google Analytics figures).', blockedReason: ANALYTICS_BLOCKED },
  'analytics:export': { sensitive: true, description: 'Export analytics reports (CSV, Excel, PDF; audited).', blockedReason: ANALYTICS_BLOCKED },
  'analytics:schedules:manage': { sensitive: true, description: 'Create and manage scheduled analytics reports for authorised administrator recipients (audited).', blockedReason: ANALYTICS_BLOCKED },

  'blog:read': { sensitive: false, description: 'Read blog posts and categories (existing permission).' },
  'blog:write': { sensitive: false, description: 'Create, edit and publish blog posts and categories (existing permission).' },
});

// Permissions that must never appear in a department grant set: the
// wildcard, every core-administration permission, every existing broad
// write/read permission for shared modules, and operations reserved for
// core administrators (approving change requests, publishing legal pages,
// private HR documents until secure storage exists).
export const NON_GRANTABLE_PERMISSIONS = Object.freeze([
  '*',
  'users:read', 'users:write', 'audit:read',
  'content:read', 'content:write',
  'forms:read', 'forms:write',
  'media:read', 'media:write',
  'settings:read', 'settings:write',
  'redirects:read', 'redirects:write',
  'donations:write',
  'legal:publish', 'change-requests:approve',
  'analytics:configure',
  'hr-documents:read', 'hr-documents:upload',
]);

const dashboard = (roleKey) => ({
  finance_admin: 'finance:dashboard',
  marketing_admin: 'marketing:dashboard',
  hr_admin: 'hr:dashboard',
  blog_editor: 'blog:dashboard',
})[roleKey];

function set(version, status, permissions, extra = {}) {
  return Object.freeze({
    version,
    status,
    permissions: Object.freeze([...permissions]),
    prerequisites: Object.freeze([...(extra.prerequisites || [])]),
    approvedEnvironments: Object.freeze([...(extra.approvedEnvironments || [])]),
  });
}

const FINANCE_V2 = [
  dashboard('finance_admin'),
  'donations:read',
  'cms:finance:edit', 'cms:finance:publish',
  'forms:finance:read', 'forms:finance:update',
  'media:department:read', 'media:department:upload',
  'settings:finance:read',
];
const MARKETING_V2 = [
  dashboard('marketing_admin'),
  'cms:marketing:edit', 'cms:marketing:publish',
  'forms:marketing:read', 'forms:marketing:update',
  'media:department:read', 'media:department:upload',
  'settings:marketing:read', 'settings:marketing:write',
];
const MARKETING_V3 = [
  ...MARKETING_V2, 'forms:marketing:export', 'settings:marketing:change-request',
  'newsletter-subscribers:read', 'newsletter-subscribers:manage', 'newsletter-subscribers:export',
];
const HR_V2 = [
  dashboard('hr_admin'),
  'cms:hr:edit', 'cms:hr:publish',
  'forms:hr:read', 'forms:hr:update',
  'media:department:read', 'media:department:upload',
];
const BLOG_V2 = [
  dashboard('blog_editor'),
  'blog:read', 'blog:write',
  'media:department:read', 'media:department:upload', 'media:shared-images:read',
];

const SCOPED_API_PREREQUISITES = [
  'requireAnyPermission wired on each affected route',
  'section-level CMS read/draft/publish with concurrency protection',
  'form scope enforced on list, detail, count, update and export',
  'media department tagging, list filtering, upload type rules, delete denial',
  'settings field-level read/write filtering',
  'targeted security tests and isolated local verification passed',
];

export const DEPARTMENT_GRANT_SETS = Object.freeze({
  finance_admin: Object.freeze([
    set(1, GRANT_SET_STATUS.APPROVED, [dashboard('finance_admin')]),
    set(2, GRANT_SET_STATUS.PROPOSED, FINANCE_V2, { prerequisites: SCOPED_API_PREREQUISITES }),
    set(3, GRANT_SET_STATUS.PROPOSED, [
      ...FINANCE_V2,
      'donations:export', 'forms:finance:export', 'receipts:download', 'receipts:resend', 'donation-schemes:manage',
      'finance-reports:read', 'finance-reports:export',
      'cms:change-request', 'settings:finance:change-request',
    ], { prerequisites: [...SCOPED_API_PREREQUISITES, 'CSV export safeguards', 'value- and version-bound change-request approval workflow'] }),
  ]),
  marketing_admin: Object.freeze([
    set(1, GRANT_SET_STATUS.APPROVED, [dashboard('marketing_admin')]),
    set(2, GRANT_SET_STATUS.PROPOSED, MARKETING_V2, { prerequisites: SCOPED_API_PREREQUISITES }),
    set(3, GRANT_SET_STATUS.PROPOSED, MARKETING_V3, {
      prerequisites: [...SCOPED_API_PREREQUISITES, 'CSV export safeguards', 'value- and version-bound change-request approval workflow'],
    }),
    // Website analytics, kept separate from every other Marketing capability
    // and blocked from approval (see ANALYTICS_BLOCKED).
    set(4, GRANT_SET_STATUS.PROPOSED, [...MARKETING_V3, 'analytics:read', 'analytics:export', 'analytics:schedules:manage'], {
      prerequisites: ['Google Analytics live connection, website tracking and scheduled delivery approved'],
    }),
  ]),
  hr_admin: Object.freeze([
    set(1, GRANT_SET_STATUS.APPROVED, [dashboard('hr_admin')]),
    set(2, GRANT_SET_STATUS.PROPOSED, HR_V2, { prerequisites: SCOPED_API_PREREQUISITES }),
    set(3, GRANT_SET_STATUS.PROPOSED, [...HR_V2, 'forms:hr:export', 'cms:change-request'], {
      prerequisites: [...SCOPED_API_PREREQUISITES, 'CSV export safeguards', 'value- and version-bound change-request approval workflow'],
    }),
    // Employee records and private HR documents, kept separate and blocked
    // from approval (see HR_RECORDS_BLOCKED).
    set(4, GRANT_SET_STATUS.PROPOSED, [
      ...HR_V2, 'forms:hr:export', 'cms:change-request',
      'hr-records:read', 'hr-records:write', 'hr-records:documents:read', 'hr-records:documents:upload',
    ], { prerequisites: ['approved employee record fields, private storage, retention and access rules'] }),
  ]),
  blog_editor: Object.freeze([
    set(1, GRANT_SET_STATUS.APPROVED, [dashboard('blog_editor')]),
    set(2, GRANT_SET_STATUS.PROPOSED, BLOG_V2, {
      prerequisites: [...SCOPED_API_PREREQUISITES, 'explicit shared-image authorisation on media items'],
    }),
  ]),
});

// Tests may substitute the grant-set table used by the live cap (never in
// production). Everything else reads it through activeGrantSets().
let grantSetOverride = null;
export function activeGrantSets() {
  return grantSetOverride || DEPARTMENT_GRANT_SETS;
}
export function overrideGrantSetsForTests(table) {
  if (process.env.NODE_ENV === 'production') throw new Error('Grant sets cannot be overridden in production.');
  grantSetOverride = table;
}

export function grantSetsFor(roleKey, grantSets = activeGrantSets()) {
  return Object.prototype.hasOwnProperty.call(grantSets, roleKey) ? grantSets[roleKey] : null;
}

export function findGrantSet(roleKey, version, grantSets = activeGrantSets()) {
  return grantSetsFor(roleKey, grantSets)?.find((grantSet) => grantSet.version === version) || null;
}

// Version 1 (dashboard only) is the baseline and applies everywhere. Any
// later version applies only when it is approved AND lists the verified
// environment. A null environment (nothing verified) never qualifies.
export function isGrantSetApprovedFor(grantSet, environment) {
  if (!grantSet || grantSet.status !== GRANT_SET_STATUS.APPROVED) return false;
  if (grantSet.version === 1) return true;
  return Boolean(environment) && grantSet.approvedEnvironments.includes(environment);
}

// The permission cap: the highest grant set approved for the environment.
export function highestApprovedGrantSet(roleKey, environment = null, grantSets = activeGrantSets()) {
  const sets = grantSetsFor(roleKey, grantSets);
  if (!sets) return null;
  return [...sets].reverse().find((grantSet) => isGrantSetApprovedFor(grantSet, environment)) || null;
}

export function approvedPermissionsFor(roleKey, environment = null, grantSets = activeGrantSets()) {
  return highestApprovedGrantSet(roleKey, environment, grantSets)?.permissions || null;
}

// Exact permission-set comparison: both are arrays of non-empty strings
// without duplicates, of the same length, holding the same permissions.
// (Order is irrelevant; anything malformed is never equal.)
export function isExactPermissionSet(actual, expected) {
  if (!Array.isArray(actual) || !Array.isArray(expected)) return false;
  if (actual.some((p) => typeof p !== 'string' || !p) || expected.some((p) => typeof p !== 'string' || !p)) return false;
  const a = new Set(actual);
  const b = new Set(expected);
  if (a.size !== actual.length || b.size !== expected.length || a.size !== b.size) return false;
  return [...a].every((p) => b.has(p));
}

// Structural validation of a grant-set table; returns a list of problems
// (empty when valid). Exported so tests and the activation tools can refuse
// a malformed table.
export function validateGrantSets(table = DEPARTMENT_GRANT_SETS, catalogue = DEPARTMENT_PERMISSION_CATALOGUE) {
  const problems = [];
  for (const [roleKey, sets] of Object.entries(table)) {
    let previous = null;
    let seenProposed = false;
    sets.forEach((grantSet, index) => {
      const label = `${roleKey} v${grantSet.version}`;
      if (grantSet.version !== index + 1) problems.push(`${label}: versions must be consecutive from 1`);
      if (!Object.values(GRANT_SET_STATUS).includes(grantSet.status)) problems.push(`${label}: unknown status`);
      if (grantSet.status === GRANT_SET_STATUS.APPROVED && seenProposed) problems.push(`${label}: approved after a proposed version`);
      if (grantSet.status === GRANT_SET_STATUS.PROPOSED) seenProposed = true;
      if (grantSet.version === 1 && grantSet.status !== GRANT_SET_STATUS.APPROVED) problems.push(`${label}: the baseline must be approved`);
      const environments = Array.isArray(grantSet.approvedEnvironments) ? grantSet.approvedEnvironments : null;
      if (!environments) problems.push(`${label}: approvedEnvironments must be a list`);
      for (const environment of environments || []) {
        if (!KNOWN_PERMISSION_ENVIRONMENTS.includes(environment)) problems.push(`${label}: unknown environment "${environment}"`);
      }
      if (grantSet.version > 1 && grantSet.status === GRANT_SET_STATUS.APPROVED && !(environments || []).length) {
        problems.push(`${label}: an approved set beyond the baseline must name the environments it is approved for`);
      }
      if (new Set(grantSet.permissions).size !== grantSet.permissions.length) problems.push(`${label}: duplicate permissions`);
      for (const permission of grantSet.permissions) {
        if (permission.includes('*')) problems.push(`${label}: wildcard "${permission}"`);
        if (NON_GRANTABLE_PERMISSIONS.includes(permission)) problems.push(`${label}: non-grantable "${permission}"`);
        if (!Object.prototype.hasOwnProperty.call(catalogue, permission)) problems.push(`${label}: not in catalogue "${permission}"`);
        else if (grantSet.status === GRANT_SET_STATUS.APPROVED && catalogue[permission].blockedReason) {
          problems.push(`${label}: "${permission}" cannot be approved yet (${catalogue[permission].blockedReason})`);
        }
      }
      if (previous) {
        const missing = previous.permissions.filter((p) => !grantSet.permissions.includes(p));
        if (missing.length) problems.push(`${label}: drops permissions from v${previous.version}: ${missing.join(', ')}`);
      }
      previous = grantSet;
    });
  }
  return problems;
}
