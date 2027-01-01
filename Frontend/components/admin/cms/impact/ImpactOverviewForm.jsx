'use client';

import {
  MAX_HEADING_LENGTH,
  METRIC_SECTIONS,
  mergeOverviewConfig,
  findLinkedMetric,
  materializeOverview,
  parseMetricNumber,
  parseTargetCount,
  parseTargetYear,
  resolveImpactOverview,
} from '@/lib/impactOverview.mjs';

// "Impact Overview" tab of the Impact editor: everything shown in "The people
// & work behind Vyoma" on /impact, in one place.
//
// Values are NOT stored here. Each figure is the value of a metric in "What we
// invest" (INPUT) or "Reach at scale" (IMPACT); editing it here edits that
// metric, in the same draft, so both tabs always agree. This tab's own section
// (IMPACT_OVERVIEW) holds only the heading, display labels, the metric each
// slot is linked to (by stable id), the target and the caption. The first
// edit here links every slot by id (see materializeOverview); nothing else in
// the metric lists changes.
const inputClass = 'w-full rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-sans text-sm text-charcoal';
const labelClass = 'mb-1 block font-sans text-xs font-bold text-charcoal/60';

function slotStatus(data, slot) {
  const linked = findLinkedMetric(data, slot);
  if (!linked) return { linked: null, tone: 'error', text: slot.metricId ? 'The linked metric no longer exists. Choose a metric.' : `"${slot.defaultMetric}" was not found. Choose a metric.` };
  const raw = linked.item.value;
  if (parseMetricNumber(typeof raw === 'string' ? raw : String(raw ?? '')) === null) {
    return { linked, tone: 'error', text: 'Not a number. Use a figure such as 133, 133+, 552,640 or 22.3M+.' };
  }
  if (linked.item.active === false) return { linked, tone: 'info', text: `Hidden in "${METRIC_SECTIONS[linked.section]}", still shown here.` };
  return { linked, tone: 'ok', text: `Also shown in "${METRIC_SECTIONS[linked.section]}" as "${linked.item.label}".` };
}

