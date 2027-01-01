// "The people & work behind Vyoma" overview on /impact (KpiDashboard) and its
// "Impact Overview" admin tab. Pure, JSX-free so it can be unit-tested with
// `node --test` and shared by the public widget and the admin editor.
//
// Single source of truth: every figure lives in the existing pages/impact
// INPUT ("What we invest") and IMPACT ("Reach at scale") metric lists. The
// optional IMPACT_OVERVIEW section stores presentation only -- heading,
// display labels, which metric each slot shows, the target and the caption --
// never a copy of a value.
//
// Stable references: a slot links to a metric by that metric's `id`. Ids are
// assigned only when an editor links or edits a metric in the Impact
// Overview tab (no data migration). Until then -- and whenever
// IMPACT_OVERVIEW is absent -- each slot falls back to its default metric
// label, matched case-, space- and dash-insensitively, which reproduces the
// widget exactly as it was designed.

export const METRIC_SECTIONS = Object.freeze({ INPUT: 'What we dedicate', IMPACT: 'Reach at scale' });

export const DEFAULT_HEADING = 'The people & work behind Vyoma';
export const MAX_HEADING_LENGTH = 160;
export const DEFAULT_CAPTION = '{percent}% toward our goal of {target} by {year}';
export const DEFAULT_TARGET_COUNT = 1000000;
export const DEFAULT_TARGET_YEAR = 2032;
export const MIN_TARGET_YEAR = 1900;
export const MAX_TARGET_YEAR = 2200;

export const BAR_SLOTS = Object.freeze([
  { slot: 'teachers', label: 'Teachers', section: 'INPUT', defaultMetric: 'Dedicated Teachers & Scholars' },
  { slot: 'seva', label: 'Seva', section: 'INPUT', defaultMetric: 'Seva Workforce' },
  { slot: 'volunteers', label: 'Volunteers', section: 'INPUT', defaultMetric: 'Volunteers / Freelancers' },
  { slot: 'workshops', label: 'Workshops', section: 'INPUT', defaultMetric: 'Workshops' },
  { slot: 'camps', label: 'Camps', section: 'INPUT', defaultMetric: 'Sanskrit Camps' },
]);
export const PROGRESS_SLOT = Object.freeze({ slot: 'progress', label: 'Transformed Individuals', section: 'IMPACT', defaultMetric: 'Transformed Individuals' });
export const STAT_SLOTS = Object.freeze([
  { slot: 'eLearningManHours', label: 'E-Learning Man-Hours', section: 'INPUT', defaultMetric: 'E-Learning Man-Hours' },
  { slot: 'touchPrints', label: 'Touch-Prints reached', section: 'IMPACT', defaultMetric: 'Touch-Prints' },
]);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isBlank = (v) => typeof v !== 'string' || v.trim() === '';

