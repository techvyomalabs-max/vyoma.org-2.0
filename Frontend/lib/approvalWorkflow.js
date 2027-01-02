// Approval workflow display logic (no authority here: the server decides
// who may create, cancel, approve or reject, and re-validates everything).
//
// Targets mirror the backend's approval targets. Each is offered only to a
// department session holding the target's permission. A keyed target (a
// donation scheme) applies to one record named by the request's targetRef;
// it is proposed from its own screen, not the generic request form.

import { hasPermission } from './adminAccess.js';

const BANK_KEYS = Object.freeze([
  'indiaAccountName',
  'indiaBankName',
  'indiaAccountNumber',
  'indiaBranch',
  'indiaIfsc',
  'fcraAccountName',
  'fcraBankName',
  'fcraAccountNumber',
  'fcraBranch',
  'fcraIfsc',
  'fcraSwift',
]);

export const APPROVAL_TARGETS = Object.freeze([
  { key: 'finance.donation-bank-details', department: 'finance', permission: 'settings:finance:change-request', label: 'Donation bank details', kind: 'settings', field: 'donationBankDetails' },
  { key: 'finance.finance-contact-email', department: 'finance', permission: 'settings:finance:change-request', label: 'Finance contact email', kind: 'settings', field: 'financeContactEmail' },
  { key: 'finance.bank-transfer-section', department: 'finance', permission: 'cms:change-request', label: 'Donate page: bank transfer section', kind: 'cms', type: 'pages/donate', sections: ['BANK_TRANSFER'] },
  // Retired: the stored contact inbox no longer routes public form mail
  // (lib/publicFormNotification.mjs), so no new request is offered. Kept so
  // existing requests still display, filter and can be reviewed.
  { key: 'marketing.contact-inbox-email', department: 'marketing', permission: 'settings:marketing:change-request', label: 'Contact form inbox email (retired)', kind: 'settings', field: 'contactInboxEmail', retired: true },
  { key: 'hr.privacy-policy', department: 'hr', permission: 'cms:change-request', label: 'Privacy Policy', kind: 'cms', type: 'pages/privacy', sections: ['TITLE', 'BODY', 'EFFECTIVE_DATE'] },
  { key: 'hr.terms-and-conditions', department: 'hr', permission: 'cms:change-request', label: 'Terms and Conditions', kind: 'cms', type: 'pages/terms', sections: ['TITLE', 'BODY', 'EFFECTIVE_DATE'] },
  { key: 'hr.volunteer-apply-url', department: 'hr', permission: 'cms:change-request', label: 'Volunteer application URL', kind: 'cms', type: 'pages/join-us', sections: ['VOLUNTEER_APPLY_URL'] },
  { key: 'finance.donation-scheme', department: 'finance', permission: 'donation-schemes:manage', label: 'Donation scheme', kind: 'donation-scheme', keyed: true },
]);

export function targetByKey(key) {
  return APPROVAL_TARGETS.find((t) => t.key === key) || null;
}

export function targetsFor(profile, department) {
  if (profile?.department !== department) return [];
  return APPROVAL_TARGETS.filter((t) => !t.retired && t.department === department && hasPermission(profile, t.permission));
}

// The editable starting point for a proposal: the current value when the
// role can read it, otherwise an empty value of the right shape. Nothing is
// invented: an unreadable current value is reported as unknown.
export function initialProposal(target, current) {
  if (target.field === 'donationBankDetails') {
    const source = current && typeof current === 'object' ? current : {};
    return Object.fromEntries(BANK_KEYS.map((k) => [k, typeof source[k] === 'string' ? source[k] : '']));
  }
  if (target.kind === 'settings') return typeof current === 'string' ? current : '';
  const source = current && typeof current === 'object' ? current : {};
  return Object.fromEntries(target.sections.map((s) => [s, source[s] ?? '']));
}

const STATUS = Object.freeze({
  pending: { label: 'Awaiting review', tone: 'info', final: false },
  applying: { label: 'Being applied', tone: 'info', final: false },
  approved: { label: 'Approved and applied', tone: 'success', final: true },
  rejected: { label: 'Rejected', tone: 'danger', final: true },
  cancelled: { label: 'Cancelled', tone: 'muted', final: true },
  stale: { label: 'Out of date (target changed)', tone: 'warning', final: true },
});

export function statusInfo(status) {
  return STATUS[status] || { label: status || 'Unknown', tone: 'muted', final: false };
}

// Department side: a pending request can be cancelled (the server checks
// that the caller is its requester).
export function canCancel(request) {
  return request?.status === 'pending';
}

// Reviewer side: decisions only for a pending request that is not locked by
// an unresolved application result, never while a decision is in flight.
export function decisionState(request, { inFlight = false, unresolved = false } = {}) {
  if (inFlight) return { allowed: false, reason: 'A decision is being submitted.' };
  if (unresolved) return { allowed: false, reason: 'The last approval could not be confirmed. Reload the request after it has been settled automatically.' };
  if (!request) return { allowed: false, reason: '' };
  if (request.status === 'applying') return { allowed: false, reason: 'This request is being applied. Reload later.' };
  if (request.status !== 'pending') return { allowed: false, reason: `This request is ${statusInfo(request.status).label.toLowerCase()}.` };
  if (request.isCurrent === false) return { allowed: true, warning: 'The target has changed since this request was made; approving will mark it out of date instead of applying it.' };
  return { allowed: true };
}

// The exact payload a decision sends: the fingerprint of the request the
// reviewer LOADED (never re-fetched at click time), so a request changed in
// between is refused by the server instead of approved unseen.
export function decisionBody(request, note) {
  const body = { proposalFingerprint: request.proposalFingerprint };
  if (typeof note === 'string' && note.trim()) body.note = note.trim();
  return body;
}
