// Contact page form: at least one way to reach the sender -- an email
// address or a phone number. Mirrors the backend rules in
// Backend/src/modules/forms/forms.controller.js (validateContactMethods and
// isValidMobileNumber) so the two never drift; the backend stays the
// authority. A job application (Careers / Internship) still needs an email,
// because HR replies to applicants by email.

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const CONTACT_METHOD_REQUIRED = 'Please provide an email address or a phone number.';
export const CONTACT_EMAIL_INVALID = 'Enter a valid email address.';
export const CONTACT_PHONE_INVALID = 'Enter a valid phone number, including the country code if outside India.';
export const CONTACT_APPLICATION_EMAIL = 'An email address is required for job applications.';

// Same format rule as the backend's isValidMobileNumber: digits with common
// international formatting (optional single leading +, spaces, hyphens,
// balanced parentheses), 7 to 15 digits. A format check only.
export function isValidPhoneNumber(raw) {
  if (typeof raw !== 'string') return false;
  const value = raw.replace(/^ +| +$/g, '');
  if (!value) return false;
  if (value.startsWith('-') || value.endsWith('-')) return false;
  if (!/^\+?[0-9()\- ]*$/.test(value)) return false;
  if (value[0] === '+' && !/[0-9]/.test(value[1] || '')) return false;
  let depth = 0;
  let parenHasDigit = false;
  for (const ch of value) {
    if (ch === '(') {
      depth += 1;
      if (depth > 1) return false;
      parenHasDigit = false;
    } else if (ch === ')') {
      if (depth === 0) return false;
      if (!parenHasDigit) return false;
      depth -= 1;
    } else if (depth === 1 && /[0-9]/.test(ch)) {
      parenHasDigit = true;
    }
  }
  if (depth !== 0) return false;
  const digitCount = (value.match(/[0-9]/g) || []).length;
  return digitCount >= 7 && digitCount <= 15;
}

// Returns { email?, mobile? } error messages for the two contact fields.
export function contactMethodErrors({ email, mobile, isApplication = false }) {
  const errors = {};
  const emailValue = typeof email === 'string' ? email.trim() : '';
  const phoneValue = typeof mobile === 'string' ? mobile.trim() : '';
  if (emailValue && !EMAIL_RE.test(emailValue)) errors.email = CONTACT_EMAIL_INVALID;
  if (phoneValue && !isValidPhoneNumber(phoneValue)) errors.mobile = CONTACT_PHONE_INVALID;
  if (!emailValue && !phoneValue) {
    errors.email = CONTACT_METHOD_REQUIRED;
    errors.mobile = CONTACT_METHOD_REQUIRED;
  } else if (!emailValue && isApplication) {
    errors.email = CONTACT_APPLICATION_EMAIL;
  }
  return errors;
}
