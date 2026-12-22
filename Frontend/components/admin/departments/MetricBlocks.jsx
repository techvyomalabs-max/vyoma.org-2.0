'use client';

import { formatMoney, formatDateTime, humanizeKey, isUnavailable, seriesByCurrency, dailyActivitySlots, barHeightPercent, indiaDay } from '@/lib/departmentFormat';

// Renders the real department dashboard API response. Every value shown is
// a value the API returned; a metric the API reports as unavailable is
// shown as "Not available" with the server's reason -- never as zero.

export function UnavailableNote({ reason, pending }) {
  return (
    <p className="font-sans text-sm text-charcoal/75">
      <span className="mr-1.5 inline-flex rounded-pill bg-sky-mist px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-charcoal/80">
        {pending ? 'Pending' : 'Not available'}
      </span>
      {reason}
    </p>
  );
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const HIDDEN_KEYS = new Set(['status']);
const isDateKey = (key) => /At$|^day$/.test(key);

function Scalar({ name, value }) {
  let text;
  if (value === null || value === undefined) text = '—';
  else if (typeof value === 'boolean') text = value ? 'Yes' : 'No';
  else if (isDateKey(name)) text = formatDateTime(value);
  else if (typeof value === 'number') text = value.toLocaleString('en-IN');
  else text = String(value);
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border-subtle)] py-1.5 last:border-0">
      <dt className="font-sans text-sm text-charcoal/80">{humanizeKey(name)}</dt>
      <dd className="font-sans text-sm font-semibold tabular-nums text-charcoal">{text}</dd>
    </div>
  );
}

// Rows with a currency are money rows: the amount is formatted in that
// row's own currency (never summed across currencies).
function RowsTable({ name, rows }) {
  if (!rows.length) return <p className="font-sans text-sm text-charcoal/70">{humanizeKey(name)}: none.</p>;
  const columns = Object.keys(rows[0]);
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-[320px] border-collapse font-sans text-sm">
        <caption className="mb-1 text-left text-xs font-bold uppercase tracking-wide text-charcoal/70">{humanizeKey(name)}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col" className="border-b border-[var(--border-subtle)] px-2 py-1.5 text-left font-semibold text-charcoal/80">
                {humanizeKey(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <tr key={i} className="odd:bg-sky-mist/20">
              {columns.map((c) => (
                <td key={c} className="px-2 py-1.5 tabular-nums text-charcoal">
                  {c === 'amount' && row.currency ? formatMoney(row.amount, row.currency) : isDateKey(c) ? formatDateTime(row[c]) : String(row[c] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MetricBody({ metric }) {
  if (isUnavailable(metric)) return <UnavailableNote reason={metric.reason} pending={metric.requirement === 'pending'} />;
  if (!isPlainObject(metric)) return <dl><Scalar name="value" value={metric} /></dl>;
  const scalars = [];
  const nested = [];
  for (const [key, value] of Object.entries(metric)) {
    if (HIDDEN_KEYS.has(key)) continue;
    if (key === 'description' && typeof value === 'string') {
      nested.unshift(
        <p key={key} className="mb-2 font-sans text-xs text-charcoal/75">
          {value}
        </p>
      );
    } else if (Array.isArray(value) && value.every(isPlainObject)) nested.push(<RowsTable key={key} name={key} rows={value} />);
    else if (Array.isArray(value)) scalars.push(<Scalar key={key} name={key} value={value.join(', ') || '—'} />);
    else if (isPlainObject(value)) {
      nested.push(
        <div key={key} className="mt-2 rounded-md border border-[var(--border-subtle)] px-3 py-2">
          <h4 className="mb-1 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{humanizeKey(key)}</h4>
          <MetricBody metric={value} />
        </div>
      );
    } else scalars.push(<Scalar key={key} name={key} value={value} />);
  }
  return (
    <div>
      {scalars.length > 0 && <dl>{scalars}</dl>}
      {nested}
    </div>
  );
}

export function MetricCard({ name, metric }) {
  return (
    <section className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" aria-labelledby={`metric-${name}`}>
      <h3 id={`metric-${name}`} className="mb-2 font-sans text-sm font-bold text-vyoma-blue-darker">
        {humanizeKey(name)}
      </h3>
      <MetricBody metric={metric} />
    </section>
  );
}

// Verified successful donations, one card per currency.
export function CurrencyTotals({ rows, label }) {
  if (!rows?.length) return <p className="font-sans text-sm text-charcoal/75">No verified donations in this period.</p>;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((row) => (
        <div key={row.currency} className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
          <div className="font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">
            {label} · {row.currency}
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold tabular-nums text-vyoma-blue-darker">{formatMoney(row.amount, row.currency)}</div>
          <div className="mt-1 font-sans text-xs text-charcoal/75">{row.donations.toLocaleString('en-IN')} verified donations</div>
        </div>
      ))}
    </div>
  );
}

// Daily verified donation activity: a simple bar chart per currency (no
// chart library), with an accessible table equivalent. One fixed slot per
// calendar day of the window (lib/departmentFormat.js dailyActivitySlots),
// so a single active day is one narrow bar, not the whole chart.
export function ActivityChart({ rows, days, asOf }) {
  const series = seriesByCurrency(rows);
  if (!series.length) return <p className="font-sans text-sm text-charcoal/75">No verified donations in the last {days} days.</p>;
  const endDay = indiaDay(asOf);
  return (
    <div className="flex flex-col gap-5">
      {series.map(({ currency, points, max }) => {
        const slots = dailyActivitySlots(points, { days, endDay });
        return (
        <figure key={currency}>
          <figcaption className="mb-2 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{currency} per day</figcaption>
          <div className="flex h-32 items-end gap-1 border-b border-[var(--border-subtle)]" aria-hidden="true">
            {slots.map((s) => (
              <div
                key={s.day}
                title={s.hasData ? `${s.day}: ${formatMoney(s.amount, currency)} (${s.donations})` : `${s.day}: none`}
                className="flex h-full min-w-[4px] flex-1 items-end"
              >
                <div className="w-full rounded-t bg-vyoma-blue" style={{ height: `${barHeightPercent(s.amount, max)}%` }} />
              </div>
            ))}
          </div>
          {slots.length > 0 && (
            <div className="mt-1 flex justify-between font-sans text-[11px] text-charcoal/70" aria-hidden="true">
              <span>{slots[0].day}</span>
              <span>{slots[slots.length - 1].day}</span>
            </div>
          )}
          {/* sr-only on a wrapper: a table cannot shrink to 1px, so an sr-only table would still widen the page. */}
          <div className="sr-only">
            <table>
              <caption>{currency} verified donations per day</caption>
              <tbody>
                {points.map((p) => (
                  <tr key={p.day}>
                    <th scope="row">{p.day}</th>
                    <td>{formatMoney(p.amount, currency)}</td>
                    <td>{p.donations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
        );
      })}
    </div>
  );
}
