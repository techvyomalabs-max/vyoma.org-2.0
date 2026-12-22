'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage, buildQuery, formatDateTime, saveBlob } from '@/lib/departmentFormat';
import {
  OPT_OUT_SOURCES,
  SUBSCRIBER_REASON_MAX,
  SUBSCRIBER_SEARCH_MAX,
  SUBSCRIBER_STATUS_FILTERS,
  optOutBody,
  reactivationBody,
  subscriberActions,
  subscriberErrorMessage,
  subscriberListParams,
  subscriberScreenAccess,
  subscriberStatusLabel,
  validateOptOut,
  validateReactivation,
} from '@/lib/newsletterSubscribers';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Pagination } from '@/components/admin/ui/Pagination';
import { ConfirmDialog } from '@/components/admin/ui/ConfirmDialog';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';

// Newsletter subscribers: one row per email address, derived by the server
// from the original newsletter sign-up submissions (which are never
// changed). Opt-outs are kept permanently; a new sign-up after an opt-out
// does not reactivate anyone and is flagged for review. Reactivation needs
// a reason and an explicit confirmation. No email is sent from this screen.
const API = '/admin/newsletter-subscribers';
const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';
const buttonClass = 'rounded-lg px-3 py-1.5 font-sans text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue disabled:opacity-60';
const errorText = (err) => subscriberErrorMessage(err, apiErrorMessage);

function ExportActive() {
  const { apiFetchBlob } = useAdminAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const download = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const file = await apiFetchBlob(`${API}/export`);
      saveBlob(file);
      setMessage(`Downloaded ${file.filename}.`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
      <h2 className="font-sans text-sm font-bold text-charcoal">Export active subscribers</h2>
      <p className="mt-1 font-sans text-xs text-charcoal/70">
        Opted-out subscribers are never included. At most 5,000 records per export. Exports are recorded in the audit log.
      </p>
      <button type="button" onClick={download} disabled={busy} className={`${buttonClass} mt-3 bg-vyoma-blue text-white`}>
        {busy ? 'Preparing…' : 'Download CSV'}
      </button>
      {error && <p role="alert" className="mt-2 font-sans text-sm text-admin-destructive">{error}</p>}
      {message && <p role="status" className="mt-2 font-sans text-sm text-green-700">{message}</p>}
    </section>
  );
}

// The form shown under a row for an opt-out or a reactivation.
function StatusChangeForm({ row, mode, onDone, onCancel }) {
  const { apiFetch } = useAdminAuth();
  const [reason, setReason] = useState('');
  const [source, setSource] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const send = async (path, body) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(path, { method: 'POST', body });
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (mode === 'opt-out') {
      const problem = validateOptOut({ reason, source });
      if (problem) return setError(problem);
      return send(`${API}/opt-out`, optOutBody(row.email, { reason, source }));
    }
    const problem = validateReactivation({ reason, confirmed: true });
    if (problem) return setError(problem);
    setError(null);
    return setConfirming(true);
  };

  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-3 rounded-md border border-[var(--border-subtle)] bg-sky-mist/20 p-3">
      {mode === 'opt-out' && (
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Source
          <select value={source} onChange={(e) => setSource(e.target.value)} className={fieldClass}>
            <option value="">Choose…</option>
            {OPT_OUT_SOURCES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </label>
      )}
      <label className="flex min-w-[16rem] flex-1 flex-col font-sans text-xs font-semibold text-charcoal/80">
        Reason (recorded permanently)
        <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={SUBSCRIBER_REASON_MAX} className={fieldClass} />
      </label>
      <button type="submit" disabled={busy} className={`${buttonClass} ${mode === 'opt-out' ? 'bg-admin-destructive text-white' : 'bg-vyoma-blue text-white'}`}>
        {mode === 'opt-out' ? 'Record opt-out' : 'Reactivate…'}
      </button>
      <button type="button" onClick={onCancel} className={`${buttonClass} border border-[var(--border-subtle)] text-charcoal`}>
        Cancel
      </button>
      {error && <p role="alert" className="w-full font-sans text-sm text-admin-destructive">{error}</p>}
      <ConfirmDialog
        open={confirming}
        title="Reactivate this subscriber?"
        message={`${row.email} opted out${row.optOut?.at ? ` on ${formatDateTime(row.optOut.at)}` : ''}. Reactivate only if they have clearly asked to receive the newsletter again. The opt-out record is kept and this change is audited.`}
        confirmLabel="Reactivate"
        danger={false}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          send(`${API}/reactivate`, reactivationBody(row.email, { reason, confirmed: true }));
        }}
      />
    </form>
  );
}

