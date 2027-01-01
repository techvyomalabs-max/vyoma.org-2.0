import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseMetricNumber, parseTargetCount, parseTargetYear, formatTargetCount, progressPercent, normalizeMetricLabel,
  mergeOverviewConfig, resolveImpactOverview, validateImpactOverview, materializeOverview, generateMetricId,
  DEFAULT_HEADING, DEFAULT_CAPTION,
} from './impactOverview.mjs';

// Exactly the live production pages/impact INPUT/IMPACT (30 Dec 2026), including
// the two figures that used to show 0 ("133+" and the lower-case "e-Learning").
const LIVE = {
  INPUT: [
    { value: '133+', label: 'Dedicated Teachers & Scholars', active: true },
    { value: '77', label: 'Seva Workforce', active: true },
    { value: '208', label: 'Volunteers / Freelancers', active: true },
    { value: '51,292', label: 'Volunteering Hours', active: true },
    { value: '552,640', label: 'e-Learning Man-Hours', active: true },
    { value: '27', label: 'Release Functions', active: true },
    { value: '14', label: 'Sanskrit Camps', active: true },
    { value: '102', label: 'Talks & Lectures', active: true },
    { value: '26', label: 'Workshops', active: true },
  ],
  IMPACT: [
    { value: '136,075', label: 'Transformed Individuals', active: true },
    { value: '22', label: 'Direct Benefited organisation', active: true },
    { value: '22,300,396', label: 'Touch-Prints', active: true },
  ],
};
let n = 0;
const seq = () => `id${(n += 1)}`;

test('parseMetricNumber reads formatted figures and refuses non-numbers (no silent 0)', () => {
  assert.equal(parseMetricNumber('133+'), 133);
  assert.equal(parseMetricNumber('552,640'), 552640);
  assert.equal(parseMetricNumber('22.3M+'), 22300000);
  assert.equal(parseMetricNumber('22,300,396'), 22300396);
  assert.equal(parseMetricNumber('1.2 lakh'), 120000);
  assert.equal(parseMetricNumber('1,00,000'), 100000);
  assert.equal(parseMetricNumber(' 77 '), 77);
  assert.equal(parseMetricNumber(42), 42);
  for (const bad of ['', '  ', 'N/A', '13a', '12.5.1', '5 apples', null, undefined, NaN]) assert.equal(parseMetricNumber(bad), null, String(bad));
});

test('normalizeMetricLabel ignores case, spacing and dash style', () => {
  assert.equal(normalizeMetricLabel('e-Learning  Man-Hours'), normalizeMetricLabel('E–Learning Man-Hours'));
});

test('target count, year, formatting and percentage', () => {
  assert.equal(parseTargetCount('1,000,000'), 1000000);
  assert.equal(parseTargetCount(1000000), 1000000);
  for (const bad of [0, -5, 1.5, '1e6', 'abc', '', null]) assert.equal(parseTargetCount(bad), null, String(bad));
  assert.equal(parseTargetYear(2032), 2032);
  assert.equal(parseTargetYear('2020'), 2020, 'a past (historical) target year stays valid');
  for (const bad of [1800, 2500, 2032.5, '20x2', '']) assert.equal(parseTargetYear(bad), null, String(bad));
  assert.equal(formatTargetCount(1000000), '1 million');
  assert.equal(formatTargetCount(2500000), '2.5 million');
  assert.equal(formatTargetCount(750000), '750,000');
  assert.equal(formatTargetCount(1234567), '1,234,567');
  assert.equal(formatTargetCount(3000000000), '3 billion');
  assert.equal(progressPercent(136075, 1000000), 14);
  assert.equal(progressPercent(1200000, 1000000), 120);
});

