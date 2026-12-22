// Finance donation scheme change proposals (display and form logic only; the
// server decides who may propose, re-validates every field and applies a
// change only after a Super Admin approves it against the reviewed version).
//
// API contract (Backend donationSchemeManagement.controller.js and the
// approval workflow):
//   GET  /admin/donations/schemes/manage -> { proposableFields, schemes: [
//          { slug, name, description, note, amountOptions, status,
//            displayOrder, baseVersion, activeRequest } ] }
//   POST /admin/approval-requests { targetKey: 'finance.donation-scheme',
//          targetRef: <slug>, baseVersion, proposedValue: { changed fields } }
// Only existing schemes can be changed. Slug, payment configuration and image
// are never proposable; there is no create or delete here.

import { hasPermission } from './adminAccess.js';

export const SCHEME_TARGET_KEY = 'finance.donation-scheme';
export const SCHEME_MANAGE_PERMISSION = 'donation-schemes:manage';
export const SCHEME_PROPOSABLE_FIELDS = Object.freeze(['name', 'description', 'note', 'amountOptions', 'status', 'displayOrder']);
export const SCHEME_STATUSES = Object.freeze(['active', 'inactive']);
// Mirrors the server limits so the user sees problems before submitting.
export const SCHEME_LIMITS = Object.freeze({ name: 120, description: 5000, note: 2000, amountOptionsMax: 12, amountMax: 10000000, displayOrderMax: 9999 });

export const SCHEME_FIELD_LABELS = Object.freeze({
  slug: 'Slug',
  name: 'Name',
  description: 'Description (public)',
  note: 'Internal note',
  amountOptions: 'Suggested amounts',
  status: 'Status',
  displayOrder: 'Display order',
  paymentMode: 'Payment mode',
  danamojoProductIds: 'DanaMojo product IDs',
  image: 'Image',
});

// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// Management controls: Finance department sessions holding the exact
// permission only. A request already awaiting review blocks another one for
// the same scheme (the server enforces this too).
export function canManageSchemes(profile, department) {
  return department === 'finance' && profile?.department === 'finance' && hasPermission(profile, SCHEME_MANAGE_PERMISSION);
}

export function hasActiveRequest(scheme) {
  return Boolean(scheme?.activeRequest) && ['pending', 'applying'].includes(scheme.activeRequest.status);
}

// Editable form values (strings) from the server's current scheme values.
export function draftFromScheme(scheme) {
  return {
    name: scheme?.name ?? '',
    description: scheme?.description ?? '',
    note: scheme?.note ?? '',
    amountOptions: Array.isArray(scheme?.amountOptions) ? scheme.amountOptions.join(', ') : '',
    status: scheme?.status ?? 'active',
    displayOrder: Number.isInteger(scheme?.displayOrder) ? String(scheme.displayOrder) : '0',
  };
}

function parseAmounts(text) {
  const parts = String(text ?? '').split(/[\s,]+/).filter(Boolean);
  if (!parts.length || parts.length > SCHEME_LIMITS.amountOptionsMax) return { error: `Enter 1 to ${SCHEME_LIMITS.amountOptionsMax} amounts, separated by commas.` };
  const values = [];
  for (const part of parts) {
    if (!/^[0-9]{1,8}$/.test(part)) return { error: 'Amounts must be whole numbers.' };
    const n = Number(part);
    if (n < 1 || n > SCHEME_LIMITS.amountMax) return { error: `Each amount must be from 1 to ${SCHEME_LIMITS.amountMax}.` };
    if (values.includes(n)) return { error: 'Do not repeat an amount.' };
    values.push(n);
  }
  return { value: values };
}

