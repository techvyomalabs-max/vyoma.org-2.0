import { renderEmailHtml, renderEmailText, renderFieldRowsHtml, renderFieldRowsText, formatIstDateTime } from './layout.js';
import { env } from '../../config/env.js';

// MAIL-01/02/03 — replaces the old raw-JSON admin notification email with a
// professional, form-specific template. All real "forms" visible to a site
// visitor funnel through only 3 backend formKeys:
//
//  - 'contact'      — the dedicated /contact page AND the shared "Get in
//                      touch" modal (General inquiry, Testimonial
//                      submission, Institutional partnership, CSR
//                      partnership, Careers, Corpus fund, Internships,
//                      Volunteering, Press & media, Donation query, ...).
//                      These are NOT separate formKeys — they're the same
//                      'contact' submission, distinguished only by a free-
//                      text `subject` (modal) or `reason` (dedicated page)
//                      field, both admin-editable CMS content on the
//                      /contact page's CONTACT_REASONS list, so this can
//                      never be a closed/hardcoded enum — anything
//                      unrecognized falls back to GENERAL_CONTACT_CATEGORY,
//                      a clean, still-professional (never raw-JSON)
//                      generic template, not an error.
//  - 'csr-enquiry'  — CSRProjectsBoard.jsx's dedicated Partner Enquiry form
//                      (organisation/mobile/project-of-interest fields the
//                      generic contact form doesn't have).
//  - 'newsletter'   — single-field email sign-up.
//
// `formKey` itself is also not a closed set at the API layer (it's a raw
// URL param — see forms.controller.js) — an entirely unrecognized formKey
// still gets a generic, never-raw-JSON fallback template.

