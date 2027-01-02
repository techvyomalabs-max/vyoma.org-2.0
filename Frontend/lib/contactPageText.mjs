// CMS-managed text of the Contact page (/contact), Phase 1. The single source
// of the built-in (today's) wording, used by both the public page and the
// Contact admin editor. Rules (lib/cmsPageText.mjs): never saved -> the text
// below; saved text -> shown; saved empty -> hidden (never refilled).
//
// pages/contact keys owned here:
//   CONTACT_TEXT  section labels, headings, and the contact form's visible
//                 labels, placeholders, button text and response note.
//   CLOSING_LINK  { label, url } of the link after CLOSING_LINE.
// The form's validation, error and success messages, its submission and
// routing (CONTACT_REASONS), and the public email stay in code.

import { isPlainObject, isSafeLink, resolvePageText, resolveTextField, validatePageText } from './cmsPageText.mjs';

export const CONTACT_TEXT_DEFAULTS = Object.freeze({
  // "Send a Message" card
  formEyebrow: 'Send a Message',
  formHeading: 'Write to our team',
  formIntro: 'Choose a topic below so your message reaches the right coordinator right away.',
  // Contact form (visible labels only)
  nameLabel: 'Name',
  namePlaceholder: 'Your full name',
  emailLabel: 'Email ID',
  emailPlaceholder: 'you@example.com',
  phoneLabel: 'Phone number',
  phonePlaceholder: '+91 98765 43210',
  contactMethodNote: 'Please share at least one way to reach you: an email address or a phone number.',
  reasonLabel: 'Reason for contact',
  reasonPlaceholder: 'Select a reason…',
  messageLabel: 'Message',
  messagePlaceholder: 'How can we help?',
  submitLabel: 'Send Message',
  responseNote: 'We typically respond within 2 business days.',
  // Map card
  mapTitle: 'Working Office Location',
  mapSubtitle: 'Nagarabhavi · Bengaluru',
  mapButtonLabel: 'Open in Maps',
  // "Contact details" card
  channelsEyebrow: 'Direct Channels',
  channelsHeading: 'Contact details',
  channelEmailLabel: 'Email',
  channelPhoneLabel: 'Call / SMS / WhatsApp',
  // "Offices & Community" card
  officesHeading: 'Offices & Community',
  registeredOfficeLabel: 'Registered Office',
  workingOfficeLabel: 'Working Office',
  mapLinkLabel: 'View on Google Maps',
  followUsLabel: 'Follow us',
});

// Grouped as they appear on the page. Form field labels, the reason
// placeholder option and the submit button are required (accessibility and
// a usable form); everything else is optional and hidden when empty.
export const CONTACT_TEXT_GROUPS = Object.freeze([
  {
    title: '"Send a Message" card',
    fields: [
      { key: 'formEyebrow', label: 'Eyebrow label', maxLength: 60 },
      { key: 'formHeading', label: 'Heading', maxLength: 120 },
      { key: 'formIntro', label: 'Introduction', multiline: true, maxLength: 300 },
    ],
  },
  {
    title: 'Contact form',
    note: 'Only the visible wording can be changed. The message label, placeholder and send button apply to general enquiries; the Careers / Job Application wording and fields stay fixed. Validation, error and confirmation messages, the topics list (Contact reasons tab) and where messages are sent stay fixed.',
    fields: [
      { key: 'nameLabel', label: 'Name field label', required: true, maxLength: 60 },
      { key: 'namePlaceholder', label: 'Name field placeholder', maxLength: 80 },
      { key: 'emailLabel', label: 'Email field label', required: true, maxLength: 60 },
      { key: 'emailPlaceholder', label: 'Email field placeholder', maxLength: 80 },
      { key: 'phoneLabel', label: 'Phone field label', required: true, maxLength: 60 },
      { key: 'phonePlaceholder', label: 'Phone field placeholder', maxLength: 80 },
      { key: 'contactMethodNote', label: 'Note about email or phone', maxLength: 200, hint: 'Shown beside the phone field. At least one of email or phone is always required.' },
      { key: 'reasonLabel', label: 'Topic field label', required: true, maxLength: 60 },
      { key: 'reasonPlaceholder', label: 'Topic field prompt (first, unselectable option)', required: true, maxLength: 80 },
      { key: 'messageLabel', label: 'Message field label', required: true, maxLength: 60 },
      { key: 'messagePlaceholder', label: 'Message field placeholder', maxLength: 120 },
      { key: 'submitLabel', label: 'Send button label', required: true, maxLength: 40 },
      { key: 'responseNote', label: 'Note under the button', maxLength: 200 },
    ],
  },
  {
    title: 'Map card',
    fields: [
      { key: 'mapTitle', label: 'Title', maxLength: 80 },
      { key: 'mapSubtitle', label: 'Subtitle', maxLength: 80 },
      { key: 'mapButtonLabel', label: '"Open in Maps" button label', maxLength: 40, hint: 'Opens the "View on Google Maps" link from the Address & map tab.' },
    ],
  },
  {
    title: '"Contact details" card',
    fields: [
      { key: 'channelsEyebrow', label: 'Eyebrow label', maxLength: 60 },
      { key: 'channelsHeading', label: 'Heading', maxLength: 80 },
      { key: 'channelEmailLabel', label: 'Label above the email address', maxLength: 60 },
      { key: 'channelPhoneLabel', label: 'Label above the phone number', maxLength: 60 },
    ],
  },
  {
    title: '"Offices & Community" card',
    fields: [
      { key: 'officesHeading', label: 'Heading', maxLength: 80 },
      { key: 'registeredOfficeLabel', label: 'Registered office label', maxLength: 60 },
      { key: 'workingOfficeLabel', label: 'Working office label', maxLength: 60 },
      { key: 'mapLinkLabel', label: '"View on Google Maps" link label', maxLength: 40, hint: 'Empty hides the link.' },
      { key: 'followUsLabel', label: '"Follow us" label', maxLength: 40, hint: 'The social icons come from Settings and stay.' },
    ],
  },
]);

