'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage, saveBlob } from '@/lib/departmentFormat';
import {
  RANGE_OPTIONS, COMPARE_OPTIONS, FILTER_FIELDS, EXPORT_FORMATS, analyticsQuery, exportPath, formatAnalyticsValue, formatChange,
  polylineSegments, heatmapShade,
} from '@/lib/analyticsView';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { UnavailableNote } from '@/components/admin/departments/MetricBlocks';
import { AnalyticsSchedules } from '@/components/admin/analytics/AnalyticsSchedules';

// One analytics module screen, rendered from the backend analytics API
// (GET /admin/analytics/modules/:key). The API reads Google Analytics and
// Search Console on the server; this screen never creates or estimates
// figures. Without a server connection it shows "not connected" (plus any
// reference definitions, never figures). Exports download exactly the
// report on screen (same period, comparison and filters).

const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';
const labelClass = 'flex min-w-0 flex-col font-sans text-xs font-semibold text-charcoal/80';
const SERIES_COLOURS = ['#0b5cad', '#d97706', '#15803d', '#9333ea', '#be123c', '#0e7490'];
const STATE_LABEL = { available: 'Available', unavailable: 'Unavailable', 'link-only': 'Official report only', pending: 'To confirm', disabled: 'Not activated' };
const STATE_TONE = { available: 'bg-green-100 text-green-800', unavailable: 'bg-red-50 text-red-800', 'link-only': 'bg-sky-mist text-charcoal', pending: 'bg-amber-gold/20 text-charcoal', disabled: 'bg-sky-mist text-charcoal/80' };

function ChangeBadge({ changePercent, lowerIsBetter }) {
  const { text, tone } = formatChange(changePercent, { lowerIsBetter });
  const tones = { up: 'bg-green-100 text-green-800', down: 'bg-red-100 text-red-800', flat: 'bg-sky-mist text-charcoal', none: 'bg-sky-mist text-charcoal/70' };
  return <span className={`rounded-pill px-2 py-0.5 font-sans text-[11px] font-semibold ${tones[tone]}`}>{text}</span>;
}

function Cards({ section, comparing }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {section.cards.map((c) => (
        <div key={c.metric + c.label} className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
          <div className="font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{c.label}</div>
          <div className="mt-1 font-display text-2xl font-extrabold tabular-nums text-vyoma-blue-darker">{formatAnalyticsValue(c.value, c.format)}</div>
          {comparing && c.previous !== undefined && (
            <div className="mt-1 flex flex-wrap items-center gap-2 font-sans text-xs text-charcoal/75">
              <ChangeBadge changePercent={c.changePercent} lowerIsBetter={c.lowerIsBetter} />
              <span>vs {formatAnalyticsValue(c.previous, c.format)}</span>
            </div>
          )}
          {c.lowerIsBetter && <div className="mt-1 font-sans text-[11px] text-charcoal/60">Lower is better</div>}
        </div>
      ))}
    </div>
  );
}

