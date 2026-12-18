'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage, buildQuery, dayEndIso, dayStartIso, formatDateTime, formatMoney } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Pagination } from '@/components/admin/ui/Pagination';
import { DepartmentFrame } from '@/components/admin/departments/DepartmentFrame';

// Finance transaction list: GET /admin/donations (Finance view, read-only).
// Status values are the existing donation statuses; "verified" means
// paid_verified or receipt_sent only. There are no refund, status, resend
// or receipt-regeneration controls: Finance has no such permission.
const STATUSES = ['initiated', 'order_created', 'paid_verified', 'receipt_sent', 'failed', 'cancelled', 'verification_failed'];
const LIMIT = 25;
const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';

function Transactions() {
  const { apiFetch, apiFetchWithMeta } = useAdminAuth();
  const [filters, setFilters] = useState({ status: '', verified: '', currency: '', schemeSlug: '', from: '', to: '' });
  const [applied, setApplied] = useState(filters);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0 });
  const [schemes, setSchemes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    apiFetch('/admin/donations/schemes').then(setSchemes).catch(() => setSchemes([]));
  }, [apiFetch]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = buildQuery({
        page,
        limit: LIMIT,
        status: applied.status,
        verified: applied.verified,
        currency: applied.currency,
        schemeSlug: applied.schemeSlug,
        dateFrom: dayStartIso(applied.from),
        dateTo: dayEndIso(applied.to),
      });
      const { data, meta } = await apiFetchWithMeta(`/admin/donations${query}`);
      setResult({ items: data, total: meta?.total ?? data.length });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [apiFetchWithMeta, applied, page]);

  useEffect(() => {
    load();
  }, [load]);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const submit = (e) => {
    e.preventDefault();
    if (filters.from && filters.to && filters.from > filters.to) {
      setError('The start date must not be after the end date.');
      return;
    }
    setPage(1);
    setApplied({ ...filters, currency: filters.currency.trim().toUpperCase() });
  };

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" aria-label="Transaction filters">
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Status
          <select value={filters.status} onChange={set('status')} className={fieldClass}>
            <option value="">Any</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Verified payment
          <select value={filters.verified} onChange={set('verified')} className={fieldClass}>
            <option value="">Any</option>
            <option value="true">Verified only</option>
            <option value="false">Not verified</option>
          </select>
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Currency
          <input value={filters.currency} onChange={set('currency')} placeholder="INR" maxLength={3} className={`${fieldClass} w-20 uppercase`} />
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Scheme
          <select value={filters.schemeSlug} onChange={set('schemeSlug')} className={fieldClass}>
            <option value="">Any</option>
            {schemes.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
                {s.status === 'inactive' ? ' (inactive)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Created from
          <input type="date" value={filters.from} onChange={set('from')} className={fieldClass} />
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Created to
          <input type="date" value={filters.to} onChange={set('to')} className={fieldClass} />
        </label>
        <button type="submit" className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white hover:bg-vyoma-blue-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue">
          Apply filters
        </button>
      </form>

      <StateBlock loading={loading} error={error} empty={!result.items.length} emptyMessage="No transactions match these filters.">
        <div className="overflow-x-auto rounded-md border border-[var(--border-subtle)] bg-white shadow-card">
          <table className="w-full min-w-[720px] border-collapse font-sans text-sm">
            <thead className="bg-sky-mist/40">
              <tr>
                {['Created', 'Donor', 'Scheme', 'Amount', 'Status', 'Receipt', ''].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 text-left font-semibold text-charcoal/80">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.items.map((d) => (
                <tr key={d._id} className="border-t border-[var(--border-subtle)]">
                  <td className="px-3 py-2">{formatDateTime(d.createdAt)}</td>
                  <td className="px-3 py-2">{d.donorName || '—'}</td>
                  <td className="px-3 py-2">{d.schemeSlug}</td>
                  <td className="px-3 py-2 tabular-nums">{formatMoney(d.amount, d.currency)}</td>
                  <td className="px-3 py-2">
                    {d.status}
                    {d.verified && <span className="ml-1.5 rounded-pill bg-green-100 px-1.5 py-0.5 text-[11px] font-semibold text-green-800">verified</span>}
                  </td>
                  <td className="px-3 py-2">{d.receipt?.issued ? d.receipt.receiptNo : d.verified ? 'Not issued yet' : '—'}</td>
                  <td className="px-3 py-2">
                    <Link href={`/admin/departments/finance/transactions/${d._id}`} className="font-semibold text-vyoma-blue hover:underline">
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} limit={LIMIT} total={result.total} onPageChange={setPage} />
      </StateBlock>
    </div>
  );
}

export default function FinanceTransactionsPage() {
  return (
    <DepartmentFrame title="Transactions" description="Donation transactions (read-only). Totals elsewhere count verified payments only and are always shown per currency." wide>
      <Transactions />
    </DepartmentFrame>
  );
}
