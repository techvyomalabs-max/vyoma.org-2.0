// MAIL-02/TASK 4 — pure, framework-free success-message content resolver,
// shared by ContactForm.jsx (the "Get in touch" modal, keyed by its
// `subject` prop) and ContactPageForm.jsx (the dedicated /contact page,
// keyed by its CMS-driven `reason` dropdown value) -- same extraction
// pattern as internshipApplyLogic.mjs/resourcesTableLogic.mjs, so this is
// directly testable with node:test (no JSX, no rendering needed) and never
// duplicated between the two real call sites that need it.
//
// `topic` is free text (a CMS-editable CONTACT_REASONS entry, or a
// hardcoded-but-still-just-a-string `subject` prop/CTA) -- never a closed
// enum -- so every branch here is a best-effort match and the final
// fallback is always a complete, reasonable, professional message, never
// empty/undefined.
export function resolveContactSuccessContent(topic) {
  const t = String(topic || '').trim().toLowerCase();

  if (t === 'testimonial submission') {
    return {
      heading: 'Thank you for sharing your testimonial!',
      description: 'We appreciate your feedback and your support for Vyoma.',
    };
  }
  if (t.startsWith('internship')) {
    return {
      heading: 'Internship application received!',
      description: 'Thank you for your interest in interning with Vyoma. Our team will review your application and contact you regarding the next steps.',
    };
  }
  if (t === 'volunteering') {
    return {
      heading: 'Thank you for your interest in volunteering!',
      description: 'We have received your volunteer application. Our team will contact you regarding suitable volunteering opportunities.',
    };
  }
  if (t === 'csr partnership') {
    return {
      heading: 'Thank you for your CSR enquiry!',
      description: 'Your enquiry has been received successfully. Our team will connect with you to discuss potential CSR collaboration opportunities.',
    };
  }
  if (t === 'institutional partnership') {
    return {
      heading: 'Thank you for reaching out!',
      description: 'Your partnership enquiry has been received successfully. Our team will connect with you to explore this further.',
    };
  }
  if (t.startsWith('careers')) {
    return {
      heading: 'Thank you for your interest in joining Vyoma!',
      description: 'Your application has been received. Our team will review it and reach out if there is a suitable opportunity.',
    };
  }
  if (t === 'corpus fund') {
    return {
      heading: 'Thank you for your interest in the Corpus Fund!',
      description: 'Your enquiry has been received successfully. Our team will get in touch with more details.',
    };
  }
  if (t === 'press & media' || t === 'media & press') {
    return {
      heading: 'Thank you for reaching out!',
      description: 'Your media enquiry has been received successfully. Our team will get back to you soon.',
    };
  }
  if (t === 'donation query') {
    return {
      heading: 'Thank you for reaching out!',
      description: 'Your donation-related query has been received successfully. Our team will get back to you soon.',
    };
  }
  return {
    heading: 'Thank you for contacting us!',
    description: 'Your enquiry has been received successfully. Our team will get back to you within 2 business days.',
  };
}
