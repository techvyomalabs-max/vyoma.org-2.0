// Pure helpers for the Marketing newsletter subscribers screen
// (GET/POST /admin/newsletter-subscribers). The server enforces every rule
// below again; these only decide what is offered and give immediate,
// specific messages. Nothing here sends email.

import { hasPermission } from './adminAccess.js';

export const SUBSCRIBER_PERMISSIONS = Object.freeze({
  read: 'newsletter-subscribers:read',
  manage: 'newsletter-subscribers:manage',
  export: 'newsletter-subscribers:export',
});

export const SUBSCRIBER_PAGE_SIZE = 25;
export const SUBSCRIBER_SEARCH_MAX = 100;
export const SUBSCRIBER_REASON_MAX = 500;

export const SUBSCRIBER_STATUS_FILTERS = Object.freeze([
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'unsubscribed', label: 'Opted out' },
  { value: 'review', label: 'Opted out, new sign-up received' },
]);

// Mirrors the server's opt-out sources.
export const OPT_OUT_SOURCES = Object.freeze([
  { value: 'subscriber-request', label: 'Subscriber asked to stop' },
  { value: 'complaint', label: 'Complaint' },
  { value: 'administrative', label: 'Administrative' },
]);

export function subscriberStatusLabel(row) {
  if (row?.status === 'active') return 'Active';
  if (row?.status === 'unsubscribed') return row.signupAfterOptOut ? 'Opted out – new sign-up received (review)' : 'Opted out';
  return 'Unknown';
}

// What the session may do with a row. Reactivation is offered only for an
// opted-out subscriber, and only behind a confirmation dialog.
export function subscriberActions(profile, row) {
  const canManage = hasPermission(profile, SUBSCRIBER_PERMISSIONS.manage);
  return {
    canOptOut: canManage && row?.status === 'active',
    canReactivate: canManage && row?.status === 'unsubscribed',
  };
}

export function subscriberScreenAccess(profile) {
  return {
    canList: hasPermission(profile, SUBSCRIBER_PERMISSIONS.read),
    canExport: hasPermission(profile, SUBSCRIBER_PERMISSIONS.export),
  };
}

export function subscriberListParams({ page = 1, q = '', status = '' } = {}) {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const term = typeof q === 'string' ? q.trim().slice(0, SUBSCRIBER_SEARCH_MAX) : '';
  const known = SUBSCRIBER_STATUS_FILTERS.some((f) => f.value === status) ? status : '';
  return { page: safePage, limit: SUBSCRIBER_PAGE_SIZE, q: term, status: known };
}

function reasonProblem(reason) {
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (!text) return 'Enter a reason.';
  if (text.length > SUBSCRIBER_REASON_MAX) return `The reason must be at most ${SUBSCRIBER_REASON_MAX} characters.`;
  return null;
}

export function validateOptOut({ reason, source } = {}) {
  if (!OPT_OUT_SOURCES.some((s) => s.value === source)) return 'Choose where the opt-out came from.';
  return reasonProblem(reason);
}

export function validateReactivation({ reason, confirmed } = {}) {
  if (confirmed !== true) return 'Reactivation must be confirmed.';
  return reasonProblem(reason);
}

export function optOutBody(email, { reason, source }) {
  return { email, reason: reason.trim(), source };
}

// confirmReactivation is sent only as the literal true, and only after the
// confirmation dialog has been accepted.
export function reactivationBody(email, { reason, confirmed }) {
  if (confirmed !== true) throw new Error('Reactivation is not confirmed.');
  return { email, reason: reason.trim(), confirmReactivation: true };
}

export function subscriberErrorMessage(err, fallback) {
  switch (err?.code) {
    case 'ALREADY_UNSUBSCRIBED':
      return 'This subscriber has already opted out. Reload the list.';
    case 'NOT_UNSUBSCRIBED':
      return 'This subscriber is not opted out any more. Reload the list.';
    case 'CONFIRMATION_REQUIRED':
      return 'Reactivation must be confirmed.';
    case 'SUBSCRIBER_NOT_FOUND':
      return 'No newsletter sign-up exists for this email.';
    case 'EXPORT_TOO_LARGE':
      return `There are more than ${err.fieldErrors?.maxRows ?? 5000} active subscribers, so the export was refused rather than cut short.`;
    default:
      return fallback(err);
  }
}
