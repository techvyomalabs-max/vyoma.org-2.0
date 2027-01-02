// Optional, CMS-managed subtitles for Reach at scale, What we invest and
// What we've built on the Impact page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_SECTION_SUBTITLES,
  MAX_SUBTITLE_LENGTH,
  SUBTITLE_SECTIONS,
  resolveSectionSubtitle,
  setSectionSubtitle,
  subtitleFieldValue,
  validateSectionSubtitles,
} from './impactSectionSubtitles.mjs';

const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

test('never saved: every section keeps its original subtitle (no change on deploy)', () => {
  assert.equal(resolveSectionSubtitle(undefined, 'IMPACT'), 'Learners, touch-prints, and global digital footprint');
  assert.equal(resolveSectionSubtitle(undefined, 'INPUT'), 'Dedicated scholars, staff hours, and community efforts');
  assert.equal(resolveSectionSubtitle(undefined, 'OUTPUT'), 'Courses, research publications, and open Sanskrit resources');
  assert.equal(resolveSectionSubtitle({ INPUT: '' }, 'IMPACT'), DEFAULT_SECTION_SUBTITLES.IMPACT, 'other sections untouched');
});

test('empty or whitespace-only subtitle hides it; text is shown as entered (trimmed)', () => {
  assert.equal(resolveSectionSubtitle({ IMPACT: '' }, 'IMPACT'), '');
  assert.equal(resolveSectionSubtitle({ IMPACT: '   ' }, 'IMPACT'), '');
  assert.equal(resolveSectionSubtitle({ IMPACT: '  Reach 22,300,396+ learners  ' }, 'IMPACT'), 'Reach 22,300,396+ learners');
});

test('malformed stored values fall back to the original text instead of breaking the page', () => {
  assert.equal(resolveSectionSubtitle({ IMPACT: null }, 'IMPACT'), DEFAULT_SECTION_SUBTITLES.IMPACT);
  assert.equal(resolveSectionSubtitle('oops', 'OUTPUT'), DEFAULT_SECTION_SUBTITLES.OUTPUT);
  assert.equal(resolveSectionSubtitle([], 'INPUT'), DEFAULT_SECTION_SUBTITLES.INPUT);
});

test('admin field shows the live text, and an edit writes all three sections explicitly', () => {
  assert.equal(subtitleFieldValue(undefined, 'IMPACT'), DEFAULT_SECTION_SUBTITLES.IMPACT);
  const cleared = setSectionSubtitle(undefined, 'IMPACT', '');
  assert.deepEqual(cleared, { IMPACT: '', INPUT: DEFAULT_SECTION_SUBTITLES.INPUT, OUTPUT: DEFAULT_SECTION_SUBTITLES.OUTPUT });
  assert.equal(subtitleFieldValue(cleared, 'IMPACT'), '');
  const edited = setSectionSubtitle(cleared, 'OUTPUT', 'New text');
  assert.deepEqual(edited, { IMPACT: '', INPUT: DEFAULT_SECTION_SUBTITLES.INPUT, OUTPUT: 'New text' });
  assert.deepEqual(Object.keys(edited).sort(), [...SUBTITLE_SECTIONS].sort());
});

test('validation', () => {
  assert.equal(validateSectionSubtitles({}), null);
  assert.equal(validateSectionSubtitles({ SECTION_SUBTITLES: { IMPACT: '' } }), null);
  assert.equal(validateSectionSubtitles({ SECTION_SUBTITLES: { IMPACT: 'x'.repeat(MAX_SUBTITLE_LENGTH) } }), null);
  assert.match(validateSectionSubtitles({ SECTION_SUBTITLES: { IMPACT: 'x'.repeat(MAX_SUBTITLE_LENGTH + 1) } }), /at most 200/);
  assert.match(validateSectionSubtitles({ SECTION_SUBTITLES: { INPUT: 5 } }), /invalid/);
  assert.match(validateSectionSubtitles({ SECTION_SUBTITLES: 'text' }), /invalid/);
});

test('public Impact page reads all three subtitles from the CMS and renders none when empty', () => {
  const page = read('../app/(public)/impact/page.js');
  for (const section of SUBTITLE_SECTIONS) assert.ok(page.includes(`resolveSectionSubtitle(SECTION_SUBTITLES, '${section}')`), section);
  for (const text of Object.values(DEFAULT_SECTION_SUBTITLES)) assert.ok(!page.includes(text), `no hardcoded "${text}"`);
  assert.match(page, /\{subtitle && <p /, 'subtitle element is omitted entirely when empty');
  // Phase 1 (IM-02): headings come from SECTION_HEADINGS; defaults unchanged in lib/impactPageText.mjs.
  assert.ok(page.includes('resolveSectionHeading(SECTION_HEADINGS, s.key)'), 'headings read from the CMS');
  const defaults = read('impactPageText.mjs');
  assert.ok(defaults.includes("title: 'Reach at scale'") && defaults.includes("title: 'What we dedicate'") && defaults.includes(`title: "What we've built"`), 'default headings unchanged');
});

test('admin Impact editor: subtitle field on the three metric tabs, validated on save and publish', () => {
  const admin = read('../app/admin/content/impact/page.js');
  assert.ok(admin.includes("Form: ReachAtScaleForm") && admin.includes("Form: WhatWeDedicateForm") && admin.includes("Form: WhatWeBuiltForm"));
  assert.ok(admin.includes("metricsWithSubtitle('IMPACT', 'Transformed Individuals')") && admin.includes('<SectionSubtitleField section="INPUT"') && admin.includes("metricsWithSubtitle('OUTPUT', 'Courses')"));
  assert.ok(admin.includes('validate={validateImpactPage}') && /validateSectionSubtitles\(data\) \|\| validateImpactOverview\(data, baseline\)/.test(admin));
  const field = read('../components/admin/cms/impact/SectionSubtitleField.jsx');
  assert.ok(field.includes("onSectionChange('SECTION_SUBTITLES'"));
  assert.ok(field.includes('Leave empty to hide it.'));
});