// Case-, whitespace- and dash-insensitive label comparison ("e-Learning
// Man-Hours" === "E-Learning Man-Hours").
export function normalizeMetricLabel(label) {
  return String(label ?? '')
    .normalize('NFKC')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const MULTIPLIERS = { k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, m: 1e6, mn: 1e6, million: 1e6, cr: 1e7, crore: 1e7, crores: 1e7, b: 1e9, bn: 1e9, billion: 1e9 };

// Numeric value of a display figure, or null when it is not a number.
// "133+" -> 133, "552,640" -> 552640, "22.3M+" -> 22300000, "1.2 lakh" -> 120000.
// The display text itself is never changed -- this is only for bar heights
// and the progress percentage.
export function parseMetricNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const text = raw.trim().replace(/^[~≈]\s*/, '').replace(/\+$/, '').trim();
  const m = /^(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?\s*([a-z]+)?$/i.exec(text);
  if (!m) return null;
  const base = Number(`${m[1].replace(/,/g, '')}${m[2] || ''}`);
  if (!Number.isFinite(base)) return null;
  if (!m[3]) return base;
  const factor = MULTIPLIERS[m[3].toLowerCase()];
  return factor ? Math.round(base * factor) : null;
}

// Target count as a positive whole number, or null. Accepts 1000000,
// "1000000" and "1,000,000".
export function parseTargetCount(raw) {
  if (typeof raw === 'number') return Number.isInteger(raw) && raw > 0 ? raw : null;
  if (typeof raw !== 'string' || !/^\s*\d{1,3}(,\d{3})*\s*$|^\s*\d+\s*$/.test(raw)) return null;
  const n = Number(raw.replace(/[,\s]/g, ''));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Any plausible year is valid, including one already in the past, so an
// existing historical target can always be re-saved unchanged.
export function parseTargetYear(raw) {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*\d{4}\s*$/.test(raw) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= MIN_TARGET_YEAR && n <= MAX_TARGET_YEAR ? n : null;
}

const trimNumber = (n) => String(Number(n.toFixed(2)));

// 1000000 -> "1 million", 2500000 -> "2.5 million", 750000 -> "750,000".
export function formatTargetCount(count) {
  if (count >= 1e9 && Number.isInteger((count / 1e9) * 100)) return `${trimNumber(count / 1e9)} billion`;
  if (count >= 1e6 && Number.isInteger((count / 1e6) * 100)) return `${trimNumber(count / 1e6)} million`;
  return count.toLocaleString('en-US');
}

export function progressPercent(current, target) {
  if (!(current >= 0) || !(target > 0)) return null;
  return Math.round((current / target) * 100);
}

export function renderCaption(template, { percent, target, year }) {
  return String(template)
    .replace(/\{percent\}/g, String(percent))
    .replace(/\{target\}/g, formatTargetCount(target))
    .replace(/\{year\}/g, String(year));
}

// IMPACT_OVERVIEW merged over the defaults, slot by slot (unknown slots in
// stored data are ignored; missing ones get their defaults).
export function mergeOverviewConfig(stored) {
  const s = isObject(stored) ? stored : {};
  const bySlot = (list) => new Map((Array.isArray(list) ? list : []).filter(isObject).map((e) => [e.slot, e]));
  const mergeSlot = (def, entry) => ({
    slot: def.slot,
    label: typeof entry?.label === 'string' ? entry.label : def.label,
    section: entry?.section in METRIC_SECTIONS ? entry.section : def.section,
    metricId: typeof entry?.metricId === 'string' && entry.metricId ? entry.metricId : null,
    defaultMetric: def.defaultMetric,
  });
  const bars = bySlot(s.bars);
  const stats = bySlot(s.stats);
  const p = isObject(s.progress) ? s.progress : {};
  return {
    // Missing -> shown; only an explicit false hides the whole widget.
    visible: s.visible !== false,
    heading: typeof s.heading === 'string' ? s.heading : DEFAULT_HEADING,
    bars: BAR_SLOTS.map((def) => mergeSlot(def, bars.get(def.slot))),
    progress: {
      ...mergeSlot(PROGRESS_SLOT, p),
      targetCount: p.targetCount ?? DEFAULT_TARGET_COUNT,
      targetYear: p.targetYear ?? DEFAULT_TARGET_YEAR,
      caption: typeof p.caption === 'string' ? p.caption : DEFAULT_CAPTION,
    },
    stats: STAT_SLOTS.map((def) => mergeSlot(def, stats.get(def.slot))),
  };
}

// The metric a slot points at: { section, index, item } or null.
// - linked by id: only that id counts (a deleted metric is reported missing,
//   never silently swapped for another one with a similar label);
// - not yet linked: the slot's default label, matched loosely.
export function findLinkedMetric(data, slot) {
  const items = Array.isArray(data?.[slot.section]) ? data[slot.section] : [];
  if (slot.metricId) {
    const index = items.findIndex((it) => isObject(it) && it.id === slot.metricId);
    return index >= 0 ? { section: slot.section, index, item: items[index] } : null;
  }
  const wanted = normalizeMetricLabel(slot.defaultMetric);
  const index = items.findIndex((it) => isObject(it) && normalizeMetricLabel(it.label) === wanted);
  return index >= 0 ? { section: slot.section, index, item: items[index] } : null;
}

function resolveSlot(data, slot) {
  const linked = findLinkedMetric(data, slot);
  if (!linked) return { slot: slot.slot, label: slot.label, ok: false, reason: 'missing' };
  const display = typeof linked.item.value === 'string' ? linked.item.value.trim() : linked.item.value == null ? '' : String(linked.item.value);
  const number = parseMetricNumber(display);
  if (number === null) return { slot: slot.slot, label: slot.label, ok: false, reason: 'not-a-number', display };
  return { slot: slot.slot, label: slot.label, ok: true, display, number };
}

// What the public widget renders. Anything that cannot be resolved is left
// out (ok: false), never shown as a made-up 0.
export function resolveImpactOverview(data) {
  const cfg = mergeOverviewConfig(data?.IMPACT_OVERVIEW);
  const bars = cfg.bars.map((s) => resolveSlot(data, s));
  const stats = cfg.stats.map((s) => resolveSlot(data, s));
  const p = resolveSlot(data, cfg.progress);
  const target = parseTargetCount(cfg.progress.targetCount);
  const year = parseTargetYear(cfg.progress.targetYear);
  let progress = { ok: false };
  if (p.ok && target && year) {
    const percent = progressPercent(p.number, target);
    progress = {
      ok: true,
      display: p.display,
      percent,
      fraction: Math.min(1, Math.max(0, p.number / target)),
      caption: renderCaption(cfg.progress.caption, { percent, target, year }),
    };
  }
  // Never saved -> DEFAULT_HEADING (see mergeOverviewConfig); saved empty ->
  // '' (only the heading is hidden, the rest of the widget stays).
  return { visible: cfg.visible, heading: cfg.heading.trim(), bars, progress, stats };
}

// --- Validation (ContentEditorShell `validate(data)` contract) -------------

const slotName = (slot) => `"${(slot.label || '').trim() || slot.slot}"`;

function validateSlot(data, slot, what) {
  if (isBlank(slot.label)) return `Impact Overview: the ${what} needs a display label.`;
  const r = resolveSlot(data, slot);
  if (r.ok) return null;
  if (r.reason === 'missing') {
    return slot.metricId
      ? `Impact Overview: ${slotName(slot)} is linked to a metric that no longer exists in "${METRIC_SECTIONS[slot.section]}". Choose its metric again in the Impact Overview tab.`
      : `Impact Overview: ${slotName(slot)} could not find the "${slot.defaultMetric}" metric in "${METRIC_SECTIONS[slot.section]}". Choose its metric in the Impact Overview tab.`;
  }
  return `Impact Overview: the value of ${slotName(slot)} ("${r.display}") is not a number. Use a figure such as 133, 133+, 552,640 or 22.3M+.`;
}

export function validateImpactOverview(data) {
  if (!isObject(data)) return null;
  if (data.IMPACT_OVERVIEW !== undefined && !isObject(data.IMPACT_OVERVIEW)) return 'Impact Overview settings are invalid.';
  for (const section of Object.keys(METRIC_SECTIONS)) {
    const ids = (Array.isArray(data[section]) ? data[section] : []).map((it) => (isObject(it) && typeof it.id === 'string' ? it.id : '')).filter(Boolean);
    const dup = ids.find((id, i) => ids.indexOf(id) !== i);
    if (dup) return `Two metrics in "${METRIC_SECTIONS[section]}" share the reference "${dup}". Remove one of them, or re-select the metric in the Impact Overview tab.`;
  }
  if (isObject(data.IMPACT_OVERVIEW) && 'visible' in data.IMPACT_OVERVIEW && typeof data.IMPACT_OVERVIEW.visible !== 'boolean') {
    return 'Impact Overview: "Show" must be on or off.';
  }
  const cfg = mergeOverviewConfig(data.IMPACT_OVERVIEW);
  // The heading is optional: saved empty hides it.
  if (cfg.heading.trim().length > MAX_HEADING_LENGTH) return `Impact Overview: the section heading can be at most ${MAX_HEADING_LENGTH} characters.`;
  for (const slot of cfg.bars) {
    const err = validateSlot(data, slot, 'bar');
    if (err) return err;
  }
  const progressErr = validateSlot(data, cfg.progress, 'progress figure');
  if (progressErr) return progressErr;
  if (parseTargetCount(cfg.progress.targetCount) === null) return 'Impact Overview: the target count must be a whole number greater than 0 (e.g. 1,000,000).';
  if (parseTargetYear(cfg.progress.targetYear) === null) return `Impact Overview: the target year must be a year between ${MIN_TARGET_YEAR} and ${MAX_TARGET_YEAR}.`;
  if (isBlank(cfg.progress.caption)) return 'Impact Overview: the progress caption is required.';
  if (!cfg.progress.caption.includes('{percent}')) return 'Impact Overview: the progress caption must include {percent} so the calculated percentage is shown.';
  for (const slot of cfg.stats) {
    const err = validateSlot(data, slot, 'figure card');
    if (err) return err;
  }
  return null;
}

// --- Editing helpers (used by the admin tab) --------------------------------

export function generateMetricId(existingIds, random = () => globalThis.crypto.randomUUID()) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = `metric-${random()}`;
    if (!existingIds.has(id)) return id;
  }
  throw new Error('Could not generate a unique metric reference.');
}

