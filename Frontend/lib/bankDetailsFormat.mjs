// Donation bank account details: the Admin form's labels and the same
// format rules the backend enforces (Backend/src/modules/settings/
// bankDetails.js), so an editor sees a clear message before saving. The
// backend remains the authority. Every field is optional.

export const BANK_ACCOUNT_FIELDS = Object.freeze([
  ['indiaAccountNumber', 'India account number'],
  ['indiaBranch', 'India branch'],
  ['indiaIfsc', 'India IFSC code'],
  ['fcraAccountNumber', 'FCRA account number'],
  ['fcraBranch', 'FCRA branch'],
  ['fcraIfsc', 'FCRA IFSC code'],
  ['fcraSwift', 'FCRA SWIFT code'],
]);

const ACCOUNT_NUMBER_RE = /^[0-9]{6,20}$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const SWIFT_RE = /^[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/;

// Returns an error message, or null when the value is empty or valid.
export function bankDetailFormatError(key, raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return null;
  if (value.length > 200) return 'Must be 200 characters or fewer.';
  if (key.endsWith('AccountNumber')) return ACCOUNT_NUMBER_RE.test(value.replace(/\s+/g, '')) ? null : 'Enter 6 to 20 digits.';
  if (key.endsWith('Ifsc')) return IFSC_RE.test(value.toUpperCase()) ? null : 'Enter a valid 11-character IFSC code (e.g. ABCD0123456).';
  if (key.endsWith('Swift')) return SWIFT_RE.test(value.toUpperCase()) ? null : 'Enter a valid 8- or 11-character SWIFT/BIC code.';
  return null;
}

// The Donate page's view of one account: returns the rows to show. When no
// account detail has been entered yet for that account, the existing
// combined "Provided on request" row is kept exactly as before.
export function bankAccountRows(bank, account) {
  const b = bank && typeof bank === 'object' ? bank : {};
  const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const number = text(b[`${account}AccountNumber`]);
  const branch = text(b[`${account}Branch`]);
  const ifsc = text(b[`${account}Ifsc`]);
  const swift = account === 'fcra' ? text(b.fcraSwift) : null;
  if (!number && !branch && !ifsc && !swift) {
    return [{ label: account === 'fcra' ? 'Branch & SWIFT' : 'Branch & IFSC', value: null }];
  }
  const rows = [
    { label: 'Account number', value: number },
    { label: 'Branch', value: branch },
    { label: 'IFSC', value: ifsc },
  ];
  if (account === 'fcra') rows.push({ label: 'SWIFT', value: swift });
  return rows;
}
