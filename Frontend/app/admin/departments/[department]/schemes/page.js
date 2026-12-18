'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage, buildQuery, dayEndIso, dayStartIso } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { DepartmentFrame } from '@/components/admin/departments/DepartmentFrame';
import { CurrencyTotals } from '@/components/admin/departments/MetricBlocks';

// Donation schemes (read-only for Finance: scheme changes need
// donations:write, which no department role can hold) and verified totals
// per currency from GET /admin/donations/totals.
const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';

function Schemes() {
  const { apiFetch } = useAdminAuth();
  const [schemes, setSchemes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({ schemeSlug: '', from: '', to: '' });
  const [totals, setTotals] = useState(null);
  const [totalsError, setTotalsError] = useState(null);

  useEffect(() => {
    apiFetch('/admin/donations/schemes')
      .then(setSchemes)
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [apiFetch]);

  const loadTotals = useCallback(
    async (f) => {
      setTotalsError(null);
      try {
        setTotals(await apiFetch(`/admin/donations/totals${buildQuery({ schemeSlug: f.schemeSlug, paidFrom: dayStartIso(f.from), paidTo: dayEndIso(f.to) })}`));
      } catch (err) {
        setTotalsError(apiErrorMessage(err));
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    loadTotals({ schemeSlug: '', from: '', to: '' });
  }, [loadTotals]);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="totals" className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
        <h2 id="totals" className="mb-3 font-sans text-sm font-bold text-charcoal">
          Verified donation totals
        </h2>
        <form
          className="mb-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (filters.from && filters.to && filters.from > filters.to) return setTotalsError('The start date must not be after the end date.');
            return loadTotals(filters);
          }}
        >
          <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
            Scheme
            <select value={filters.schemeSlug} onChange={set('schemeSlug')} className={fieldClass}>
              <option value="">All schemes</option>
              {schemes.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
            Paid from
            <input type="date" value={filters.from} onChange={set('from')} className={fieldClass} />
          </label>
          <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
            Paid to
            <input type="date" value={filters.to} onChange={set('to')} className={fieldClass} />
          </label>
          <button type="submit" className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white">
            Show totals
          </button>
        </form>
        {totalsError && (
          <p role="alert" className="mb-2 font-sans text-sm text-admin-destructive">
            {totalsError}
          </p>
        )}
        {totals && <CurrencyTotals rows={totals.byCurrency} label="Verified" />}
        <p className="mt-2 font-sans text-xs text-charcoal/70">Counted statuses: {totals?.statuses?.join(', ') ?? '—'}. Currencies are never combined.</p>
      </section>

      <StateBlock loading={loading} error={error} empty={!schemes.length} emptyMessage="No donation schemes.">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {schemes.map((s) => (
            <li key={s.slug} className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
              <div className="font-sans text-sm font-bold text-charcoal">{s.name}</div>
              <div className="mt-1 font-sans text-xs text-charcoal/75">
                {s.slug} · {s.status}
              </div>
            </li>
          ))}
        </ul>
      </StateBlock>
    </div>
  );
}

export default function FinanceSchemesPage() {
  return (
    <DepartmentFrame title="Donation schemes" description="Read-only. Changing a scheme is reserved for core administrators.">
      <Schemes />
    </DepartmentFrame>
  );
}