function MetricSelect({ data, linked, onSelect, ariaLabel }) {
  const current = linked ? `${linked.section}::${linked.index}` : '';
  return (
    <select aria-label={ariaLabel} value={current} onChange={(e) => onSelect(e.target.value)} className={inputClass}>
      {!linked && <option value="">Choose a metric…</option>}
      {Object.entries(METRIC_SECTIONS).map(([section, title]) => (
        <optgroup key={section} label={title}>
          {(Array.isArray(data?.[section]) ? data[section] : []).map((item, index) => (
            <option key={`${section}-${index}`} value={`${section}::${index}`}>
              {`${item?.label || '(no label)'} — ${item?.value ?? ''}${item?.active === false ? ' (hidden)' : ''}`}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function SlotRow({ data, slot, title, onLabel, onValue, onLink }) {
  const status = slotStatus(data, slot);
  const tone = { error: 'text-red-600', info: 'text-charcoal/60', ok: 'text-charcoal/55' }[status.tone];
  return (
    <div className="rounded-md border border-[var(--border-subtle)] p-3">
      <div className="mb-2 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/60">{title}</div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_140px_1.3fr]">
        <div>
          <label className={labelClass}>Display label</label>
          <input type="text" aria-label={`${title} display label`} value={slot.label} onChange={(e) => onLabel(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Value</label>
          <input
            type="text"
            aria-label={`${title} value`}
            value={status.linked ? String(status.linked.item.value ?? '') : ''}
            disabled={!status.linked}
            onChange={(e) => onValue(e.target.value)}
            placeholder="e.g. 133+"
            className={`${inputClass} disabled:bg-sky-mist/40`}
          />
        </div>
        <div>
          <label className={labelClass}>Linked metric</label>
          <MetricSelect data={data} linked={status.linked} onSelect={onLink} ariaLabel={`${title} linked metric`} />
        </div>
      </div>
      <p className={`mt-1.5 font-sans text-xs ${tone}`}>{status.text}</p>
    </div>
  );
}

export function ImpactOverviewForm({ value, onChange, data, onSectionChange }) {
  const doc = { ...(data || {}), IMPACT_OVERVIEW: value };
  const cfg = mergeOverviewConfig(value);
  const preview = resolveImpactOverview(doc);

  // Every edit starts from the stored form (all slots linked by id), applies
  // the change, then writes back only what actually changed.
  const commit = (mutate) => {
    const { overview, sections } = materializeOverview(doc);
    const lists = { INPUT: sections.INPUT ?? doc.INPUT, IMPACT: sections.IMPACT ?? doc.IMPACT };
    const next = mutate({ overview: structuredClone(overview), lists }) || { overview, lists };
    for (const section of Object.keys(METRIC_SECTIONS)) {
      if (next.lists[section] !== (data || {})[section]) onSectionChange(section, next.lists[section]);
    }
    onChange(next.overview);
  };

  const slotIn = (ov, group, slotKey) => (group === 'progress' ? ov.progress : ov[group].find((s) => s.slot === slotKey));

  const setLabel = (group, slotKey) => (label) =>
    commit(({ overview, lists }) => {
      slotIn(overview, group, slotKey).label = label;
      return { overview, lists };
    });

  const setValue = (group, slotKey) => (val) =>
    commit(({ overview, lists }) => {
      const s = slotIn(overview, group, slotKey);
      const found = findLinkedMetric(lists, { ...s, defaultMetric: '' });
      if (!found) return { overview, lists };
      const updated = [...lists[found.section]];
      updated[found.index] = { ...found.item, value: val };
      return { overview, lists: { ...lists, [found.section]: updated } };
    });

  const setLink = (group, slotKey) => (choice) =>
    commit(({ overview, lists }) => {
      const [section, indexText] = String(choice).split('::');
      const index = Number(indexText);
      const item = lists[section]?.[index];
      if (!item) return { overview, lists };
      let nextLists = lists;
      let { id } = item;
      if (typeof id !== 'string' || !id) {
        const taken = new Set(Object.keys(METRIC_SECTIONS).flatMap((k) => (lists[k] || []).map((it) => it?.id).filter(Boolean)));
        do id = `metric-${globalThis.crypto.randomUUID()}`; while (taken.has(id));
        const updated = [...lists[section]];
        updated[index] = { ...item, id };
        nextLists = { ...lists, [section]: updated };
      }
      Object.assign(slotIn(overview, group, slotKey), { section, metricId: id });
      return { overview, lists: nextLists };
    });

  const setProgress = (field, parse) => (raw) =>
    commit(({ overview, lists }) => {
      overview.progress[field] = parse ? parse(raw) ?? raw : raw;
      return { overview, lists };
    });

  return (
    <div className="space-y-5">
      <p className="rounded-md border border-vyoma-blue/15 bg-sky-tint px-3 py-2 font-sans text-sm text-charcoal/80">
        Values are the same figures shown in the &ldquo;What we dedicate&rdquo; and &ldquo;Reach at scale&rdquo; tabs. Editing a value here updates it
        there too; nothing is stored twice.
      </p>

      <label className="flex items-center gap-2 font-sans text-sm text-charcoal">
        <input
          type="checkbox"
          id="impact-overview-visible"
          checked={cfg.visible}
          onChange={(e) => commit(({ overview, lists }) => ({ overview: { ...overview, visible: e.target.checked }, lists }))}
        />
        Show this overview on the Impact page
      </label>
      {!cfg.visible && (
        <p className="font-sans text-xs text-charcoal/60">
          The overview is hidden on the website. Its settings below are kept.
        </p>
      )}

      <div>
        <label className={labelClass} htmlFor="impact-overview-heading">Section heading (optional)</label>
        <input
          id="impact-overview-heading"
          type="text"
          value={cfg.heading}
          maxLength={MAX_HEADING_LENGTH}
          placeholder="Empty = hidden on the website"
          onChange={(e) => commit(({ overview, lists }) => ({ overview: { ...overview, heading: e.target.value }, lists }))}
          className={inputClass}
        />
        <p className="mt-1 font-sans text-xs text-charcoal/55">Leave empty to hide the heading; the figures stay.</p>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 font-sans text-sm font-bold text-vyoma-blue">Bars</legend>
        {cfg.bars.map((slot, i) => (
          <SlotRow
            key={slot.slot}
            data={doc}
            slot={slot}
            title={`Bar ${i + 1}`}
            onLabel={setLabel('bars', slot.slot)}
            onValue={setValue('bars', slot.slot)}
            onLink={setLink('bars', slot.slot)}
          />
        ))}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1 font-sans text-sm font-bold text-vyoma-blue">Progress toward the target</legend>
        <SlotRow
          data={doc}
          slot={cfg.progress}
          title="Progress figure (Transformed Individuals)"
          onLabel={setLabel('progress')}
          onValue={setValue('progress')}
          onLink={setLink('progress')}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="impact-overview-target-count">Target count</label>
            <input
              id="impact-overview-target-count"
              type="text"
              inputMode="numeric"
              value={String(cfg.progress.targetCount ?? '')}
              onChange={(e) => setProgress('targetCount', parseTargetCount)(e.target.value)}
              className={inputClass}
            />
            {parseTargetCount(cfg.progress.targetCount) === null && <p className="mt-1 font-sans text-xs text-red-600">Enter a whole number greater than 0, e.g. 1,000,000.</p>}
          </div>
          <div>
            <label className={labelClass} htmlFor="impact-overview-target-year">Target year</label>
            <input
              id="impact-overview-target-year"
              type="text"
              inputMode="numeric"
              value={String(cfg.progress.targetYear ?? '')}
              onChange={(e) => setProgress('targetYear', parseTargetYear)(e.target.value)}
              className={inputClass}
            />
            {parseTargetYear(cfg.progress.targetYear) === null && <p className="mt-1 font-sans text-xs text-red-600">Enter a four-digit year, e.g. 2032.</p>}
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="impact-overview-caption">Progress caption</label>
          <input
            id="impact-overview-caption"
            type="text"
            value={cfg.progress.caption}
            onChange={(e) => setProgress('caption')(e.target.value)}
            className={inputClass}
          />
          <p className="mt-1 font-sans text-xs text-charcoal/55">
            {'{percent}'} is calculated automatically; {'{target}'} and {'{year}'} are filled in from the fields above.
          </p>
        </div>
        <p className="font-sans text-sm text-charcoal" aria-live="polite">
          Preview:{' '}
          <strong>{preview.progress.ok ? `${preview.progress.display} · ${preview.progress.caption}` : 'Complete the progress fields above to calculate the percentage.'}</strong>
        </p>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1 font-sans text-sm font-bold text-vyoma-blue">Figure cards</legend>
        {cfg.stats.map((slot, i) => (
          <SlotRow
            key={slot.slot}
            data={doc}
            slot={slot}
            title={`Card ${i + 1}`}
            onLabel={setLabel('stats', slot.slot)}
            onValue={setValue('stats', slot.slot)}
            onLink={setLink('stats', slot.slot)}
          />
        ))}
      </fieldset>
    </div>
  );
}