test('with no IMPACT_OVERVIEW, the widget reproduces today\'s design and both zero bugs are fixed', () => {
  const r = resolveImpactOverview(LIVE);
  assert.equal(r.heading, DEFAULT_HEADING);
  assert.deepEqual(r.bars.map((b) => [b.label, b.display, b.number]), [
    ['Teachers', '133+', 133],
    ['Seva', '77', 77],
    ['Volunteers', '208', 208],
    ['Workshops', '26', 26],
    ['Camps', '14', 14],
  ]);
  assert.equal(r.progress.display, '136,075');
  assert.equal(r.progress.caption, '14% toward our goal of 1 million by 2032');
  assert.deepEqual(r.stats.map((s) => [s.label, s.display]), [['E-Learning Man-Hours', '552,640'], ['Touch-Prints reached', '22,300,396']]);
  assert.equal(validateImpactOverview(LIVE), null, 'live content is valid as-is');
});

test('materialize links every slot by a stable id and changes nothing else', () => {
  const { overview, sections } = materializeOverview(LIVE, seq);
  assert.equal(overview.bars[0].metricId, sections.INPUT[0].id);
  assert.equal(overview.stats[0].metricId, sections.INPUT[4].id, 'E-Learning linked despite the lower-case label');
  for (const s of ['INPUT', 'IMPACT']) {
    assert.equal(sections[s].length, LIVE[s].length);
    sections[s].forEach((it, i) => assert.deepEqual({ ...it, id: undefined }, { ...LIVE[s][i], id: undefined }));
  }
  assert.equal(sections.INPUT[3].id, undefined, 'unlinked metrics get no id');
  assert.deepEqual(overview.progress, { label: 'Transformed Individuals', section: 'IMPACT', metricId: sections.IMPACT[0].id, targetCount: 1000000, targetYear: 2032, caption: DEFAULT_CAPTION });
});

test('stable references survive renaming and reordering; values stay in INPUT/IMPACT only', () => {
  const { overview, sections } = materializeOverview(LIVE, seq);
  const data = { ...LIVE, ...sections, IMPACT_OVERVIEW: overview };
  const renamedReordered = {
    ...data,
    INPUT: [...data.INPUT].reverse().map((it) => (it.label === 'Dedicated Teachers & Scholars' ? { ...it, label: 'Teachers & Scholars', value: '140+' } : it)),
  };
  const r = resolveImpactOverview(renamedReordered);
  assert.equal(r.bars[0].display, '140+');
  assert.equal(r.bars[0].number, 140);
  assert.equal(validateImpactOverview(renamedReordered), null);
  assert.ok(!JSON.stringify(overview).includes('133+'), 'no value is copied into IMPACT_OVERVIEW');
});

test('deleted linked metric: left out publicly and refused by validation; never re-linked by label', () => {
  const { overview, sections } = materializeOverview(LIVE, seq);
  const data = { ...LIVE, ...sections, IMPACT_OVERVIEW: overview };
  const deleted = { ...data, INPUT: data.INPUT.filter((it) => it.label !== 'Workshops') };
  const r = resolveImpactOverview(deleted);
  assert.equal(r.bars.find((b) => b.slot === 'workshops').ok, false);
  assert.equal(r.bars.filter((b) => b.ok).length, 4);
  assert.match(validateImpactOverview(deleted), /"Workshops" is linked to a metric that no longer exists in "What we dedicate"/);
  // A new metric with the same label is NOT silently adopted.
  const readded = { ...deleted, INPUT: [...deleted.INPUT, { value: '30', label: 'Workshops', active: true }] };
  assert.equal(resolveImpactOverview(readded).bars.find((b) => b.slot === 'workshops').ok, false);
});

test('hidden linked metric stays shown in the overview (same as before)', () => {
  const hidden = { ...LIVE, INPUT: LIVE.INPUT.map((it) => (it.label === 'Seva Workforce' ? { ...it, active: false } : it)) };
  assert.equal(resolveImpactOverview(hidden).bars[1].display, '77');
  assert.equal(validateImpactOverview(hidden), null);
});

