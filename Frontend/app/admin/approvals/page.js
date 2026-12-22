'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { APPROVAL_TARGETS, targetByKey, statusInfo } from '@/lib/approvalWorkflow';
import { requestTargetLabel } from '@/lib/donationSchemeProposal';
import { DEPARTMENTS } from '@/lib/adminAccess';
import { apiErrorMessage, buildQuery, formatDateTime } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Pagination } from '@/components/admin/ui/Pagination';

// Super Admin approval management: GET /admin/approval-requests with
// status, department and target filters. Route access (RouteAccessGate) and
// the API itself are restricted to the Super Admin role.
const LIMIT = 25;
const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';

function ApprovalList() {
  const { apiFetchWithMeta } = useAdminAuth();
  const [filters, setFilters] = useState({ status: 'pending', department: '', targetKey: '' });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, meta } = await apiFetchWithMeta(`/admin/approval-requests${buildQuery({ page, limit: LIMIT, ...filters })}`);
      setResult({ items: data, total: meta?.total ?? data.length });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [apiFetchWithMeta, filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  const set = (key) => (e) => {
    setPage(1);
    setFilters((f) => ({ ...f, [key]: e.target.value, ...(key === 'department' ? { targetKey: '' } : {}) }));
  };
  const targets = APPROVAL_TARGETS.filter((t) => !filters.department || t.department === filters.department);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" role="group" aria-label="Filters">
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Status
          <select value={filters.status} onChange={set('status')} className={fieldClass}>
            <option value="">Any</option>
            {['pending', 'applying', 'approved', 'rejected', 'cancelled', 'stale'].map((s) => (
              <option key={s} value={s}>
                {statusInfo(s).label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Department
          <select value={filters.department} onChange={set('department')} className={fieldClass}>
            <option value="">Any</option>
            {['finance', 'marketing', 'hr'].map((d) => (
              <option key={d} value={d}>
                {DEPARTMENTS[d].label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Target
          <select value={filters.targetKey} onChange={set('targetKey')} className={fieldClass}>
            <option value="">Any</option>
            {targets.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <StateBlock loading={loading} error={error} empty={!result.items.length} emptyMessage="No requests match these filters.">
        <ul className="flex flex-col gap-2">
          {result.items.map((r) => (
            <li key={r._id}>
              <Link
                href={`/admin/approvals/${r._id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-white px-4 py-3 shadow-card hover:bg-sky-mist/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue"
              >
                <span className="font-sans text-sm text-charcoal">
                  <span className="font-semibold">{requestTargetLabel(r, targetByKey(r.targetKey))}</span>
                  <span className="block text-xs text-charcoal/75">
                    {DEPARTMENTS[r.department]?.label} · {r.requestedByEmail} · {formatDateTime(r.createdAt)}
                  </span>
                </span>
                <span className="rounded-pill bg-sky-mist px-2 py-0.5 font-sans text-xs font-semibold text-vyoma-blue">{statusInfo(r.status).label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Pagination page={page} limit={LIMIT} total={result.total} onPageChange={setPage} />
      </StateBlock>
    </div>
  );
}

export default function ApprovalRequestsPage() {
  return (
    <RequireAdminAuth>
      <div className="mx-auto mt-8 max-w-[1000px] px-4 pb-16">
        <h1 className="font-sans text-h2 font-bold text-vyoma-blue">Approval requests</h1>
        <p className="mt-1 font-sans text-sm text-charcoal/80">Department change requests awaiting a Super Admin decision.</p>
        <div className="mt-6">
          <ApprovalList />
        </div>
      </div>
    </RequireAdminAuth>
  );
}