function prettifyKey(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function contactCategory(subjectOrReason) {
  const s = String(subjectOrReason || '').trim().toLowerCase();
  if (s === 'testimonial submission') {
    return {
      subject: 'New Testimonial Submission – Vyoma.org',
      heading: 'New testimonial submitted',
      intro: 'Someone has submitted a testimonial through the website.',
      closing: 'Review it and publish via the admin CMS if appropriate.',
    };
  }
  if (s === 'institutional partnership') {
    return {
      subject: 'New Institutional Partnership Enquiry – Vyoma.org',
      heading: 'New institutional partnership enquiry',
      intro: 'An organization has reached out about a potential institutional partnership.',
      closing: 'Please follow up with the sender directly.',
    };
  }
  if (s === 'csr partnership') {
    return {
      subject: 'New CSR Partnership Enquiry – Vyoma.org',
      heading: 'New CSR partnership enquiry',
      intro: 'A company or organization has reached out about a potential CSR partnership.',
      closing: 'Please follow up with the sender directly.',
    };
  }
  if (s.startsWith('careers')) {
    return {
      subject: 'New Careers Enquiry – Vyoma.org',
      heading: 'New careers enquiry',
      intro: 'Someone has reached out about career opportunities at Vyoma.',
      closing: 'Please follow up with the applicant directly.',
    };
  }
  if (s === 'corpus fund') {
    return {
      subject: 'New Corpus Fund Enquiry – Vyoma.org',
      heading: 'New Corpus Fund enquiry',
      intro: "Someone has reached out with interest in Vyoma's Corpus Fund.",
      closing: 'Please follow up with the sender directly.',
    };
  }
  if (s.startsWith('internship')) {
    return {
      subject: 'New Internship Application – Vyoma.org',
      heading: 'New internship application',
      intro: 'A new internship application has been received.',
      closing: 'Please review and follow up with the applicant regarding next steps.',
    };
  }
  if (s === 'volunteering') {
    return {
      subject: 'New Volunteer Application – Vyoma.org',
      heading: 'New volunteer application',
      intro: 'Someone has applied to volunteer with Vyoma.',
      closing: 'Please follow up regarding suitable volunteering opportunities.',
    };
  }
  if (s === 'press & media' || s === 'media & press') {
    return {
      subject: 'New Media & Press Enquiry – Vyoma.org',
      heading: 'New media & press enquiry',
      intro: 'A media or press enquiry has been received.',
      closing: 'Please follow up with the sender directly.',
    };
  }
  if (s === 'donation query') {
    return {
      subject: 'New Donation Query – Vyoma.org',
      heading: 'New donation-related enquiry',
      intro: 'Someone has a question related to donating to Vyoma.',
      closing: 'Please follow up with the sender directly.',
    };
  }
  return {
    subject: 'New Contact Enquiry – Vyoma.org',
    heading: 'New contact enquiry',
    intro: 'A new general enquiry has been received through the website.',
    closing: 'Please follow up with the sender directly.',
  };
}

function buildContact(values) {
  const topic = values.subject || values.reason;
  const category = contactCategory(topic);
  const fields = [
    { label: 'Name', value: values.name },
    { label: 'Email', value: values.email },
    { label: 'Organization', value: values.organization },
    { label: 'Topic', value: topic },
    { label: 'Message', value: values.message, multiline: true },
  ];
  return { ...category, fields };
}

function buildCsrEnquiry(values) {
  const fields = [
    { label: 'Name', value: values.name },
    { label: 'Email', value: values.email },
    { label: 'Organisation', value: values.organisation },
    { label: 'Mobile', value: values.mobile },
    { label: 'Project of Interest', value: values.projectOfInterest },
    { label: 'Message', value: values.message ?? values.comment, multiline: true },
  ];
  return {
    subject: 'New CSR Partnership Enquiry – Vyoma.org',
    heading: 'New CSR partner enquiry',
    intro: 'A new CSR partnership enquiry has been received through the Partner Enquiry form.',
    closing: 'Please follow up with the enquirer directly.',
    fields,
  };
}

function buildNewsletter(values) {
  return {
    subject: 'New Newsletter Subscription – Vyoma.org',
    heading: 'New newsletter subscriber',
    intro: 'Someone has subscribed to the Vyoma newsletter.',
    closing: 'No action is needed — this is for your records.',
    fields: [{ label: 'Email', value: values.email }],
  };
}

// Generic, still-professional fallback for any formKey this module doesn't
// explicitly recognize -- never a raw JSON dump, regardless of what future
// formKeys get added at the API layer.
function buildGenericFallback(values, formKey) {
  const fields = Object.entries(values || {})
    .filter(([, v]) => typeof v !== 'object')
    .map(([k, v]) => ({ label: prettifyKey(k), value: v, multiline: typeof v === 'string' && v.includes('\n') }));
  return {
    subject: `New ${prettifyKey(formKey)} Submission – Vyoma.org`,
    heading: `New ${prettifyKey(formKey).toLowerCase()} submission`,
    intro: 'A new form submission has been received through the website.',
    closing: 'Please follow up with the sender directly.',
    fields,
  };
}

function resolveTemplate(formKey, values) {
  if (formKey === 'contact') return buildContact(values);
  if (formKey === 'csr-enquiry') return buildCsrEnquiry(values);
  if (formKey === 'newsletter') return buildNewsletter(values);
  return buildGenericFallback(values, formKey);
}

// Returns { subject, html, text } -- the full email, ready to send.
// `submittedAt` defaults to "now" so existing direct-call tests (and any
// caller that doesn't have a precise submission timestamp handy) keep
// working unchanged.
export function buildFormNotificationEmail(formKey, values, submittedAt = new Date()) {
  const { subject, heading, intro, closing, fields } = resolveTemplate(formKey, values || {});
  const allFields = [...fields, { label: 'Submitted', value: formatIstDateTime(submittedAt) }];

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 4px 0;">${renderFieldRowsHtml(allFields)}</table>`;
  const bodyText = renderFieldRowsText(allFields);

  return {
    subject,
    html: renderEmailHtml({ heading, intro, bodyHtml, closing }),
    text: renderEmailText({ heading, intro, bodyText, closing }),
  };
}

// Branded confirmation email sent directly to a blog/newsletter subscriber.
export function buildNewsletterSubscriberConfirmationEmail(email, subscribedAt = new Date()) {
  const subject = 'Welcome to the Vyoma Blog & Newsletter – Vyoma.org';
  const heading = 'Thank you for subscribing!';
  const intro =
    'Your subscription to the Vyoma Linguistic Labs Foundation blog & newsletter is confirmed. You will receive updates on new Sanskrit articles, Indian Knowledge Systems insights, and upcoming initiatives.';
  const closing = 'Warm regards, Vyoma Linguistic Labs Foundation';
  // The deployed site's own origin when configured (FRONTEND_PUBLIC_URL, already
  // validated and trailing-slash-stripped in env.js), else the public domain.
  const blogUrl = `${env.frontendPublicUrl || 'https://vyoma.org'}/media/blog`;

  const fields = [
    { label: 'Subscribed Email', value: email },
    { label: 'Subscribed On', value: formatIstDateTime(subscribedAt) },
  ];
  const bodyHtml =
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 18px 0;">${renderFieldRowsHtml(fields)}</table>` +
    `<p style="margin:0;"><a href="${blogUrl}" style="display:inline-block;padding:10px 20px;background:#0f62b3;color:#ffffff;font-family:Arial,Helvetica,'Segoe UI',sans-serif;font-size:14px;font-weight:bold;text-decoration:none;border-radius:6px;">Explore Vyoma Blog</a></p>`;
  const bodyText = `${renderFieldRowsText(fields)}\n\nExplore Vyoma Blog: ${blogUrl}`;

  return {
    subject,
    html: renderEmailHtml({
      heading,
      intro,
      bodyHtml,
      closing,
      footerNote: 'You received this confirmation because this address was subscribed on vyoma.org. If you did not subscribe, you can ignore this email.',
    }),
    text: renderEmailText({
      heading,
      intro,
      bodyText,
      closing,
      footerNote: 'You received this confirmation because this address was subscribed on vyoma.org. If you did not subscribe, you can ignore this email.',
    }),
  };
}