function sameValue(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

// Turns the form into a proposal containing ONLY the fields that differ from
// the scheme's current values. Returns { errors } (per field), { empty: true }
// when nothing changed, or { value }.
export function buildSchemeProposal(scheme, draft) {
  const errors = {};
  const next = {};

  const name = String(draft.name ?? '').trim();
  if (!name) errors.name = 'Name is required.';
  else if (name.length > SCHEME_LIMITS.name) errors.name = `At most ${SCHEME_LIMITS.name} characters.`;
  else if (CONTROL_RE.test(name)) errors.name = 'Contains characters that are not allowed.';
  else next.name = name;

  const description = String(draft.description ?? '').trim();
  if (!description) errors.description = 'Description is required.';
  else if (description.length > SCHEME_LIMITS.description) errors.description = `At most ${SCHEME_LIMITS.description} characters.`;
  else if (CONTROL_RE.test(description)) errors.description = 'Contains characters that are not allowed.';
  else next.description = description;

  const note = String(draft.note ?? '').trim();
  if (note.length > SCHEME_LIMITS.note) errors.note = `At most ${SCHEME_LIMITS.note} characters.`;
  else if (CONTROL_RE.test(note)) errors.note = 'Contains characters that are not allowed.';
  else next.note = note || null;

  const amounts = parseAmounts(draft.amountOptions);
  if (amounts.error) errors.amountOptions = amounts.error;
  else next.amountOptions = amounts.value;

  if (!SCHEME_STATUSES.includes(draft.status)) errors.status = 'Choose active or inactive.';
  else next.status = draft.status;

  const order = String(draft.displayOrder ?? '').trim();
  if (!/^[0-9]{1,4}$/.test(order)) errors.displayOrder = `A whole number from 0 to ${SCHEME_LIMITS.displayOrderMax}.`;
  else next.displayOrder = Number(order);

  if (Object.keys(errors).length) return { errors };
  const value = {};
  for (const field of SCHEME_PROPOSABLE_FIELDS) {
    if (!sameValue(next[field], scheme?.[field])) value[field] = next[field];
  }
  return Object.keys(value).length ? { value } : { empty: true };
}

// The exact approval request body: the version the user loaded, never a
// re-fetched one, so a scheme changed in between is refused (409) instead of
// being proposed against values the user did not see.
export function schemeRequestBody(scheme, proposedValue) {
  return { targetKey: SCHEME_TARGET_KEY, targetRef: scheme.slug, baseVersion: scheme.baseVersion, proposedValue };
}

export function isStaleSchemeConflict(err) {
  return err?.code === 'TARGET_CHANGED';
}

export function schemeProposalErrorMessage(err, fallback) {
  switch (err?.code) {
    case 'TARGET_CHANGED':
      return 'This scheme was changed by someone else after you loaded it. Your edits are kept on screen. Reload the latest values, review your changes against them, then submit again.';
    case 'PENDING_REQUEST_EXISTS':
      return 'A change request for this scheme is already awaiting review. Wait for it to be decided, or cancel it, before proposing another.';
    case 'NO_CHANGE':
      return 'Your proposal does not change anything.';
    case 'SCHEME_NOT_FOUND':
      return 'This scheme no longer exists. Reload the list.';
    default:
      return fallback(err);
  }
}

// Label for a request in history lists: keyed scheme requests name their scheme.
export function requestTargetLabel(request, target) {
  const label = target?.label || request?.targetKey || '';
  return request?.targetRef ? `${label}: ${request.targetRef}` : label;
}

function display(field, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
  if (typeof value === 'object') return field === 'image' && typeof value.url === 'string' ? value.url : JSON.stringify(value);
  return String(value);
}

// Before/after rows for the Super Admin review of a scheme request: every
// proposed field first (marked changed or unchanged against the CURRENT
// scheme), then the other fields as read-only context.
export function schemeReviewRows(currentValue, proposedValue) {
  const current = currentValue && typeof currentValue === 'object' ? currentValue : {};
  const proposed = proposedValue && typeof proposedValue === 'object' ? proposedValue : {};
  const proposedKeys = SCHEME_PROPOSABLE_FIELDS.filter((f) => Object.prototype.hasOwnProperty.call(proposed, f));
  const context = Object.keys(SCHEME_FIELD_LABELS).filter((f) => !proposedKeys.includes(f) && Object.prototype.hasOwnProperty.call(current, f));
  return [
    ...proposedKeys.map((field) => ({
      field,
      label: SCHEME_FIELD_LABELS[field],
      before: display(field, current[field]),
      after: display(field, proposed[field]),
      proposed: true,
      changed: !sameValue(current[field] ?? null, proposed[field] ?? null),
    })),
    ...context.map((field) => ({ field, label: SCHEME_FIELD_LABELS[field], before: display(field, current[field]), after: display(field, current[field]), proposed: false, changed: false })),
  ];
}
