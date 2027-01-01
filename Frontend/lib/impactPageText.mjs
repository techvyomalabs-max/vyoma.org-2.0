// CMS-managed text of the Impact page (/impact), Phase 1. The single source of
// the built-in (today's) wording, used by both the public page and the
// Impact admin editor. Rules (lib/cmsPageText.mjs): never saved -> the text
// below; saved text -> shown; saved empty -> hidden (never refilled).
//
// pages/impact keys owned here:
//   IMPACT_PAGE_TEXT  page header: eyebrow, heading, intro, button labels.
//   SECTION_HEADINGS  { IMPACT|INPUT|EVENTS|OUTPUT: { eyebrow, title } } for
//                     the four metric sections. Titles are required (each
//                     section is an <h2> landmark); eyebrows are optional.
//                     EVENTS (Events / Talks) has no list of its own: its
//                     metrics are split out of INPUT (lib/impactMetricsFormat.mjs),
//                     so its heading is edited in the "What we invest" tab.
// Metric values, subtitles (SECTION_SUBTITLES) and the Impact Overview are
// stored elsewhere and unchanged.

import { isPlainObject, pageTextFieldValue, resolvePageText, validatePageText } from './cmsPageText.mjs';

export const IMPACT_PAGE_TEXT_DEFAULTS = Object.freeze({
  eyebrow: 'Impact',
  heading: 'Measurable impact, timeless roots.',
  intro: 'Open reporting on the people and hours we dedicate, what we build, and the lives transformed across Sanskrit and IKS.',
  donateLabel: 'Support this work',
  exploreLabel: 'Explore metrics',
});

export const IMPACT_PAGE_TEXT_FIELDS = Object.freeze([
  { key: 'eyebrow', label: 'Eyebrow label', maxLength: 60 },
  { key: 'heading', label: 'Page heading', required: true, maxLength: 160 },
  { key: 'intro', label: 'Introduction', multiline: true, maxLength: 400 },
  { key: 'donateLabel', label: 'Donate button label', maxLength: 60, hint: 'Opens the donation page. Empty hides the button.' },
  { key: 'exploreLabel', label: '"Explore metrics" button label', maxLength: 60, hint: 'Scrolls to the first metric section. Empty hides the button.' },
]);

export const HEADING_SECTIONS = Object.freeze(['IMPACT', 'INPUT', 'EVENTS', 'OUTPUT']);

export const DEFAULT_SECTION_HEADINGS = Object.freeze({
  IMPACT: Object.freeze({ eyebrow: 'Impact', title: 'Reach at scale' }),
  INPUT: Object.freeze({ eyebrow: 'Input', title: 'What we dedicate' }),
  EVENTS: Object.freeze({ eyebrow: 'Events / Talks', title: 'Events / Talks' }),
  OUTPUT: Object.freeze({ eyebrow: 'Output Achieved', title: "What we've built" }),
});

// The admin tab in which each section's heading is edited (for messages).
const HEADING_TABS = Object.freeze({
  IMPACT: 'Reach at scale',
  INPUT: 'What we dedicate',
  EVENTS: 'What we dedicate',
  OUTPUT: "What we've built",
});

export const SECTION_HEADING_FIELDS = Object.freeze([
  { key: 'eyebrow', label: 'Section eyebrow', maxLength: 60 },
  { key: 'title', label: 'Section heading', required: true, maxLength: 120 },
]);

export function resolveImpactPageText(stored) {
  return resolvePageText(stored, IMPACT_PAGE_TEXT_DEFAULTS);
}

// { eyebrow, title } the public page shows for one metric section.
export function resolveSectionHeading(stored, section) {
  const sub = isPlainObject(stored) ? stored[section] : undefined;
  return resolvePageText(sub, DEFAULT_SECTION_HEADINGS[section] || { eyebrow: '', title: '' });
}

// Admin input value (the live text while never saved).
export function sectionHeadingFieldValue(stored, section, field) {
  const sub = isPlainObject(stored) ? stored[section] : undefined;
  return pageTextFieldValue(sub, field, DEFAULT_SECTION_HEADINGS[section]?.[field] ?? '');
}

// New SECTION_HEADINGS with one field changed. The first edit writes every
// section explicitly so a later code-default change cannot alter published text.
export function setSectionHeadingField(stored, section, field, value) {
  const next = {};
  for (const key of HEADING_SECTIONS) {
    next[key] = {};
    for (const f of SECTION_HEADING_FIELDS) next[key][f.key] = sectionHeadingFieldValue(stored, key, f.key);
  }
  next[section][field] = String(value ?? '');
  return next;
}

export function validateSectionHeadings(stored) {
  if (stored === undefined) return null;
  if (!isPlainObject(stored)) return 'Impact section headings: the saved settings are invalid.';
  for (const section of HEADING_SECTIONS) {
    if (stored[section] === undefined) continue;
    const label = section === 'EVENTS' ? `"${HEADING_TABS[section]}" tab, Events / Talks` : `"${HEADING_TABS[section]}" tab`;
    const err = validatePageText(stored[section], SECTION_HEADING_FIELDS, label);
    if (err) return err;
  }
  return null;
}

// ContentEditorShell validate() for the new Impact settings.
export function validateImpactPageText(data) {
  if (!isPlainObject(data)) return null;
  return validatePageText(data.IMPACT_PAGE_TEXT, IMPACT_PAGE_TEXT_FIELDS, 'Page header') || validateSectionHeadings(data.SECTION_HEADINGS);
}