function SubscriberRow({ row, profile, onChanged }) {
  const [mode, setMode] = useState(null);
  const { canOptOut, canReactivate } = subscriberActions(profile, row);
  return (
    <li className="border-b border-[var(--border-subtle)] px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-all font-sans text-sm font-semibold text-charcoal">{row.email}</p>
          <p className="font-sans text-xs text-charcoal/75">
            {subscriberStatusLabel(row)} · {row.submissionCount} sign-up{row.submissionCount === 1 ? '' : 's'} · first {formatDateTime(row.firstSubscribedAt)} · latest {formatDateTime(row.lastSubscribedAt)}
          </p>
          {row.optOut && (
            <p className="font-sans text-xs text-charcoal/75">
              Opted out {formatDateTime(row.optOut.at)} by {row.optOut.by?.email || 'unknown'} ({row.optOut.source}): {row.optOut.reason}
            </p>
          )}
          {row.status === 'active' && row.reactivated && (
            <p className="font-sans text-xs text-charcoal/75">
              Reactivated {formatDateTime(row.reactivated.at)} by {row.reactivated.by?.email || 'unknown'}: {row.reactivated.reason}
            </p>
          )}
        </div>
        {!mode && (canOptOut || canReactivate) && (
          <button
            type="button"
            onClick={() => setMode(canOptOut ? 'opt-out' : 'reactivate')}
            className={`${buttonClass} border border-[var(--border-subtle)] text-charcoal`}
          >
            {canOptOut ? 'Record opt-out' : 'Reactivate'}
          </button>
        )}
      </div>
      {mode && (
        <StatusChangeForm
          row={row}
          mode={mode}
          onCancel={() => setMode(null)}
          onDone={() => {
            setMode(null);
            onChanged();
          }}
        />
      )}
    </li>
  );
}

function SubscriberList({ profile }) {
  const { apiFetchWithMeta } = useAdminAuth();
  const [form, setForm] = useState({ q: '', status: '' });
  const [applied, setApplied] = useState(form);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0, limit: 25 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = subscriberListParams({ page, ...applied });
    try {
      const { data, meta } = await apiFetchWithMeta(`${API}${buildQuery(params)}`);
      setResult({ items: data, total: meta?.total ?? data.length, limit: params.limit });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [apiFetchWithMeta, applied, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-4">
      <form
        role="search"
        aria-label="Filter subscribers"
        className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setApplied(form);
        }}
      >
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Status
          <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className={fieldClass}>
            {SUBSCRIBER_STATUS_FILTERS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Search email
          <input type="search" value={form.q} onChange={(e) => setForm((f) => ({ ...f, q: e.target.value }))} maxLength={SUBSCRIBER_SEARCH_MAX} className={`${fieldClass} w-64`} />
        </label>
        <button type="submit" className={`${buttonClass} bg-vyoma-blue px-4 py-2 text-white`}>
          Search
        </button>
      </form>
      <StateBlock loading={loading} error={error} empty={!result.items.length} emptyMessage="No subscribers match.">
        <ul className="rounded-md border border-[var(--border-subtle)] bg-white shadow-card">
          {result.items.map((row) => (
            <SubscriberRow key={row.email} row={row} profile={profile} onChanged={load} />
          ))}
        </ul>
        <Pagination page={page} limit={result.limit} total={result.total} onPageChange={setPage} />
      </StateBlock>
    </div>
  );
}

function Subscribers() {
  const department = useDepartmentParam();
  const { profile } = useAdminAuth();
  if (department !== 'marketing') return <p className="font-sans text-sm text-charcoal/80">Newsletter subscribers are managed by Marketing.</p>;
  const { canList, canExport } = subscriberScreenAccess(profile);
  if (!canList && !canExport) return <p className="font-sans text-sm text-charcoal/80">Your role has no access to newsletter subscribers.</p>;
  return (
    <div className="flex flex-col gap-6">
      {canExport && <ExportActive />}
      {canList && <SubscriberList profile={profile} />}
    </div>
  );
}

export default function DepartmentSubscribersPage() {
  return (
    <DepartmentFrame
      title="Newsletter subscribers"
      description="One row per email address, built from newsletter sign-up submissions (which are never changed). Opt-outs are kept permanently; a new sign-up after an opt-out is flagged for review and never reactivates anyone automatically."
      wide
    >
      <Subscribers />
    </DepartmentFrame>
  );
}
