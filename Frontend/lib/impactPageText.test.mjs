import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SECTION_HEADINGS,
  IMPACT_PAGE_TEXT_DEFAULTS,
  resolveImpactPageText,
  resolveSectionHeading,
  sectionHeadingFieldValue,
  setSectionHeadingField,
  validateImpactPageText,
  validateSectionHeadings,
} from './impactPageText.mjs';
import { resolveImpactOverview, validateImpactOverview, mergeOverviewConfig } from './impactOverview.mjs';
import { resolveCtaStrip } from './ctaStrips.mjs';

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const NEW_HEADING = 'Our Commitment in Action';

test('never saved: the page header and section headings are exactly today\'s text', () => {
  assert.deepEqual(resolveImpactPageText(undefined), {
    eyebrow: 'Impact',
    heading: 'Measurable impact, timeless roots.',
    intro: 'Open reporting on the people and hours we dedicate, what we build, and the lives transformed across Sanskrit and IKS.',
    donateLabel: 'Support this work',
    exploreLabel: 'Explore metrics',
  });
  assert.deepEqual(resolveSectionHeading(undefined, 'IMPACT'), { eyebrow: 'Impact', title: 'Reach at scale' });
  assert.deepEqual(resolveSectionHeading(undefined, 'INPUT'), { eyebrow: 'Input', title: 'What we dedicate' });
  assert.deepEqual(resolveSectionHeading(undefined, 'EVENTS'), { eyebrow: 'Events / Talks', title: 'Events / Talks' });
  assert.deepEqual(resolveSectionHeading({}, 'OUTPUT'), { eyebrow: 'Output Achieved', title: "What we've built" });
});

test('defaults equal the headings PR #117 hardcoded on /impact (origin/main)', () => {
  // Wording from origin/main 6dca5ab app/(public)/impact/page.js.
  assert.deepEqual(DEFAULT_SECTION_HEADINGS, {
    IMPACT: { eyebrow: 'Impact', title: 'Reach at scale' },
    INPUT: { eyebrow: 'Input', title: 'What we dedicate' },
    EVENTS: { eyebrow: 'Events / Talks', title: 'Events / Talks' },
    OUTPUT: { eyebrow: 'Output Achieved', title: "What we've built" },
  });
});

test('Events / Talks heading is editable and validated', () => {
  const stored = setSectionHeadingField(undefined, 'EVENTS', 'title', 'Talks & events');
  assert.equal(resolveSectionHeading(stored, 'EVENTS').title, 'Talks & events');
  assert.deepEqual(resolveSectionHeading(stored, 'INPUT'), DEFAULT_SECTION_HEADINGS.INPUT);
  assert.match(validateSectionHeadings(setSectionHeadingField(undefined, 'EVENTS', 'title', '')), /"What we dedicate" tab, Events \/ Talks: "Section heading" is required/);
});

test('saved empty optional header fields are hidden and stay hidden', () => {
  const r = resolveImpactPageText({ ...IMPACT_PAGE_TEXT_DEFAULTS, eyebrow: '', intro: '  ', donateLabel: '', exploreLabel: '' });
  assert.equal(r.eyebrow, '');
  assert.equal(r.intro, '');
  assert.equal(r.donateLabel, '');
  assert.equal(r.exploreLabel, '');
  assert.equal(r.heading, IMPACT_PAGE_TEXT_DEFAULTS.heading);
  assert.match(validateImpactPageText({ IMPACT_PAGE_TEXT: { heading: ' ' } }), /"Page heading" is required/);
  assert.equal(validateImpactPageText({ IMPACT_PAGE_TEXT: { eyebrow: '', intro: '' } }), null);
});

test('"What we dedicate" can be renamed purely through the SECTION_HEADINGS setting', () => {
  const stored = setSectionHeadingField(undefined, 'INPUT', 'title', NEW_HEADING);
  assert.deepEqual(resolveSectionHeading(stored, 'INPUT'), { eyebrow: 'Input', title: NEW_HEADING });
  // Every section was written explicitly; the others are unchanged.
  assert.deepEqual(resolveSectionHeading(stored, 'IMPACT'), DEFAULT_SECTION_HEADINGS.IMPACT);
  assert.deepEqual(resolveSectionHeading(stored, 'OUTPUT'), DEFAULT_SECTION_HEADINGS.OUTPUT);
  assert.equal(sectionHeadingFieldValue(stored, 'INPUT', 'title'), NEW_HEADING);
  assert.equal(validateSectionHeadings(stored), null);
  // Survives a JSON round trip (publish + reload).
  assert.deepEqual(resolveSectionHeading(JSON.parse(JSON.stringify(stored)), 'INPUT').title, NEW_HEADING);
});

test('no hardcoded "Our Commitment in Action" anywhere in source', () => {
  for (const rel of ['app/(public)/impact/page.js', 'app/admin/content/impact/page.js', 'lib/impactPageText.mjs', 'components/admin/cms/impact/SectionHeadingFields.jsx']) {
    assert.ok(!read(rel).includes(NEW_HEADING), rel);
  }
});

