'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { DEPARTMENT_FORM_FILTERS } from '@/lib/adminAccess';
import { apiErrorMessage, buildQuery } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Pagination } from '@/components/admin/ui/Pagination';
import { SubmissionList } from '@/components/admin/forms/SubmissionList';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';

// Department-scoped submissions: GET /admin/forms. The server applies the
// department scope before search, counting and pagination; `q` searches
// name, email, subject and organisation only. Opening a submission uses the
// existing detail screen (status and note updates only, scope-checked by
// the server). Historical classifications are never changed here.
const LIMIT = 25;
const MAX_SEARCH = 100;
const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';

function Enquiries() {
  const department = useDepartmentParam();
  const contract = DEPARTMENT_FORM_FILTERS[department] || { categories: [], formKeys: [] };
  const { apiFetchWithMeta } = useAdminAuth();
  const [form, setForm] = useState({ filter: '', status: '', q: '' });
  const [applied, setApplied] = useState(form);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [kind, value] = applied.filter ? applied.filter.split(':') : [];
    try {
      const { data, meta } = await apiFetchWithMeta(
        `/admin/forms${buildQuery({
          page,
          limit: LIMIT,
          status: applied.status,
          q: applied.q.trim(),
          ...(kind === 'category' ? { category: value } : {}),
          ...(kind === 'formKey' ? { formKey: value } : {}),
        })}`
      );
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

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="flex flex-col gap-4">
      <form
        role="search"
        aria-label="Filter submissions"
        className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setApplied(form);
        }}
      >
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Type
          <select value={form.filter} onChange={set('filter')} className={fieldClass}>
            <option value="">All in my department</option>
            {contract.categories.map((c) => (
              <option key={c.value} value={`category:${c.value}`}>
                {c.label}
              </option>
            ))}
            {contract.formKeys.map((f) => (
              <option key={f.value} value={`formKey:${f.value}`}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Status
          <select value={form.status} onChange={set('status')} className={fieldClass}>
            <option value="">Any</option>
            <option value="new">New</option>
            <option value="handled">Handled</option>
          </select>
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Search name, email, subject or organisation
          <input type="search" value={form.q} onChange={set('q')} maxLength={MAX_SEARCH} className={`${fieldClass} w-64`} />
        </label>
        <button type="submit" className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white">
          Search
        </button>
      </form>
      {department === 'marketing' && (
        <p className="font-sans text-xs text-charcoal/75">Newsletter figures are sign-up form submissions, not a count of active subscribers.</p>
      )}
      <StateBlock loading={loading} error={error} empty={!result.items.length} emptyMessage="No submissions match.">
        <SubmissionList items={result.items} />
        <Pagination page={page} limit={LIMIT} total={result.total} onPageChange={setPage} />
      </StateBlock>
    </div>
  );
}

export default function DepartmentEnquiriesPage() {
  return (
    <DepartmentFrame title="Enquiries" description="Submissions within your department's scope. You can update status and add notes; classifications are never changed." wide>
      <Enquiries />
    </DepartmentFrame>
  );
}
