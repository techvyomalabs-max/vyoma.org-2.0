// CMS-managed call-to-action strips (Phase 1).
//
// Each content type stores CTA_STRIPS = { <stripId>: { visible, badge, heading,
// subtext, buttons: { <actionId>: label } } }. One strip setting can be used by
// several pages that show identical text (no duplicate data sources).
// Button ACTIONS (donate / contact + routing subject / volunteer apply) are
// fixed here in code: only their labels are editable, and an empty label hides
// that button. Contact subjects route enquiries and are never editable.
//
// Missing setting/field -> the current text below. Saved empty -> hidden.
// The strip is hidden when visible === false, or when every text and every
// button label is empty.

import { isPlainObject, resolveTextField, validatePageText } from './cmsPageText.mjs';

const ABOUT_SUPPORT = {
  badge: 'Support our mission',
  heading: 'Help keep Sanskrit alive for the next generation.',
  subtext: 'Your support brings free, authentic Sanskrit learning to people who could never otherwise access it.',
};
const DONATE = (label = 'Donate') => ({ id: 'donate', kind: 'donate', label });
const CONTACT = (id, label, subject) => ({ id, kind: 'contact', label, ...(subject ? { subject } : {}) });

// type -> stripId -> definition. Exactly the 23 in-scope strips (14 settings).
export const CTA_STRIP_DEFINITIONS = Object.freeze({
  'pages/about': {
    support: {
      title: 'Support our mission',
      usedOn: ['/about', '/about/our-story', '/people/leadership', '/people/core-team'],
      defaults: ABOUT_SUPPORT,
      actions: [DONATE(), CONTACT('partner', 'Partner with us', 'Institutional partnership')],
    },
    patrons: {
      title: 'Patrons',
      usedOn: ['/about/patrons'],
      defaults: { badge: '', heading: 'Join our circle of patrons.', subtext: 'Your support keeps Sanskrit free and accessible for the next generation.' },
      actions: [DONATE(), CONTACT('partner', 'Partner with us', 'Institutional partnership')],
    },
    roadmap: {
      title: 'Roadmap',
      usedOn: ['/about/roadmap'],
      defaults: { badge: 'Build the future with us', heading: 'Help us bring the Vyoma Global Virtual University to life.', subtext: '' },
      actions: [DONATE(), CONTACT('partner', 'Partner with us', 'Institutional partnership')],
    },
  },
  'pages/credibility': {
    partner: {
      title: 'Evaluating Vyoma as a partner',
      usedOn: [
        '/credibility',
        '/credibility/annual-reports',
        '/credibility/awards-recognition',
        '/credibility/collaterals',
        '/credibility/compliances-registrations',
        '/credibility/social-impact-report',
      ],
      defaults: {
        badge: '',
        heading: 'Evaluating Vyoma as a partner?',
        subtext: 'Our team can walk you through our governance, reports, and registrations, or share anything you need for due diligence.',
      },
      actions: [CONTACT('contact', 'Contact our team')],
    },
  },
  'pages/faq': {
    faq: {
      title: 'Still have questions',
      usedOn: ['/faq'],
      defaults: { badge: 'Still have questions?', heading: "We're happy to help.", subtext: '' },
      actions: [CONTACT('contact', 'Contact us')],
    },
  },
  'pages/impact': {
    csr: {
      title: 'Corporates & CSR partners',
      usedOn: ['/impact'],
      defaults: { badge: 'For Corporates & CSR Partners', heading: 'See these numbers grow with your support', subtext: '' },
      actions: [CONTACT('csr', 'Get CSR details', 'CSR partnership')],
    },
  },
  'pages/join-us': {
    landing: {
      title: 'Join Us',
      usedOn: ['/join-us'],
      defaults: { badge: 'Careers, Internships & Volunteering', heading: 'Want to be part of this?', subtext: '' },
      actions: [CONTACT('contact', 'Get in touch')],
    },
    careers: {
      title: 'Careers',
      usedOn: ['/join-us/careers'],
      defaults: { badge: 'Careers', heading: 'Stay in touch.', subtext: "Not the right role today? Send an open application and we'll keep you in mind." },
      actions: [CONTACT('apply', 'Send an open application', 'Careers')],
    },
    corpusFund: {
      title: 'Corpus Fund',
      usedOn: ['/join-us/corpus-fund'],
      defaults: { badge: 'Corpus Fund', heading: 'Questions about endowment giving?', subtext: '' },
      actions: [CONTACT('contact', 'Get in touch', 'Corpus fund')],
    },
    csrProjects: {
      title: 'CSR Projects',
      usedOn: ['/join-us/csr-projects'],
      defaults: { badge: 'CSR Support', heading: 'Have a specific CSR initiative in mind?', subtext: '' },
      actions: [CONTACT('contact', 'Contact our CSR team', 'CSR enquiry')],
    },
    internship: {
      title: 'Internship',
      usedOn: ['/join-us/internship'],
      defaults: { badge: 'Internship', heading: 'Ready to contribute?', subtext: '' },
      actions: [CONTACT('apply', 'Apply Now', 'Internships')],
    },
    volunteer: {
      title: 'Volunteer',
      usedOn: ['/people/volunteers'],
      defaults: { badge: 'Volunteer', heading: 'Ready to begin your Seva Journey?', subtext: '' },
      // Opens VOLUNTEER_APPLY_URL when set, otherwise the contact form
      // (subject "Volunteering") -- decided by the page, as before.
      actions: [{ id: 'apply', kind: 'volunteerApply', label: 'Become a Volunteer', subject: 'Volunteering' }],
    },
  },
  'pages/our-work': {
    schools: {
      title: 'Schools: institutional & academic partners',
      usedOn: ['/our-work'],
      defaults: { badge: 'Institutional & Academic Partners', heading: 'Interested in collaborating with one of our Schools?', subtext: '' },
      actions: [CONTACT('contact', 'Contact our team', 'Institutional partnership')],
    },
    support: {
      title: 'Support & partnerships',
      usedOn: ['/our-work/all', '/our-work/current'],
      defaults: { badge: 'Support & Partnerships', heading: 'Want to support this work?', subtext: '' },
      actions: [DONATE(), CONTACT('partner', 'Partner with us', 'Institutional partnership')],
    },
  },
});

