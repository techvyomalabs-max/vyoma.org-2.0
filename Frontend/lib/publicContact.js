// Single source of truth for the organisation's PUBLIC contact email,
// confirmed by the project owner (QA Bug 4, 24 Dec 2026).
//
// Deliberately separate from Settings.contactInboxEmail: that admin setting
// is the INTERNAL recipient for contact-form submissions (Backend
// forms.controller.js) and may be an individual's inbox, so it must never
// be rendered on the public site. Changing the public address is a code
// change here; it does not affect where form submissions are delivered.
export const PUBLIC_CONTACT_EMAIL = 'support@vyomalabs.in';