export const CONTACT_TEXT_FIELDS = Object.freeze(CONTACT_TEXT_GROUPS.flatMap((g) => g.fields));
const REQUIRED_KEYS = CONTACT_TEXT_FIELDS.filter((f) => f.required).map((f) => f.key);

// Everything the public page needs. Required form labels can never be saved
// empty (validation); should malformed data ever reach the page anyway, the
// built-in label is used so the form never has an unlabelled field.
export function resolveContactText(stored) {
  const text = resolvePageText(stored, CONTACT_TEXT_DEFAULTS);
  for (const key of REQUIRED_KEYS) if (!text[key]) text[key] = CONTACT_TEXT_DEFAULTS[key];
  return text;
}

export const CLOSING_LINK_DEFAULTS = Object.freeze({ label: 'sanskritfromhome.org', url: 'https://sanskritfromhome.org' });

export const CLOSING_LINK_FIELDS = Object.freeze([
  { key: 'label', label: 'Link text', maxLength: 80 },
  { key: 'url', label: 'Link address', maxLength: 300, placeholder: 'https://… (empty = no link)' },
]);

// { label, url } or null when the link is hidden (either part empty, or an
// unsafe address).
export function resolveClosingLink(stored) {
  const label = resolveTextField(stored, 'label', CLOSING_LINK_DEFAULTS.label);
  const url = resolveTextField(stored, 'url', CLOSING_LINK_DEFAULTS.url);
  if (!label || !url || !isSafeLink(url)) return null;
  return { label, url, external: /^https:\/\//i.test(url) };
}

// Text of the existing top-level CLOSING_LINE setting;
// an empty line (with an empty link) hides the closing paragraph.
export const optionalText = (value) => (typeof value === 'string' ? value.trim() : '');

// The closing paragraph: null when both the line and the link are empty.
export function resolveClosing(closingLine, storedLink) {
  const text = optionalText(closingLine);
  const link = resolveClosingLink(storedLink);
  return text || link ? { text, link } : null;
}

export function validateContactPage(data) {
  if (!isPlainObject(data)) return null;
  const textErr = validatePageText(data.CONTACT_TEXT, CONTACT_TEXT_FIELDS, 'Page text');
  if (textErr) return textErr;
  const linkErr = validatePageText(data.CLOSING_LINK, CLOSING_LINK_FIELDS, 'Closing link');
  if (linkErr) return linkErr;
  if (isPlainObject(data.CLOSING_LINK) && typeof data.CLOSING_LINK.url === 'string' && !isSafeLink(data.CLOSING_LINK.url)) {
    return 'Closing link: the link address must start with https:// (or / for a page on this website).';
  }
  return null;
}
