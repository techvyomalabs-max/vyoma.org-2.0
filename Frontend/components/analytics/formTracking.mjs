// Successful form submission events. Called ONLY after the awaited
// submitForm() call has resolved (a rejected request throws before reaching
// these). Only the form type and, for enquiries, a fixed enquiry category
// are sent -- never names, email addresses, numbers, messages or any other
// form content. Never throws.

import { trackEvent, trackFormSuccess } from '../../lib/analyticsTracking.js';

const safe = (fn) => {
  try {
    return fn();
  } catch {
    return { sent: false, reason: 'error' };
  }
};

const submissionKey = (result) => (result && typeof result.submissionId === 'string' ? result.submissionId : null);

// Topic (the contact modal's subject, or the contact page's reason) ->
// enquiry_category from the approved enumeration. Anything unrecognised is
// 'other'; the topic text itself is never sent.
export function enquiryCategoryFor(topic) {
  const t = String(topic || '').trim().toLowerCase();
  if (!t || t === 'general' || t === 'general inquiry' || t === 'general enquiry') return 'general';
  if (t.includes('csr') || t.includes('corporate social responsibility')) return 'csr';
  if (t.includes('donation') || t.includes('corpus')) return 'donation';
  if (t.includes('volunteer')) return 'volunteering';
  if (t.includes('partnership')) return 'partnership';
  if (t.includes('media') || t.includes('press')) return 'media';
  if (t.includes('course')) return 'courses';
  return 'other';
}

// The shared contact modal (components/forms/ContactForm.jsx) also carries
// volunteer, internship and careers applications, distinguished by subject.
export function contactModalFormKind(subject) {
  const t = String(subject || '').trim().toLowerCase();
  if (t.startsWith('internship')) return 'internship';
  if (t.startsWith('careers')) return 'job';
  if (t === 'volunteering') return 'volunteer';
  return 'contact';
}

const serverConfirmed = (result) => !!result && result.success !== false && !result.error;

// A course enquiry (an enquiry whose topic maps to enquiry_category
// 'courses', for example a CMS-configured contact reason about a course):
// course_action with course_action_type 'enquiry', only on a successful
// server response. Dedup choice: it is sent IN ADDITION to the
// contact_form_submit for the same submission (conversion reporting and
// course-action reporting are separate questions); each event is sent at
// most once per submission.
export function trackCourseEnquirySuccess(result, { submissionKey: key, ...options } = {}) {
  return safe(() => {
    if (!serverConfirmed(result)) return { sent: false, reason: 'not-confirmed-by-server' };
    const dedupeKey = key || submissionKey(result);
    return trackEvent('course_action', { course_action_type: 'enquiry' }, { dedupeKey, ...options });
  });
}

function trackEnquiry(topic, result, options) {
  const category = enquiryCategoryFor(topic);
  const outcome = trackFormSuccess('contact', result, { submissionKey: submissionKey(result), enquiryCategory: category, ...options });
  if (category === 'courses') trackCourseEnquirySuccess(result, options);
  return outcome;
}

export function trackContactModalSuccess(subject, result, options = {}) {
  return safe(() => {
    const kind = contactModalFormKind(subject);
    if (kind === 'contact') return trackEnquiry(subject, result, options);
    return trackFormSuccess(kind, result, { submissionKey: submissionKey(result), ...options });
  });
}

// The /contact page form is always an enquiry.
export function trackContactPageSuccess(reason, result, options = {}) {
  return safe(() => trackEnquiry(reason, result, options));
}

// CSR enquiries are contact_form_submit with enquiry_category 'csr'
// (csr_enquiry is an excluded duplicate in the event inventory).
export function trackCsrEnquirySuccess(result, options = {}) {
  return safe(() => trackFormSuccess('contact', result, { submissionKey: submissionKey(result), enquiryCategory: 'csr', ...options }));
}

export function trackNewsletterSuccess(result, options = {}) {
  return safe(() => trackFormSuccess('newsletter', result, { submissionKey: submissionKey(result), ...options }));
}