test('section heading is required; eyebrow optional and hidden when empty', () => {
  const stored = setSectionHeadingField(undefined, 'OUTPUT', 'eyebrow', '');
  assert.equal(resolveSectionHeading(stored, 'OUTPUT').eyebrow, '');
  assert.equal(validateSectionHeadings(stored), null);
  assert.match(validateSectionHeadings(setSectionHeadingField(undefined, 'INPUT', 'title', '  ')), /"Section heading" is required/);
  assert.match(validateSectionHeadings('bad'), /invalid/);
  assert.match(validateImpactPageText({ SECTION_HEADINGS: { IMPACT: { title: 5 } } }), /must be text/);
});

test('metric sections keep main\'s structure: always rendered, Events / Talks only with metrics, anchor on Reach at scale', () => {
  const src = read('app/(public)/impact/page.js');
  assert.match(src, /METRIC_SECTIONS\.filter\(\(s\) => s\.key !== 'EVENTS' \|\| formattedEvents\.length > 0\)/);
  assert.match(src, /id=\{s\.key === 'IMPACT' \? BREAKDOWN_ANCHOR : undefined\}/);
  assert.match(src, /const showExplore = Boolean\(text\.exploreLabel\);/);
  assert.ok(!src.includes('visibleMetrics'));
});

test('Impact Overview: visible switch and an intentionally empty heading', () => {
  assert.equal(mergeOverviewConfig(undefined).visible, true);
  assert.equal(resolveImpactOverview({}).heading, 'The people & work behind Vyoma');
  assert.equal(resolveImpactOverview({ IMPACT_OVERVIEW: { heading: '' } }).heading, '');
  assert.equal(resolveImpactOverview({ IMPACT_OVERVIEW: { visible: false } }).visible, false);
  // Hidden widget: validated exactly as when shown (main's behaviour); the switch type is checked.
  assert.match(validateImpactOverview({ INPUT: [], IMPACT: [], IMPACT_OVERVIEW: { visible: false } }), /could not find/);
  assert.match(validateImpactOverview({ INPUT: [], IMPACT: [], IMPACT_OVERVIEW: { visible: 'no' } }), /"Show" must be on or off/);
  assert.match(validateImpactOverview({ INPUT: [], IMPACT: [], IMPACT_OVERVIEW: { visible: true } }), /could not find/);
  assert.equal(mergeOverviewConfig({ visible: false }).visible, false);
});

test('KpiDashboard hides when switched off and omits an empty heading element', () => {
  const src = read('components/sections/impact/KpiDashboard.jsx');
  assert.match(src, /if \(!metrics\.visible\) return null;/);
  assert.match(src, /\{heading && <div className="mb-4 font-display/);
});

test('public Impact page is wired to the CMS settings', () => {
  const src = read('app/(public)/impact/page.js');
  assert.match(src, /resolveImpactPageText\(IMPACT_PAGE_TEXT\)/);
  assert.match(src, /resolveSectionHeading\(SECTION_HEADINGS, s\.key\)/);
  assert.match(src, /<CmsCtaStrip strips=\{CTA_STRIPS\} type="pages\/impact" stripId="csr" \/>/);
  assert.match(src, /href=\{`#\$\{BREAKDOWN_ANCHOR\}`\}/);
  assert.match(src, /\{title && <h2 /);
  assert.match(src, /\{eyebrow && \(/);
  // PR #117: label normalisation, Events / Talks split and OUTPUT background rule kept.
  assert.match(src, /splitInputAndEvents\(toActiveContentArray\(INPUT\)\)/);
  assert.match(src, /formatImpactMetricItems\(toActiveContentArray\(OUTPUT\)\)/);
  assert.match(src, /\{ key: 'EVENTS', bg: 'bg-sky-mist', accent: 'blue' \}/);
  assert.match(src, /s\.key === 'OUTPUT' && showsEvents \? 'bg-white' : s\.bg/);
  assert.match(src, /<KpiDashboard input=\{INPUT\} impact=\{IMPACT\}/);
  for (const text of ['Output Achieved', 'Events / Talks"', 'Reach at scale"']) assert.ok(!src.includes(text), text);
  for (const text of ['Measurable impact, timeless roots.', 'Explore metrics', 'Get CSR details', 'See these numbers grow']) assert.ok(!src.includes(text), text);
  // Default CTA strip = today's text.
  assert.deepEqual(resolveCtaStrip(undefined, 'pages/impact', 'csr'), {
    badge: 'For Corporates & CSR Partners',
    heading: 'See these numbers grow with your support',
    subtext: '',
    actions: [{ id: 'csr', kind: 'contact', label: 'Get CSR details', subject: 'CSR partnership' }],
  });
});

test('admin Impact editor: page header tab, CTA tab, section heading fields, composed validation', () => {
  const src = read('app/admin/content/impact/page.js');
  assert.match(src, /key: 'IMPACT_PAGE_TEXT'/);
  assert.match(src, /key: 'CTA_STRIPS'/);
  assert.match(src, /<SectionHeadingFields section=\{section\}/);
  assert.match(src, /<SectionHeadingFields section="EVENTS"/);
  assert.match(src, /validateImpactPageText\(data\) \|\|/);
  assert.match(src, /validateCtaStrips\(data\?\.CTA_STRIPS, TYPE\)/);
  const field = read('components/admin/cms/impact/SectionHeadingFields.jsx');
  assert.match(field, /onSectionChange\('SECTION_HEADINGS'/);
});
