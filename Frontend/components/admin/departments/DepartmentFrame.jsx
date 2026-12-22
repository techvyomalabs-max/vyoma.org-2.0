'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { DEPARTMENTS, isDepartmentKey } from '@/lib/adminAccess';
import { apiErrorMessage, buildQuery, dayEndIso, dayStartIso, saveBlob, validateExportRange } from '@/lib/departmentFormat';

// Page frame for every department screen: authentication, the department
// taken from the route (route access is enforced by RouteAccessGate; every
// API call is authorised on the server), and a consistent heading.
export function useDepartmentParam() {
  const params = useParams();
  const value = Array.isArray(params?.department) ? params.department[0] : params?.department;
  return isDepartmentKey(value) ? value : null;
}

export function DepartmentFrame({ title, description, children, wide = false }) {
  const department = useDepartmentParam();
  return (
    <RequireAdminAuth>
      <div className={`mx-auto mt-8 min-w-0 ${wide ? 'max-w-[1200px]' : 'max-w-[1000px]'} px-4 pb-16`}>
        {department && (
          <p className="font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{DEPARTMENTS[department].title}</p>
        )}
        <h1 className="font-sans text-h2 font-bold text-vyoma-blue">{title}</h1>
        {description && <p className="mt-1 max-w-3xl font-sans text-sm text-charcoal/80">{description}</p>}
        <div className="mt-6">{department ? children : <p className="font-sans text-sm text-charcoal/80">Unknown department.</p>}</div>
      </div>
    </RequireAdminAuth>
  );
}

// Scoped CSV export control. The date range is checked here for an
// immediate message and enforced again by the server, which also applies
// the department scope and the record limit.
export function ExportControl({ label, path, extraParams }) {
  const { apiFetchBlob } = useAdminAuth();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const id = path.replace(/[^a-z0-9]+/gi, '-');

  const download = async () => {
    const problem = validateExportRange(from, to);
    setDone(null);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const file = await apiFetchBlob(`${path}${buildQuery({ dateFrom: dayStartIso(from), dateTo: dayEndIso(to), ...extraParams })}`);
      saveBlob(file);
      setDone(`Downloaded ${file.filename}.`);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
      <legend className="px-1 font-sans text-sm font-bold text-charcoal">{label}</legend>
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={`${id}-from`} className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          From
          <input id={`${id}-from`} type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 rounded-md border border-[var(--border-subtle)] px-2 py-1.5 text-sm" />
        </label>
        <label htmlFor={`${id}-to`} className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          To
          <input id={`${id}-to`} type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 rounded-md border border-[var(--border-subtle)] px-2 py-1.5 text-sm" />
        </label>
        <button
          type="button"
          onClick={download}
          disabled={busy}
          className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white hover:bg-vyoma-blue-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue disabled:opacity-60"
        >
          {busy ? 'Preparing…' : 'Download CSV'}
        </button>
      </div>
      <p className="mt-2 font-sans text-xs text-charcoal/70">At most 366 days and 5,000 records per export. Exports are recorded in the audit log.</p>
      {error && (
        <p role="alert" className="mt-2 font-sans text-sm text-admin-destructive">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="mt-2 font-sans text-sm text-green-700">
          {done}
        </p>
      )}
    </fieldset>
  );
}