const allIds = (data) =>
  new Set(Object.keys(METRIC_SECTIONS).flatMap((s) => (Array.isArray(data?.[s]) ? data[s] : []).map((it) => it?.id).filter(Boolean)));

// Turns the effective configuration into stored form: every resolvable slot
// gets a stable metricId, and any linked metric without an id gets one (the
// only change made to INPUT/IMPACT items: values, labels, order and
// visibility are untouched). Returns { overview, sections } where `sections`
// holds only the metric lists that actually changed.
export function materializeOverview(data, random) {
  const cfg = mergeOverviewConfig(data?.IMPACT_OVERVIEW);
  const lists = { INPUT: Array.isArray(data?.INPUT) ? [...data.INPUT] : [], IMPACT: Array.isArray(data?.IMPACT) ? [...data.IMPACT] : [] };
  const changed = new Set();
  const ids = allIds(data);
  const link = (slot) => {
    const found = findLinkedMetric(lists, slot);
    if (!found) return { slot: slot.slot, label: slot.label, section: slot.section, metricId: slot.metricId };
    let { id } = found.item;
    if (typeof id !== 'string' || !id) {
      id = generateMetricId(ids, random);
      ids.add(id);
      lists[found.section][found.index] = { ...found.item, id };
      changed.add(found.section);
    }
    return { slot: slot.slot, label: slot.label, section: found.section, metricId: id };
  };
  const overview = {
    visible: cfg.visible,
    heading: cfg.heading,
    bars: cfg.bars.map(link),
    progress: { ...link(cfg.progress), targetCount: cfg.progress.targetCount, targetYear: cfg.progress.targetYear, caption: cfg.progress.caption },
    stats: cfg.stats.map(link),
  };
  delete overview.progress.slot;
  return { overview, sections: Object.fromEntries([...changed].map((s) => [s, lists[s]])) };
}
