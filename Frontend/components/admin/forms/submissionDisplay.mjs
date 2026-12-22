// Pure, framework-free display logic for Admin Forms list rows --
// extracted so it's genuinely testable with node:test, no rendering
// needed. Same extraction pattern as resourcesTableLogic.mjs/
// navActiveLogic.mjs/internshipApplyLogic.mjs.

// Display-only fallback titles for submissions that carry no subject but
// whose category is nevertheless known. Nothing here classifies, filters or
// changes a stored submission; it only mirrors the server's existing rules
// so the list can show a readable title instead of "No subject".
//
// /contact page reasons, exactly as the server maps them
// (Backend/src/modules/forms/formCategoryFilter.js CONTACT_REASON_ALIASES):
// only for formKey 'contact', only when values.subject is not a string, and
// only on exact string equality.
export const CONTACT_REASON_CATEGORIES = Object.freeze({
  'Donation query': 'donation-enquiry',
  'CSR partnership': 'csr-partnership',
  Volunteering: 'volunteering',
  General: 'general-inquiry',
  'Media & Press': 'press-media',
});

// Canonical singular labels for those categories (the Finance and Marketing
// labels are the same ones lib/adminAccess.js DEPARTMENT_FORM_FILTERS uses).
export const CATEGORY_TITLE_LABELS = Object.freeze({
  'donation-enquiry': 'Donation enquiry',
  'csr-partnership': 'CSR partnership',
  volunteering: 'Volunteering',
  'general-inquiry': 'General inquiry',
  'press-media': 'Press & media',
});

// Form types whose submissions never carry a subject.
export const FORM_KEY_TITLE_LABELS = Object.freeze({
  newsletter: 'Newsletter sign-up',
});

const own = (table, key) => (typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null);

// The known category/form-type label for a submission without a usable
// subject, or null.
export function fallbackTitle(submission) {
  const formKey = submission?.formKey;
  const values = submission?.values;
  const formLabel = own(FORM_KEY_TITLE_LABELS, formKey);
  if (formLabel) return formLabel;
  if (formKey === 'contact' && typeof values?.subject !== 'string') {
    const category = own(CONTACT_REASON_CATEGORIES, values?.reason);
    if (category) return own(CATEGORY_TITLE_LABELS, category);
  }
  return null;
}

export function subjectLabel(submission) {
  const subject = submission?.values?.subject;
  if (typeof subject === 'string' && subject.trim()) return subject;
  return fallbackTitle(submission) || 'No subject';
}
