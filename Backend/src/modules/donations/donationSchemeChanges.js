import { isDeepStrictEqual } from 'node:util';

// Finance department changes to an existing donation scheme.
//
// Finance never writes a scheme directly. It proposes a change to ONE
// existing scheme (identified by its permanent slug) through the approval
// workflow ('finance.donation-scheme' in approvals/approvalTargets.js); a
// Super Admin reviews the exact proposal, and it is applied only while the
// scheme still holds the reviewed values. Core administrators keep their
// existing direct CRUD (donations.admin.controller.js), unchanged.
//
// Field policy (an explicit allow-list -- anything not listed is refused):
//   proposable through approval:
//     name, description  -- public scheme title and text (rendered as text);
//     note               -- internal content-ops annotation (never public);
//     amountOptions      -- suggested amounts (whole rupees);
//     status             -- active/inactive: shows or hides the scheme and
//                           accepts or refuses new checkouts for it;
//     displayOrder       -- public ordering.
//   never proposable (core administrators only):
//     slug               -- permanent identity: donations keep schemeSlug and
//                           public /donate/<slug> links must keep working;
//     paymentMode, danamojoProductIds -- route money (payment gateway and
//                           DanaMojo product pages);
//     image              -- chosen from the media library by a core
//                           administrator; Finance has no media authority.
//   Creating and deleting schemes are not available to Finance at all
//   (there is no delete anywhere: schemes are deactivated instead).

export const SCHEME_PROPOSABLE_FIELDS = Object.freeze(['name', 'description', 'note', 'amountOptions', 'status', 'displayOrder']);
export const SCHEME_PAYMENT_FIELDS = Object.freeze(['paymentMode', 'danamojoProductIds']);
export const SCHEME_CORE_ONLY_FIELDS = Object.freeze(['slug', ...SCHEME_PAYMENT_FIELDS, 'image']);

// Every business field of a scheme. The approval base version covers ALL of
// them (not only the proposable ones), so any change to the scheme -- by a
// core administrator or another approval -- makes a reviewed proposal stale.
export const SCHEME_VERSION_FIELDS = Object.freeze([
  'slug', 'name', 'description', 'note', 'image', 'amountOptions', 'paymentMode', 'status', 'displayOrder', 'danamojoProductIds',
]);

export const SCHEME_STATUSES = Object.freeze(['active', 'inactive']);
export const SCHEME_LIMITS = Object.freeze({
  name: 120,
  description: 5000,
  note: 2000,
  amountOptionsMax: 12,
  amountMax: 10000000,
  displayOrderMax: 9999,
});
export const SCHEME_SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SCHEME_SLUG_MAX = 100;

// Control characters other than tab and line breaks are never valid in
// scheme text.
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const fail = (reason) => ({ ok: false, reason });

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isSchemeSlug(value) {
  return typeof value === 'string' && value.length <= SCHEME_SLUG_MAX && SCHEME_SLUG_RE.test(value);
}

function requiredText(value, key, max) {
  if (typeof value !== 'string') return fail(`${key} must be text`);
  const text = value.trim();
  if (!text) return fail(`${key} cannot be empty`);
  if (text.length > max) return fail(`${key} must be at most ${max} characters`);
  if (CONTROL_RE.test(text)) return fail(`${key} contains characters that are not allowed`);
  return { ok: true, value: text };
}

// Validates and normalises a proposed scheme change. Never echoes the
// proposed values in a reason. Used at submission and again immediately
// before applying.
export function validateSchemeProposal(proposed) {
  if (!isPlainObject(proposed)) return fail('an object of scheme fields is required');
  const keys = Object.keys(proposed);
  if (!keys.length) return fail(`propose at least one of: ${SCHEME_PROPOSABLE_FIELDS.join(', ')}`);
  if (keys.includes('slug')) return fail('the slug of a scheme can never be changed');
  if (keys.some((k) => SCHEME_PAYMENT_FIELDS.includes(k))) return fail('payment configuration can only be changed by a core administrator');
  if (keys.includes('image')) return fail('the scheme image can only be changed by a core administrator');
  const unknown = keys.filter((k) => !SCHEME_PROPOSABLE_FIELDS.includes(k));
  if (unknown.length) return fail(`allowed fields: ${SCHEME_PROPOSABLE_FIELDS.join(', ')}`);

  const value = {};
  for (const key of keys) {
    const v = proposed[key];
    switch (key) {
      case 'name':
      case 'description': {
        const text = requiredText(v, key, SCHEME_LIMITS[key]);
        if (!text.ok) return text;
        value[key] = text.value;
        break;
      }
      case 'note': {
        if (v === null) {
          value.note = null;
          break;
        }
        if (typeof v !== 'string') return fail('note must be text or null');
        const text = v.trim();
        if (text.length > SCHEME_LIMITS.note) return fail(`note must be at most ${SCHEME_LIMITS.note} characters`);
        if (CONTROL_RE.test(text)) return fail('note contains characters that are not allowed');
        // Same normalisation as the core update: empty means no note.
        value.note = text || null;
        break;
      }
      case 'amountOptions': {
        if (!Array.isArray(v) || !v.length || v.length > SCHEME_LIMITS.amountOptionsMax) {
          return fail(`amountOptions must be a list of 1 to ${SCHEME_LIMITS.amountOptionsMax} amounts`);
        }
        if (!v.every((n) => Number.isSafeInteger(n) && n > 0 && n <= SCHEME_LIMITS.amountMax)) {
          return fail(`each amount must be a whole number from 1 to ${SCHEME_LIMITS.amountMax}`);
        }
        if (new Set(v).size !== v.length) return fail('amountOptions must not repeat an amount');
        value.amountOptions = [...v];
        break;
      }
      case 'status': {
        if (!SCHEME_STATUSES.includes(v)) return fail(`status must be one of: ${SCHEME_STATUSES.join(', ')}`);
        value.status = v;
        break;
      }
      case 'displayOrder': {
        if (!Number.isSafeInteger(v) || v < 0 || v > SCHEME_LIMITS.displayOrderMax) {
          return fail(`displayOrder must be a whole number from 0 to ${SCHEME_LIMITS.displayOrderMax}`);
        }
        value.displayOrder = v;
        break;
      }
      default:
        return fail(`allowed fields: ${SCHEME_PROPOSABLE_FIELDS.join(', ')}`);
    }
  }
  return { ok: true, value };
}

// The scheme's reviewable state, read from the raw stored document (absent
// and null are treated alike). Includes the document id so a scheme that
// was removed and recreated under the same slug is a different version.
export function schemeState(doc) {
  if (!doc) return null;
  const state = { id: String(doc._id) };
  for (const field of SCHEME_VERSION_FIELDS) state[field] = doc[field] ?? null;
  return state;
}

// True when applying the proposal would change nothing.
export function isSchemeNoOp(current, proposed) {
  if (!current) return false;
  return Object.keys(proposed).every((k) => isDeepStrictEqual(current[k] ?? null, proposed[k] ?? null));
}

// $expr conditions that match only while every versioned field of the
// scheme still holds exactly the value that was read.
export function unchangedSchemeConditions(doc) {
  return SCHEME_VERSION_FIELDS.map((field) => ({ $eq: [{ $ifNull: [`$${field}`, null] }, { $literal: doc[field] ?? null }] }));
}
