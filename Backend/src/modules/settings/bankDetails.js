// Donation bank details (Settings.donationBankDetails): the one list of
// fields and the one set of format rules, shared by the Super Admin settings
// update (settings.controller.js) and the Finance change-request target
// (approvals/approvalTargets.js), so the two paths can never drift.
//
// The domestic (80G) and FCRA accounts stay separate. Every field is
// optional: an unset field shows "Provided on request" on the Donate page.
// No values are seeded here -- Finance enters the approved details.

export const BANK_NAME_KEYS = Object.freeze(['indiaAccountName', 'indiaBankName', 'fcraAccountName', 'fcraBankName']);
export const BANK_ACCOUNT_KEYS = Object.freeze([
  'indiaAccountNumber',
  'indiaBranch',
  'indiaIfsc',
  'fcraAccountNumber',
  'fcraBranch',
  'fcraIfsc',
  'fcraSwift',
]);
export const BANK_DETAIL_KEYS = Object.freeze([...BANK_NAME_KEYS, ...BANK_ACCOUNT_KEYS]);

const ACCOUNT_NUMBER_RE = /^[0-9]{6,20}$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const SWIFT_RE = /^[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/;
const MAX_TEXT = 200;

// Validates and normalises one of the BANK_ACCOUNT_KEYS (the four name keys
// keep their existing, separate rules in each caller). Returns
// { ok: true, value } with the stored value, or { ok: false, error }. Empty
// text or null clears the field (the Finance proposal editor sends '' for an
// unset field). Branch is free text; account numbers are digits (spaces
// removed); IFSC and SWIFT are upper-cased and checked against their
// standard formats.
export function normalizeBankDetail(key, raw) {
  if (!BANK_ACCOUNT_KEYS.includes(key)) return { ok: false, error: `Unknown bank detail: ${key}.` };
  if (raw === null) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: `${key} must be text or null.` };
  const trimmed = raw.trim();
  if (trimmed.length > MAX_TEXT) return { ok: false, error: `${key} must be ${MAX_TEXT} characters or fewer.` };
  if (!trimmed) return { ok: true, value: null };
  if (key.endsWith('Branch')) return { ok: true, value: trimmed };
  if (key.endsWith('AccountNumber')) {
    const digits = trimmed.replace(/\s+/g, '');
    return ACCOUNT_NUMBER_RE.test(digits) ? { ok: true, value: digits } : { ok: false, error: `${key} must be 6 to 20 digits.` };
  }
  if (key.endsWith('Ifsc')) {
    const code = trimmed.toUpperCase();
    return IFSC_RE.test(code) ? { ok: true, value: code } : { ok: false, error: `${key} must be a valid 11-character IFSC code (e.g. ABCD0123456).` };
  }
  if (key.endsWith('Swift')) {
    const code = trimmed.toUpperCase();
    return SWIFT_RE.test(code) ? { ok: true, value: code } : { ok: false, error: `${key} must be a valid 8- or 11-character SWIFT/BIC code.` };
  }
  return { ok: false, error: `Unknown bank detail: ${key}.` };
}
