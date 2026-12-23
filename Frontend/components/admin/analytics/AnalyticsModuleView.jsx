'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage, saveBlob } from '@/lib/departmentFormat';
import {
  RANGE_OPTIONS, COMPARE_OPTIONS, FILTER_FIELDS, EXPORT_FORMATS, REALTIME_REFRESH_MS, UNAVAILABLE_CATEGORIES,
  analyticsQuery, analyticsErrorMessage, exportPath, formatAnalyticsValue, formatChange, polylineSegments, heatmapShade,
  funnelSummary, countryTileGroups, createAutoRefresh, localToday, refreshQuery, chartScale, chartMarkers,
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
const buttonClass = 'rounded-lg border border-vyoma-blue/40 bg-white px-3 py-1.5 font-sans text-sm font-semibold text-vyoma-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue disabled:opacity-60';
const SERIES_COLOURS = ['#0b5cad', '#d97706', '#15803d', '#9333ea', '#be123c', '#0e7490'];
const STATE_LABEL = { available: 'Available', unavailable: 'Unavailable', 'link-only': 'Official report only', pending: 'To confirm', disabled: 'Not activated' };
const STATE_TONE = { available: 'bg-green-100 text-green-800', unavailable: 'bg-red-50 text-red-800', 'link-only': 'bg-sky-mist text-charcoal', pending: 'bg-amber-gold/20 text-charcoal', disabled: 'bg-sky-mist text-charcoal/80' };
const DEFAULT_PERIOD = Object.freeze({ range: 'last30', compare: 'previous_period', start: '', end: '', filters: {} });
const EMPTY_TEXT = 'No data for this period.';

function ChangeBadge({ changePercent, lowerIsBetter }) {
  const { text, tone } = formatChange(changePercent, { lowerIsBetter });
  const tones = { up: 'bg-green-100 text-green-800', down: 'bg-red-100 text-red-800', flat: 'bg-sky-mist text-charcoal', none: 'bg-sky-mist text-charcoal/70' };
  const meaning = { up: 'better', down: 'worse', flat: 'unchanged', none: 'no comparison available' }[tone];
  return (
    // relative: its screen-reader text is positioned inside the badge, so a
    // badge in a scrolling table never widens the page.
    <span className={`relative rounded-pill px-2 py-0.5 font-sans text-[11px] font-semibold ${tones[tone]}`}>
      {text}
      <span className="sr-only"> change ({meaning})</span>
    </span>
  );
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

// Markers on every point for short series; on long series only where a
// value stands alone between gaps (a line needs two points).
const MARKER_POINT_LIMIT = 45;

function TrendChart({ section }) {
  const width = 640;
  const height = 160;
  if (!section.points.length) return <p className="font-sans text-sm text-charcoal/75">{EMPTY_TEXT}</p>;
  const all = section.points.flatMap((p) => section.series.map((s) => p.values[s.key])).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!all.length) return <p className="font-sans text-sm text-charcoal/75">No figures are available for the days in this period (unknown, not zero).</p>;
  const format = section.series[0]?.format || 'number';
  const top = chartScale(Math.max(...all, 0), { ratio: format === 'percent' });
  const hasGaps = section.points.some((p) => section.series.some((s) => p.values[s.key] === null || p.values[s.key] === undefined));
  const first = section.points[0].date;
  const last = section.points[section.points.length - 1].date;
  const middle = section.points.length >= 5 ? section.points[Math.floor((section.points.length - 1) / 2)].date : null;
  const allMarkers = section.points.length <= MARKER_POINT_LIMIT;
  return (
    <figure>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div aria-hidden="true" className="flex h-40 shrink-0 flex-col justify-between text-right font-sans text-[11px] tabular-nums text-charcoal/60">
          <span>{formatAnalyticsValue(top, format)}</span>
          <span>{formatAnalyticsValue(top / 2, format)}</span>
          <span>{formatAnalyticsValue(0, format)}</span>
        </div>
        <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full min-w-0 overflow-visible" role="img" aria-label={`${section.title}, ${first} to ${last}. The figures are listed in the table that follows.`} preserveAspectRatio="none">
          {[0, height / 2, height].map((y) => (
            <line key={y} x1="0" y1={y} x2={width} y2={y} stroke="#d9e2ec" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {section.series.map((s, i) => {
            const values = section.points.map((p) => p.values[s.key]);
            const colour = SERIES_COLOURS[i % SERIES_COLOURS.length];
            return (
              <g key={s.key}>
                {polylineSegments(values, width, height, top).map((points, j) => (
                  // eslint-disable-next-line react/no-array-index-key
                  <polyline key={j} fill="none" stroke={colour} strokeWidth="2" vectorEffect="non-scaling-stroke" points={points} />
                ))}
                {chartMarkers(values, width, height, top)
                  .filter((m) => allMarkers || m.isolated)
                  .map((m) => (
                    <line key={m.index} x1={m.x} y1={m.y} x2={m.x} y2={m.y} stroke={colour} strokeWidth="7" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                  ))}
              </g>
            );
          })}
        </svg>
        <span aria-hidden="true" />
        <div aria-hidden="true" className={`mt-1 flex font-sans text-[11px] text-charcoal/60 ${last === first ? 'justify-center' : 'justify-between'}`}>
          <span>{first}</span>
          {middle && <span>{middle}</span>}
          {last !== first && <span>{last}</span>}
        </div>
      </div>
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
  if (!section.items.length) return <p className="font-sans text-sm text-charcoal/75">{EMPTY_TEXT}</p>;
  const max = Math.max(...section.items.map((i) => (typeof i.value === 'number' ? i.value : 0)), 0);
  return (
    <ul aria-label={section.title} className="flex flex-col gap-1.5">
      {section.items.map((item) => (
        <li key={item.code || item.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-2 font-sans text-sm">
          <span className="truncate text-charcoal/85" title={item.label}>
            {item.label ?? '(not set)'}
          </span>
          <span className="h-3 rounded bg-sky-mist" aria-hidden="true">
            <span className="block h-3 rounded bg-vyoma-blue" style={{ width: `${max > 0 && typeof item.value === 'number' ? Math.max(2, (item.value / max) * 100) : 0}%` }} />
          </span>
          <span className="tabular-nums text-charcoal">{formatAnalyticsValue(item.value, 'number')}</span>
        </li>
      ))}
    </ul>
  );
}

// Countries as tiles grouped by continent, shaded by value. Drawn only when
// the report carries ISO country codes; never positioned from names.
function CountryTiles({ groups, title }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="font-sans text-xs text-charcoal/70">Tile map: one tile per country (ISO code), grouped by continent; darker tiles have more users. The exact figures are in the list and table.</p>
      {groups.map((g) => (
        <div key={g.region}>
          <h3 className="mb-1 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{g.region}</h3>
          <ul aria-label={`${title}: ${g.region}`} className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1.5">
            {g.tiles.map((t) => (
              <li
                key={t.code}
                title={`${t.label}: ${formatAnalyticsValue(t.value, 'number')}`}
                className="flex flex-col items-center rounded border border-[var(--border-subtle)] px-1 py-1.5 font-sans text-xs text-charcoal"
                style={{ background: heatmapShade(t.share) || undefined }}
              >
                <span className="font-bold">{t.code}</span>
                <span className="tabular-nums">{formatAnalyticsValue(t.value, 'number')}</span>
                <span className="sr-only">{t.label}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function CountryBars({ section, moduleKey }) {
  const groups = countryTileGroups(section.items);
  return (
    <div className="flex flex-col gap-4">
      {groups ? (
        <CountryTiles groups={groups} title={section.title} />
      ) : (
        moduleKey === 'geographic' && (
          <p role="note" className="font-sans text-xs text-charcoal/70">
            A map needs ISO country codes (the GA4 dimension countryId), which this report does not include yet. Countries are shown as ranked bars and in the table below.
          </p>
        )
      )}
      <Bars section={section} />
    </div>
  );
}

function Table({ section, comparing }) {
  if (!section.rows.length) return <p className="font-sans text-sm text-charcoal/75">{EMPTY_TEXT}</p>;
  const showChange = comparing && section.rows.some((r) => 'changePercent' in r);
  return (
    <div className="flex flex-col gap-2">
      {section.heatmap && (
        <p className="flex flex-wrap items-center gap-2 font-sans text-xs text-charcoal/70">
          <span>Shading shows the share of the cohort still active: lighter is lower, darker is higher.</span>
          <span aria-hidden="true" className="inline-flex overflow-hidden rounded border border-[var(--border-subtle)]">
            {[0.1, 0.3, 0.5, 0.7, 1].map((v) => (
              <span key={v} className="inline-block h-3 w-5" style={{ background: heatmapShade(v) }} />
            ))}
          </span>
          <span>Blank cells are weeks not yet reached or withheld; they are not zero.</span>
        </p>
      )}
      <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={`${section.title} (scrollable table)`}>
        <table className="w-full min-w-[480px] border-collapse font-sans text-sm">
          <caption className="sr-only">{section.title}</caption>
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
                  const Cell = j === 0 ? 'th' : 'td';
                  return (
                    <Cell key={c.key} {...(j === 0 ? { scope: 'row' } : {})} className={`px-3 py-2 text-left ${j === 0 ? 'font-normal' : ''} ${text ? 'break-words text-charcoal' : 'tabular-nums text-charcoal'}`} style={shade ? { background: shade } : undefined}>
                      {text ? (row[c.key] ?? '(not set)') : formatAnalyticsValue(row[c.key], c.format)}
                    </Cell>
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
    </div>
  );
}

// Closed funnel from the GA4 funnel report: each step counts users who
// completed every earlier step in order.
function Funnel({ section }) {
  const { steps, overall } = funnelSummary(section.steps);
  if (!steps.length) return <p className="font-sans text-sm text-charcoal/75">{EMPTY_TEXT}</p>;
  return (
    <div className="flex flex-col gap-3">
      <ol aria-label={section.title} className="flex flex-col gap-2">
        {steps.map((step, i) => (
          <li key={step.name} className="font-sans text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-charcoal">
                {i + 1}. {step.name}
              </span>
              <span className="tabular-nums text-charcoal">
                {formatAnalyticsValue(step.activeUsers, 'number')} users
                {i > 0 && step.shareOfFirst !== null && <span className="text-charcoal/70"> · {formatAnalyticsValue(step.shareOfFirst, 'percent')} of step 1</span>}
              </span>
            </div>
            <div className="mt-1 h-3 rounded bg-sky-mist" aria-hidden="true">
              <div className="h-3 rounded bg-vyoma-blue" style={{ width: `${step.shareOfFirst !== null ? Math.max(2, step.shareOfFirst * 100) : 0}%` }} />
            </div>
            {i < steps.length - 1 && (
              <p className="mt-1 font-sans text-xs text-charcoal/75">
                Continued to the next step: {formatAnalyticsValue(step.completionRate, 'percent')} · Abandoned: {formatAnalyticsValue(step.abandonments, 'number')} ({formatAnalyticsValue(step.abandonmentRate, 'percent')})
              </p>
            )}
          </li>
        ))}
      </ol>
      {overall !== null && (
        <p className="font-sans text-sm text-charcoal">
          Completed every step: <strong className="tabular-nums">{formatAnalyticsValue(overall, 'percent')}</strong> of users who started (last step ÷ first step).
        </p>
      )}
    </div>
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
  const items = section.items.filter((item) => typeof item.href === 'string' && item.href.startsWith('https://'));
  if (!items.length) return <p className="font-sans text-sm text-charcoal/75">No official report links are available.</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li key={item.href}>
          <a href={item.href} target="_blank" rel="noopener noreferrer" className="inline-block rounded-lg border border-vyoma-blue/40 bg-white px-3 py-1.5 font-sans text-sm font-semibold text-vyoma-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue">
            {item.label} <span aria-hidden="true">↗</span>
            <span className="sr-only"> (opens Google Search Console in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Section({ section, comparing, moduleKey }) {
  const isCountryBars = section.type === 'bars' && (section.key === 'top-countries' || section.items?.some((i) => i.code));
  const Body = isCountryBars ? CountryBars : { cards: Cards, trend: TrendChart, bars: Bars, table: Table, funnel: Funnel, status: StatusList, links: Links }[section.type];
  if (!Body) return null;
  return (
    <section aria-labelledby={`an-${section.key}`} className={section.type === 'cards' ? '' : 'min-w-0 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card'}>
      <h2 id={`an-${section.key}`} className={`${section.note ? 'mb-1' : 'mb-3'} font-sans text-sm font-bold text-charcoal`}>
        {section.title}
      </h2>
      {section.note && <p className="mb-3 font-sans text-xs text-charcoal/70">{section.note}</p>}
      <Body section={section} comparing={comparing} moduleKey={moduleKey} />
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

function NotConnected({ data, moduleKey }) {
  const config = data.configuration;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
        <UnavailableNote reason={`${data.reason} No analytics figures are shown.`} />
        {config && (
          <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 font-sans text-xs text-charcoal/80 sm:grid-cols-[auto_1fr]">
            <dt className="font-semibold">Live connection</dt>
            <dd>{config.live ? 'enabled' : 'disabled'}</dd>
            <dt className="font-semibold">Missing settings</dt>
            <dd className="break-words">{config.missing?.length ? config.missing.join(', ') : 'none'}</dd>
            <dt className="font-semibold">Invalid settings</dt>
            <dd className="break-words">{config.invalid?.length ? config.invalid.join(', ') : 'none'}</dd>
            {config.searchConsole && (
              <>
                <dt className="font-semibold">Search Console</dt>
                <dd>{config.searchConsole}</dd>
              </>
            )}
            <dt className="sr-only">Note</dt>
            <dd className="text-charcoal/60 sm:col-span-2">Setting names only; values are never shown. Visible to Super Admin only.</dd>
          </dl>
        )}
      </div>
      {data.reference?.length > 0 && (
        <>
          <p className="font-sans text-xs text-charcoal/70">Reference definitions (plans only, no figures):</p>
          {data.reference.map((section) => (
            <Section key={section.key} section={section} comparing={false} moduleKey={moduleKey} />
          ))}
        </>
      )}
    </div>
  );
}

const timeText = (iso) => {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

// Status line for a manual refresh (announced politely to screen readers).
function RefreshStatus({ refreshing, result }) {
  const text = refreshing
    ? 'Refreshing the report…'
    : result?.ok
      ? `Refreshed: figures generated ${result.at ? timeText(result.at) : 'just now'}.`
      : result && !result.ok
        ? 'Refresh failed; the figures shown are unchanged.'
        : '';
  return (
    <p role="status" aria-live="polite" className={`font-sans text-xs ${result && !result.ok ? 'text-admin-destructive' : 'text-charcoal/75'} ${text ? '' : 'sr-only'}`}>
      {text}
    </p>
  );
}

export function AnalyticsModuleView({ moduleKey }) {
  const { apiFetch, apiFetchBlob } = useAdminAuth();
  const realtime = moduleKey === 'real-time';
  const [meta, setMeta] = useState(null);
  const [filters, setFilters] = useState(DEFAULT_PERIOD);
  const [applied, setApplied] = useState(DEFAULT_PERIOD);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [exporting, setExporting] = useState(null);
  const [exportError, setExportError] = useState(null);
  const [exportDone, setExportDone] = useState(null);
  // Outcome of the last manual refresh: { ok: true, at } or { ok: false }.
  const [refreshResult, setRefreshResult] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  const requestId = useRef(0);
  const refresher = useRef(null);
  // The next load asks the server for fresh figures (skipping its cache);
  // set only by a manual refresh. refreshInFlight blocks a second refresh
  // until the first one has finished.
  const freshNext = useRef(false);
  const refreshInFlight = useRef(false);
  const today = localToday();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Which filters this module accepts and what the caller may do (export,
  // schedules) -- display only; the server enforces both.
  useEffect(() => {
    let active = true;
    apiFetch('/admin/analytics/status')
      .then((status) => {
        if (active) setMeta({ capabilities: status.capabilities || {}, filters: status.modules?.find((m) => m.key === moduleKey)?.filters || [], modules: status.modules || [] });
      })
      .catch(() => {
        if (active) setMeta({ capabilities: {}, filters: [], modules: [] });
      });
    return () => {
      active = false;
    };
  }, [apiFetch, moduleKey]);

  // Only the latest request may update the screen (a slow earlier response
  // never overwrites a newer period or filter).
  const load = useCallback(async () => {
    const id = ++requestId.current;
    const current = () => mounted.current && id === requestId.current;
    const fresh = freshNext.current;
    freshNext.current = false;
    setLoading(true);
    if (!realtime && !fresh) setError(null);
    try {
      const { query } = realtime ? { query: '' } : analyticsQuery(applied);
      const result = await apiFetch(`/admin/analytics/modules/${moduleKey}${refreshQuery(query, fresh)}`);
      if (!current()) return;
      setData(result);
      setError(null);
      setUpdatedAt(new Date());
      if (fresh) setRefreshResult({ ok: true, at: result.generatedAt || null });
    } catch (err) {
      if (!current()) return;
      // Real time and a failed refresh keep the figures on screen (labelled
      // with their time: the period and filters are unchanged); a report for
      // another period or filter is never left showing.
      if (!realtime && !fresh) setData(null);
      setError(analyticsErrorMessage(err) || apiErrorMessage(err));
      if (fresh) setRefreshResult({ ok: false });
    } finally {
      if (fresh) {
        refreshInFlight.current = false;
        if (mounted.current) setRefreshing(false);
      }
      if (current()) setLoading(false);
    }
  }, [apiFetch, applied, moduleKey, realtime]);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  useEffect(() => {
    setRefreshResult(null);
  }, [applied]);

  // Real time: refresh every 60 seconds (the server's real-time cache), never
  // overlapping, paused while the tab is hidden, stopped on leaving the page.
  useEffect(() => {
    if (!realtime || !autoRefresh || typeof document === 'undefined') return undefined;
    const controller = createAutoRefresh({
      intervalMs: REALTIME_REFRESH_MS,
      run: () => loadRef.current(),
      isHidden: () => document.visibilityState === 'hidden',
    });
    refresher.current = controller;
    controller.start();
    const onVisibility = () => controller.visibilityChanged();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      controller.stop();
      refresher.current = null;
    };
  }, [realtime, autoRefresh]);

  // Manual refresh: the same period, comparison and filters (the applied
  // ones), fetched fresh from the provider. Never two at once.
  const refreshNow = () => {
    if (loading || refreshInFlight.current) return;
    refreshInFlight.current = true;
    freshNext.current = true;
    setRefreshing(true);
    setRefreshResult(null);
    if (refresher.current) {
      // The controller skips a manual run while an automatic one is in
      // flight; then nothing was requested and the refresh is released.
      refresher.current.refreshNow().then((ran) => {
        if (ran) return;
        freshNext.current = false;
        refreshInFlight.current = false;
        if (mounted.current) setRefreshing(false);
      });
    } else setRefreshTick((n) => n + 1);
  };

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, filters: { ...f.filters, [key]: e.target.value } }));
  const comparing = !realtime && applied.compare !== 'none';
  const canExport = Boolean(meta?.capabilities?.export);

  const download = async (format) => {
    setExportError(null);
    setExportDone(null);
    setExporting(format);
    try {
      const { query } = realtime ? { query: '' } : analyticsQuery(applied);
      const file = await apiFetchBlob(exportPath(moduleKey, query, format));
      saveBlob(file);
      if (mounted.current) setExportDone(file.filename);
    } catch (err) {
      if (mounted.current) setExportError(analyticsErrorMessage(err) || apiErrorMessage(err));
    } finally {
      if (mounted.current) setExporting(null);
    }
  };

  const updatedText = updatedAt ? updatedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : null;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {realtime ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
          <p className="basis-full font-sans text-sm text-charcoal/80 sm:basis-auto">Activity in the last 30 minutes. Report filters do not apply to real-time data.</p>
          <button type="button" onClick={refreshNow} disabled={loading} aria-busy={refreshing} className={buttonClass}>
            {refreshing ? 'Refreshing…' : 'Refresh now'}
          </button>
          <label className="inline-flex items-center gap-2 font-sans text-sm text-charcoal">
            <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
            Refresh automatically every {REALTIME_REFRESH_MS / 1000} seconds
          </label>
          <span className="font-sans text-xs text-charcoal/70">
            {updatedText ? `Last updated ${updatedText}.` : ''} {autoRefresh ? 'Paused while this tab is hidden.' : 'Automatic refresh is off.'}
          </span>
        </div>
      ) : (
        <form
          aria-label="Report period and filters"
          noValidate
          className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card"
          onSubmit={(e) => {
            e.preventDefault();
            const { error: problem } = analyticsQuery({ ...filters, today });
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
                <input type="date" value={filters.start} max={filters.end || today} onChange={set('start')} required aria-invalid={Boolean(formError)} className={fieldClass} />
              </label>
              <label className={labelClass}>
                To
                <input type="date" value={filters.end} min={filters.start || undefined} max={today} onChange={set('end')} required aria-invalid={Boolean(formError)} className={fieldClass} />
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
          <button type="submit" disabled={loading} className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue disabled:opacity-60">
            {loading && data ? 'Updating…' : 'Apply'}
          </button>
          <button
            type="button"
            onClick={() => {
              setFilters(DEFAULT_PERIOD);
              setFormError(null);
              setApplied(DEFAULT_PERIOD);
            }}
            className={buttonClass}
          >
            Reset
          </button>
          <button type="button" onClick={refreshNow} disabled={loading} aria-busy={refreshing} className={buttonClass}>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
          {formError && (
            <p role="alert" className="basis-full font-sans text-sm text-admin-destructive">
              {formError}
            </p>
          )}
        </form>
      )}

      <RefreshStatus refreshing={refreshing} result={refreshResult} />

      {error && data && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-admin-destructive/30 bg-red-50 px-4 py-3 font-sans text-sm text-admin-destructive">
          <span>
            {error} {updatedText ? `Showing the figures from ${updatedText}.` : ''}
          </span>
        </div>
      )}
      {error && !data && !loading && (
        <div className="flex flex-col items-start gap-2">
          <StateBlock error={error} />
          <button type="button" onClick={refreshNow} className={buttonClass}>
            Try again
          </button>
        </div>
      )}

      {!realtime && (
        <div aria-live="polite" className="sr-only">
          {loading ? 'Loading the report…' : data ? 'Report loaded.' : ''}
        </div>
      )}

      {!(error && !data) && (
        <StateBlock loading={loading && !data}>
          {data?.state === 'not-connected' && <NotConnected data={data} moduleKey={moduleKey} />}
          {data?.state === 'ok' && (
            <div className={`flex min-w-0 flex-col gap-5 transition-opacity ${loading ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-sans text-xs text-charcoal/70">
                  {data.range ? `${data.range.current.startDate} to ${data.range.current.endDate}` : 'Last 30 minutes'}
                  {data.range?.previous ? ` · compared with ${data.range.previous.startDate} to ${data.range.previous.endDate}` : ''}
                  {Object.keys(data.filters || {}).length ? ` · filters: ${Object.entries(data.filters).map(([k, v]) => `${FILTER_FIELDS[k]?.label || k} ${v}`).join(', ')}` : ''}
                  {data.generatedAt ? ` · figures generated ${timeText(data.generatedAt)}` : ''}
                  {data.cached ? ' (from recent cache; use Refresh for the latest figures)' : ''}
                </p>
                {canExport && (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Export this report" aria-busy={Boolean(exporting)}>
                    <span className="font-sans text-xs font-semibold text-charcoal/75">Export:</span>
                    {EXPORT_FORMATS.map((f) => (
                      <button key={f.value} type="button" onClick={() => download(f.value)} disabled={Boolean(exporting) || loading} className="rounded-lg border border-vyoma-blue/40 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue disabled:opacity-60">
                        {exporting === f.value ? 'Preparing…' : f.label}
                        <span className="sr-only"> export of this report</span>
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
              {exportDone && (
                <p role="status" className="font-sans text-xs text-charcoal/75">
                  Downloaded {exportDone}.
                </p>
              )}
              {data.verification?.message && (
                <p role="note" className="rounded-md border border-[var(--border-subtle)] bg-sky-mist/40 px-3 py-2 font-sans text-xs text-charcoal/80">
                  <span className="font-semibold">Pending live verification: </span>
                  {data.verification.message}
                </p>
              )}
              {data.notices?.map((n) => (
                <p key={n.code} role="note" className="rounded-md border border-amber-gold/50 bg-amber-gold/10 px-3 py-2 font-sans text-sm text-charcoal">
                  {n.message}
                </p>
              ))}
              {data.sections.length === 0 && <p className="font-sans text-sm text-charcoal/75">{EMPTY_TEXT}</p>}
              {data.sections.map((section) => (
                <Section key={section.key} section={section} comparing={comparing} moduleKey={moduleKey} />
              ))}
              {data.unavailable?.length > 0 && (
                <section aria-labelledby="an-unavailable" className="rounded-md border border-dashed border-[var(--border-subtle)] bg-white p-4">
                  <h2 id="an-unavailable" className="mb-2 font-sans text-sm font-bold text-charcoal">
                    Not available in this report
                  </h2>
                  <ul className="flex flex-col gap-1.5">
                    {data.unavailable.map((u) => (
                      <li key={u.feature}>
                        <UnavailableNote reason={`${u.feature}: ${u.reason}${UNAVAILABLE_CATEGORIES[u.category] ? ` (${UNAVAILABLE_CATEGORIES[u.category]})` : ''}`} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </StateBlock>
      )}

      {moduleKey === 'reports-export' && meta?.capabilities?.schedules && <AnalyticsSchedules modules={meta.modules} />}
      {moduleKey === 'reports-export' && meta && !meta.capabilities?.schedules && (
        <p className="font-sans text-xs text-charcoal/70">Scheduled reports need the analytics schedules permission.</p>
      )}
    </div>
  );
}
