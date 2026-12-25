// QA Bug 2 -- children's testimonials. Two separate, explicit CMS flags,
// both set by an administrator from management-confirmed records only (age
// or consent is never inferred from a name, photo or the testimonial text):
//   isChildTestimonial       -- the testimonial is from/about a child
//   parentalConsentVerified  -- a parent or legal guardian's consent has
//                               been verified for publishing it
// The approved notice is shown only when BOTH are exactly true. A legacy
// testimonial has neither field and therefore never shows it.
// Plain module (no JSX) so public components, admin forms and tests share
// one definition. Backend/src/modules/content/validateTestimonialContent.js
// mirrors the validation rule.

// Approved wording (management approval, 24 Dec 2026). Do not edit without
// a new approval.
export const CHILD_CONSENT_NOTICE = 'This testimonial is published with the consent of the child\u2019s parent or legal guardian.';

export function showsChildConsentNotice(item) {
  return Boolean(item) && item.isChildTestimonial === true && item.parentalConsentVerified === true;
}

// Returns an error message, or null when the flags are valid. Absent
// (undefined) flags are valid, for backward compatibility.
export function childConsentFlagsError(item, prefix) {
  if (!item || typeof item !== 'object') return null;
  if (item.isChildTestimonial !== undefined && typeof item.isChildTestimonial !== 'boolean') {
    return `${prefix}: child testimonial must be true or false.`;
  }
  if (item.parentalConsentVerified !== undefined && typeof item.parentalConsentVerified !== 'boolean') {
    return `${prefix}: parental consent verified must be true or false.`;
  }
  if (item.parentalConsentVerified === true && item.isChildTestimonial !== true) {
    return `${prefix}: parental consent can only be recorded for a testimonial marked as a child testimonial.`;
  }
  return null;
}

// Admin edit helpers: unmarking "child testimonial" also clears consent so a
// stale consent value can never be left behind.
export function withChildTestimonial(item, checked) {
  return checked ? { ...item, isChildTestimonial: true } : { ...item, isChildTestimonial: false, parentalConsentVerified: false };
}

export function withParentalConsentVerified(item, checked) {
  if (checked && item?.isChildTestimonial !== true) return item;
  return { ...item, parentalConsentVerified: Boolean(checked) };
}