function TrendChart({ section }) {
  const width = 640;
  const height = 160;
  if (!section.points.length) return <p className="font-sans text-sm text-charcoal/75">No data for this period.</p>;
  const all = section.points.flatMap((p) => section.series.map((s) => p.values[s.key])).filter((v) => typeof v === 'number');
  const max = Math.max(...all, 0);
  const hasGaps = section.points.some((p) => section.series.some((s) => p.values[s.key] === null || p.values[s.key] === undefined));
  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full" role="img" aria-label={`${section.title} chart`} preserveAspectRatio="none">
        {section.series.map((s, i) =>
          polylineSegments(section.points.map((p) => p.values[s.key]), width, height, max).map((points, j) => (
            // eslint-disable-next-line react/no-array-index-key
            <polyline key={`${s.key}-${j}`} fill="none" stroke={SERIES_COLOURS[i % SERIES_COLOURS.length]} strokeWidth="2" vectorEffect="non-scaling-stroke" points={points} />
          ))
        )}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-3 font-sans text-xs text-charcoal/80">
        {section.series.map((s, i) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-2 w-4 rounded" style={{ background: SERIES_COLOURS[i % SERIES_COLOURS.length] }} />
            {s.label}
          </span>
        ))}
        {section.metricLabel && <span className="text-charcoal/60">({section.metricLabel})</span>}
        {hasGaps && <span className="text-charcoal/60">Gaps mark days without data (not zero).</span>}
      </figcaption>
      {/* sr-only on a wrapper: a table cannot shrink to 1px, so an sr-only table would still widen the page. */}
      <div className="sr-only">
        <table>
          <caption>{section.title}</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              {section.series.map((s) => (
                <th key={s.key} scope="col">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {section.points.map((p) => (
              <tr key={p.date}>
                <th scope="row">{p.date}</th>
                {section.series.map((s) => (
                  <td key={s.key}>{formatAnalyticsValue(p.values[s.key], s.format || 'number')}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function Bars({ section }) {
  if (!section.items.length) return <p className="font-sans text-sm text-charcoal/75">No data for this period.</p>;
  const max = Math.max(...section.items.map((i) => i.value || 0), 0);
  return (
    <ul className="flex flex-col gap-1.5">
      {section.items.map((item) => (
        <li key={item.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-2 font-sans text-sm">
          <span className="truncate text-charcoal/85" title={item.label}>
            {item.label}
          </span>
          <span className="h-3 rounded bg-sky-mist" aria-hidden="true">
            <span className="block h-3 rounded bg-vyoma-blue" style={{ width: `${max > 0 ? Math.max(2, (item.value / max) * 100) : 0}%` }} />
          </span>
          <span className="tabular-nums text-charcoal">{formatAnalyticsValue(item.value, 'number')}</span>
        </li>
      ))}
    </ul>
  );
}

function Table({ section, comparing }) {
  if (!section.rows.length) return <p className="font-sans text-sm text-charcoal/75">No data for this period.</p>;
  const showChange = comparing && section.rows.some((r) => 'changePercent' in r);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] border-collapse font-sans text-sm">
        <thead className="bg-sky-mist/40">
          <tr>
            {section.columns.map((c) => (
              <th key={c.key} scope="col" className="px-3 py-2 text-left font-semibold text-charcoal/80">
                {c.label}
              </th>
            ))}
            {showChange && (
              <th scope="col" className="px-3 py-2 text-left font-semibold text-charcoal/80">
                Change
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {section.rows.map((row, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <tr key={i} className="border-t border-[var(--border-subtle)]">
              {section.columns.map((c, j) => {
                const text = j === 0 || c.format === 'text';
                const shade = section.heatmap && c.format === 'percent' ? heatmapShade(row[c.key]) : null;
                return (
                  <td key={c.key} className={`px-3 py-2 ${text ? 'break-words text-charcoal' : 'tabular-nums text-charcoal'}`} style={shade ? { background: shade } : undefined}>
                    {text ? (row[c.key] ?? '(not set)') : formatAnalyticsValue(row[c.key], c.format)}
                  </td>
                );
              })}
              {showChange && (
                <td className="px-3 py-2">
                  <ChangeBadge changePercent={row.changePercent} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Funnel({ section }) {
  const top = section.steps[0]?.activeUsers || 0;
  return (
    <ol className="flex flex-col gap-2">
      {section.steps.map((step, i) => (
        <li key={step.name} className="font-sans text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-charcoal">
              {i + 1}. {step.name}
            </span>
            <span className="tabular-nums text-charcoal">{formatAnalyticsValue(step.activeUsers, 'number')} users</span>
          </div>
          <div className="mt-1 h-3 rounded bg-sky-mist" aria-hidden="true">
            <div className="h-3 rounded bg-vyoma-blue" style={{ width: `${top > 0 && typeof step.activeUsers === 'number' ? Math.max(2, (step.activeUsers / top) * 100) : 0}%` }} />
          </div>
          {i < section.steps.length - 1 && (
            <p className="mt-1 font-sans text-xs text-charcoal/75">
              Continued: {formatAnalyticsValue(step.completionRate, 'percent')} · Dropped off: {formatAnalyticsValue(step.abandonments, 'number')} ({formatAnalyticsValue(step.abandonmentRate, 'percent')})
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function StatusList({ section }) {
  return (
    <ul className="flex flex-col gap-2">
      {section.items.map((item) => (
        <li key={item.label} className="flex flex-col gap-1 font-sans text-sm sm:flex-row sm:items-start sm:gap-3">
          <span className={`w-fit shrink-0 rounded-pill px-2 py-0.5 text-[11px] font-semibold ${STATE_TONE[item.state] || STATE_TONE.pending}`}>{STATE_LABEL[item.state] || item.state}</span>
          <span className="min-w-0">
            <span className="font-semibold text-charcoal">{item.label}</span>
            {item.detail && <span className="block text-charcoal/75">{item.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Links({ section }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {section.items.map((item) => (
        <li key={item.href}>
          <a href={item.href} target="_blank" rel="noopener noreferrer" className="inline-block rounded-lg border border-vyoma-blue/40 bg-white px-3 py-1.5 font-sans text-sm font-semibold text-vyoma-blue">
            {item.label} ↗
          </a>
        </li>
      ))}
    </ul>
  );
}

function Section({ section, comparing }) {
  const Body = { cards: Cards, trend: TrendChart, bars: Bars, table: Table, funnel: Funnel, status: StatusList, links: Links }[section.type];
  if (!Body) return null;
  return (
    <section aria-labelledby={`an-${section.key}`} className={section.type === 'cards' ? '' : 'min-w-0 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card'}>
      <h2 id={`an-${section.key}`} className="mb-3 font-sans text-sm font-bold text-charcoal">
        {section.title}
      </h2>
      <Body section={section} comparing={comparing} />
    </section>
  );
}

function FilterControl({ name, value, onChange }) {
  const field = FILTER_FIELDS[name];
  if (!field) return null;
  return (
    <label className={labelClass}>
      {field.label}
      {field.type === 'select' ? (
        <select value={value} onChange={onChange} className={fieldClass}>
          <option value="">{name === 'focus' ? 'Traffic (default)' : 'All'}</option>
          {field.options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      ) : (
        <input type="text" value={value} onChange={onChange} placeholder={field.placeholder} maxLength={200} className={fieldClass} />
      )}
    </label>
  );
}

export function AnalyticsModuleView({ moduleKey }) {
  const { apiFetch, apiFetchBlob } = useAdminAuth();
  const realtime = moduleKey === 'real-time';
  const [meta, setMeta] = useState(null);
  const [filters, setFilters] = useState({ range: 'last30', compare: 'previous_period', start: '', end: '', filters: {} });
  const [applied, setApplied] = useState(filters);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [exporting, setExporting] = useState(null);
  const [exportError, setExportError] = useState(null);

  // Which filters this module accepts and what the caller may do (export,
  // schedules) -- display only; the server enforces both.
  useEffect(() => {
    let active = true;
    apiFetch('/admin/analytics/status')
      .then((status) => {
        if (active) setMeta({ capabilities: status.capabilities || {}, filters: status.modules?.find((m) => m.key === moduleKey)?.filters || [] });
      })
      .catch(() => {
        if (active) setMeta({ capabilities: {}, filters: [] });
      });
    return () => {
      active = false;
    };
  }, [apiFetch, moduleKey]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { query } = realtime ? { query: '' } : analyticsQuery(applied);
      setData(await apiFetch(`/admin/analytics/modules/${moduleKey}${query}`));
    } catch (err) {
      setData(null);
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [apiFetch, applied, moduleKey, realtime]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, filters: { ...f.filters, [key]: e.target.value } }));
  const comparing = !realtime && applied.compare !== 'none';
  const canExport = Boolean(meta?.capabilities?.export);

  const download = async (format) => {
    setExportError(null);
    setExporting(format);
    try {
      const { query } = realtime ? { query: '' } : analyticsQuery(applied);
      saveBlob(await apiFetchBlob(exportPath(moduleKey, query, format)));
    } catch (err) {
      setExportError(apiErrorMessage(err));
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {realtime ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-sans text-sm text-charcoal/80">Activity in the last 30 minutes. Report filters do not apply to real-time data.</p>
          <button type="button" onClick={() => setRefreshTick((n) => n + 1)} disabled={loading} className="rounded-lg border border-vyoma-blue/40 bg-white px-3 py-1.5 font-sans text-sm font-semibold text-vyoma-blue disabled:opacity-60">
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      ) : (
        <form
          aria-label="Report period and filters"
          className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card"
          onSubmit={(e) => {
            e.preventDefault();
            const { error: problem } = analyticsQuery(filters);
            setFormError(problem || null);
            if (!problem) setApplied(filters);
          }}
        >
          <label className={labelClass}>
            Period
            <select value={filters.range} onChange={set('range')} className={fieldClass}>
              {RANGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {filters.range === 'custom' && (
            <>
              <label className={labelClass}>
                From
                <input type="date" value={filters.start} onChange={set('start')} className={fieldClass} />
              </label>
              <label className={labelClass}>
                To
                <input type="date" value={filters.end} onChange={set('end')} className={fieldClass} />
              </label>
            </>
          )}
          <label className={labelClass}>
            Compare with
            <select value={filters.compare} onChange={set('compare')} className={fieldClass}>
              {COMPARE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {(meta?.filters || []).map((name) => (
            <FilterControl key={name} name={name} value={filters.filters[name] || ''} onChange={setFilter(name)} />
          ))}
          <button type="submit" className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white">
            Apply
          </button>
          {formError && (
            <p role="alert" className="basis-full font-sans text-sm text-admin-destructive">
              {formError}
            </p>
          )}
        </form>
      )}

      <StateBlock loading={loading && !data} error={error}>
        {data?.state === 'not-connected' && (
          <div className="flex min-w-0 flex-col gap-5">
            <div className="rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
              <UnavailableNote reason={`${data.reason} No analytics figures are shown.`} />
              {data.configuration && (
                <p className="mt-2 font-sans text-xs text-charcoal/75">
                  Configuration status: {data.configuration.live ? 'live connection enabled' : 'live connection disabled'}
                  {data.configuration.missing?.length ? ` · missing: ${data.configuration.missing.join(', ')}` : ''}
                  {data.configuration.invalid?.length ? ` · invalid: ${data.configuration.invalid.join(', ')}` : ''}
                </p>
              )}
            </div>
            {data.reference?.length > 0 && (
              <>
                <p className="font-sans text-xs text-charcoal/70">Reference definitions (plans only, no figures):</p>
                {data.reference.map((section) => (
                  <Section key={section.key} section={section} comparing={false} />
                ))}
              </>
            )}
          </div>
        )}
        {data?.state === 'ok' && (
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {data.range ? (
                <p className="font-sans text-xs text-charcoal/70">
                  {data.range.current.startDate} to {data.range.current.endDate}
                  {data.range.previous ? ` · compared with ${data.range.previous.startDate} to ${data.range.previous.endDate}` : ''}
                  {Object.keys(data.filters || {}).length ? ` · filters: ${Object.entries(data.filters).map(([k, v]) => `${FILTER_FIELDS[k]?.label || k} ${v}`).join(', ')}` : ''}
                  {data.cached ? ' · from recent cache' : ''}
                </p>
              ) : (
                <span />
              )}
              {canExport && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Export this report">
                  <span className="font-sans text-xs font-semibold text-charcoal/75">Export:</span>
                  {EXPORT_FORMATS.map((f) => (
                    <button key={f.value} type="button" onClick={() => download(f.value)} disabled={Boolean(exporting)} className="rounded-lg border border-vyoma-blue/40 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue disabled:opacity-60">
                      {exporting === f.value ? 'Preparing…' : f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {exportError && (
              <p role="alert" className="font-sans text-sm text-admin-destructive">
                {exportError}
              </p>
            )}
            {data.verification?.status === 'pending-live-verification' && (
              <p role="note" className="font-sans text-xs text-charcoal/70">
                {data.verification.message}
              </p>
            )}
            {data.notices?.map((n) => (
              <p key={n.code} role="note" className="rounded-md border border-amber-gold/50 bg-amber-gold/10 px-3 py-2 font-sans text-sm text-charcoal">
                {n.message}
              </p>
            ))}
            {data.sections.map((section) => (
              <Section key={section.key} section={section} comparing={comparing} />
            ))}
            {data.unavailable?.length > 0 && (
              <section aria-labelledby="an-unavailable" className="rounded-md border border-dashed border-[var(--border-subtle)] bg-white p-4">
                <h2 id="an-unavailable" className="mb-2 font-sans text-sm font-bold text-charcoal">
                  Not available in this report
                </h2>
                <ul className="flex flex-col gap-1.5">
                  {data.unavailable.map((u) => (
                    <li key={u.feature}>
                      <UnavailableNote reason={`${u.feature}: ${u.reason}`} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </StateBlock>

      {moduleKey === 'reports-export' && meta?.capabilities?.schedules && <AnalyticsSchedules />}
    </div>
  );
}