export const CTA_TEXT_FIELDS = [
  { key: 'badge', label: 'Badge', maxLength: 80 },
  { key: 'heading', label: 'Heading', maxLength: 160 },
  { key: 'subtext', label: 'Supporting text', maxLength: 300 },
];

export function ctaStripDefinition(type, stripId) {
  const def = CTA_STRIP_DEFINITIONS[type]?.[stripId];
  if (!def) throw new Error(`Unknown CTA strip "${stripId}" for ${type}`);
  return def;
}

// What the public page renders. null = render nothing.
export function resolveCtaStrip(storedStrips, type, stripId) {
  const def = ctaStripDefinition(type, stripId);
  const stored = isPlainObject(storedStrips) ? storedStrips[stripId] : undefined;
  if (isPlainObject(stored) && stored.visible === false) return null;
  const text = {};
  for (const f of CTA_TEXT_FIELDS) text[f.key] = resolveTextField(stored, f.key, def.defaults[f.key] ?? '');
  const labels = isPlainObject(stored) ? stored.buttons : undefined;
  const actions = def.actions
    .map((a) => ({ ...a, label: resolveTextField(labels, a.id, a.label) }))
    .filter((a) => a.label);
  if (!text.badge && !text.heading && !text.subtext && actions.length === 0) return null;
  return { ...text, actions };
}

// Admin helpers ---------------------------------------------------------------

export function ctaStripFieldValues(storedStrips, type, stripId) {
  const def = ctaStripDefinition(type, stripId);
  const stored = isPlainObject(storedStrips) ? storedStrips[stripId] : undefined;
  const pick = (obj, key, fallback) => (isPlainObject(obj) && typeof obj[key] === 'string' ? obj[key] : isPlainObject(obj) && obj[key] === null ? '' : fallback);
  return {
    visible: !(isPlainObject(stored) && stored.visible === false),
    text: Object.fromEntries(CTA_TEXT_FIELDS.map((f) => [f.key, pick(stored, f.key, def.defaults[f.key] ?? '')])),
    buttons: Object.fromEntries(def.actions.map((a) => [a.id, pick(isPlainObject(stored) ? stored.buttons : undefined, a.id, a.label)])),
  };
}

// Writes the whole strip explicitly on first edit (same rule as page text).
export function setCtaStrip(storedStrips, type, stripId, change) {
  const def = ctaStripDefinition(type, stripId);
  const current = ctaStripFieldValues(storedStrips, type, stripId);
  const strip = { visible: current.visible, ...current.text, buttons: { ...current.buttons } };
  if ('visible' in change) strip.visible = Boolean(change.visible);
  if (change.text) for (const [k, v] of Object.entries(change.text)) strip[k] = String(v ?? '');
  if (change.buttons) for (const [k, v] of Object.entries(change.buttons)) if (def.actions.some((a) => a.id === k)) strip.buttons[k] = String(v ?? '');
  return { ...(isPlainObject(storedStrips) ? storedStrips : {}), [stripId]: strip };
}

export function validateCtaStrips(storedStrips, type) {
  if (storedStrips === undefined) return null;
  if (!isPlainObject(storedStrips)) return 'Call-to-action strips: the saved settings are invalid.';
  for (const [stripId, stored] of Object.entries(storedStrips)) {
    const def = CTA_STRIP_DEFINITIONS[type]?.[stripId];
    if (!def) continue;
    if (!isPlainObject(stored)) return `Call-to-action strip "${def.title}": the saved settings are invalid.`;
    if ('visible' in stored && typeof stored.visible !== 'boolean') return `Call-to-action strip "${def.title}": "Show" must be on or off.`;
    const err = validatePageText(stored, CTA_TEXT_FIELDS, `Call-to-action strip "${def.title}"`);
    if (err) return err;
    if (stored.buttons !== undefined) {
      const err2 = validatePageText(stored.buttons, def.actions.map((a) => ({ key: a.id, label: `${a.label} button`, maxLength: 60 })), `Call-to-action strip "${def.title}"`);
      if (err2) return err2;
    }
  }
  return null;
}