test('validation refuses every invalid field with a clear message', () => {
  const { overview, sections } = materializeOverview(LIVE, seq);
  const ok = { ...LIVE, ...sections, IMPACT_OVERVIEW: overview };
  const withOv = (patch) => ({ ...ok, IMPACT_OVERVIEW: { ...overview, ...patch } });
  assert.equal(validateImpactOverview(ok), null);
  // Phase 1 (IM-03): the heading is optional -- saved empty hides it.
  assert.equal(validateImpactOverview(withOv({ heading: ' ' })), null);
  assert.match(validateImpactOverview(withOv({ heading: 'x'.repeat(161) })), /section heading can be at most 160/);
  assert.match(validateImpactOverview(withOv({ bars: overview.bars.map((b, i) => (i === 2 ? { ...b, label: '' } : b)) })), /bar needs a display label/);
  assert.match(validateImpactOverview(withOv({ stats: overview.stats.map((s, i) => (i === 1 ? { ...s, label: '' } : s)) })), /figure card needs a display label/);
  assert.match(validateImpactOverview(withOv({ progress: { ...overview.progress, targetCount: 0 } })), /target count must be a whole number/);
  assert.match(validateImpactOverview(withOv({ progress: { ...overview.progress, targetCount: '1,000,000' } })) ?? 'ok', /ok/);
  assert.match(validateImpactOverview(withOv({ progress: { ...overview.progress, targetYear: '20x2' } })), /target year must be a year/);
  assert.equal(validateImpactOverview(withOv({ progress: { ...overview.progress, targetYear: 2020 } })), null, 'historical year stays valid');
  assert.match(validateImpactOverview(withOv({ progress: { ...overview.progress, caption: 'Our goal' } })), /must include \{percent\}/);
  const badValue = { ...ok, INPUT: ok.INPUT.map((it, i) => (i === 0 ? { ...it, value: 'many' } : it)) };
  assert.match(validateImpactOverview(badValue), /value of "Teachers" \("many"\) is not a number/);
  const dupIds = { ...ok, INPUT: ok.INPUT.map((it, i) => (i === 3 ? { ...it, id: ok.INPUT[0].id } : it)) };
  assert.match(validateImpactOverview(dupIds), /share the reference/);
  assert.match(validateImpactOverview({ ...LIVE, IMPACT_OVERVIEW: 'x' }), /settings are invalid/);
});

test('custom labels, heading, target and caption are rendered; percentage follows the target', () => {
  const { overview, sections } = materializeOverview(LIVE, seq);
  const data = {
    ...LIVE, ...sections,
    IMPACT_OVERVIEW: { ...overview, heading: 'Our people', bars: overview.bars.map((b) => (b.slot === 'camps' ? { ...b, label: 'Sanskrit Camps' } : b)), progress: { ...overview.progress, targetCount: '500,000', targetYear: 2030, caption: '{percent}% of {target} by {year}' } },
  };
  const r = resolveImpactOverview(data);
  assert.equal(r.heading, 'Our people');
  assert.equal(r.bars[4].label, 'Sanskrit Camps');
  assert.equal(r.progress.caption, '27% of 500,000 by 2030');
  assert.equal(r.progress.fraction, 136075 / 500000);
});

test('merge ignores unknown slots and keeps defaults for missing ones', () => {
  const cfg = mergeOverviewConfig({ bars: [{ slot: 'bogus', label: 'X' }, { slot: 'seva', label: 'Seva team' }] });
  assert.deepEqual(cfg.bars.map((b) => b.label), ['Teachers', 'Seva team', 'Volunteers', 'Workshops', 'Camps']);
});

test('generateMetricId avoids collisions and gives up after bounded retries', () => {
  assert.equal(generateMetricId(new Set(['metric-a']), (() => { const q = ['a', 'b']; return () => q.shift(); })()), 'metric-b');
  assert.throws(() => generateMetricId(new Set(['metric-a']), () => 'a'), /unique metric reference/);
});
