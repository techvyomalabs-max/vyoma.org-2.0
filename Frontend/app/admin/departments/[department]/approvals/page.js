'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import Link from 'next/link';
import { targetsFor, targetByKey, initialProposal, statusInfo, canCancel } from '@/lib/approvalWorkflow';
import { requestTargetLabel } from '@/lib/donationSchemeProposal';
import { apiErrorMessage, buildQuery, formatDateTime } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Pagination } from '@/components/admin/ui/Pagination';
import { ConfirmDialog } from '@/components/admin/ui/ConfirmDialog';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';
import { GenericValueEditor } from '@/components/admin/departments/GenericValueEditor';

// Department change requests (POST/GET /admin/approval-requests, POST
// /:id/cancel). A Super Admin reviews and decides; departments never
// approve. Proposed values are validated by the server.
const LIMIT = 20;
const TONE = { info: 'bg-sky-mist text-vyoma-blue', success: 'bg-green-100 text-green-800', danger: 'bg-red-100 text-red-800', warning: 'bg-amber-gold/25 text-charcoal', muted: 'bg-charcoal/10 text-charcoal' };

async function readCurrent(apiFetch, target) {
  if (target.kind === 'settings') {
    const settings = await apiFetch('/admin/settings');
    return Object.prototype.hasOwnProperty.call(settings, target.field) ? { known: true, value: settings[target.field] } : { known: false };
  }
  const view = await apiFetch(`/admin/content?type=${encodeURIComponent(target.type)}`);
  const working = view.draftData ?? view.data ?? {};
  const value = Object.fromEntries(target.sections.filter((s) => s in working).map((s) => [s, working[s]]));
  return Object.keys(value).length ? { known: true, value } : { known: false };
}

function NewRequest({ department, onCreated }) {
  const { apiFetch, profile } = useAdminAuth();
  // Keyed targets (donation schemes) are proposed from their own screen.
  const allTargets = targetsFor(profile, department);
  const targets = allTargets.filter((t) => !t.keyed);
  const keyedTargets = allTargets.filter((t) => t.keyed);
  const [targetKey, setTargetKey] = useState('');
  const [current, setCurrent] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const target = targetByKey(targetKey);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setCurrent(null);
    setProposal(null);
    readCurrent(apiFetch, target)
      .catch(() => ({ known: false }))
      .then((result) => {
        if (cancelled) return;
        setCurrent(result);
        setProposal(initialProposal(target, result.known ? result.value : undefined));
      });
    return () => {
      cancelled = true;
    };
  }, [apiFetch, target]);

  const submit = async (e) => {
    e.preventDefault();
    if (!target || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await apiFetch('/admin/approval-requests', { method: 'POST', body: { targetKey, proposedValue: proposal } });
      setMessage({ ok: true, text: 'Change request submitted for Super Admin review.' });
      setTargetKey('');
      onCreated();
    } catch (err) {
      setMessage({ ok: false, text: apiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const schemeNotice = keyedTargets.some((t) => t.key === 'finance.donation-scheme') ? (
    <p className="font-sans text-sm text-charcoal/75">
      Donation scheme changes are proposed from the{' '}
      <Link href={`/admin/departments/${department}/schemes`} className="font-semibold text-vyoma-blue underline">
        Donation schemes
      </Link>{' '}
      screen.
    </p>
  ) : null;

  if (!targets.length) return schemeNotice || <p className="font-sans text-sm text-charcoal/75">Your role cannot submit change requests yet.</p>;

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" aria-label="New change request">
      {schemeNotice}
      <label className="flex max-w-md flex-col font-sans text-xs font-semibold text-charcoal/80">
        What do you want to change?
        <select value={targetKey} onChange={(e) => setTargetKey(e.target.value)} className="mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 text-sm">
          <option value="">Choose…</option>
          {targets.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {target && !current && <p className="font-sans text-sm text-charcoal/75">Loading the current value…</p>}
      {target && current && (
        <>
          <div className="rounded-md bg-sky-mist/30 p-3">
            <h3 className="mb-1 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">Current value</h3>
            {current.known ? (
              <GenericValueEditor value={current.value} onChange={() => {}} path="current" readOnly />
            ) : (
              <p className="font-sans text-sm text-charcoal/75">Not visible to your role. Your proposal will be reviewed against the current value by a Super Admin.</p>
            )}
          </div>
          <div>
            <h3 className="mb-1 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">Proposed value</h3>
            <GenericValueEditor value={proposal} onChange={setProposal} path="proposal" />
          </div>
          <button type="submit" disabled={busy} className="self-start rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-60">
            {busy ? 'Submitting…' : 'Submit for approval'}
          </button>
        </>
      )}
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`font-sans text-sm ${message.ok ? 'text-green-700' : 'text-admin-destructive'}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}

function Requests() {
  const department = useDepartmentParam();
  const { apiFetch, apiFetchWithMeta } = useAdminAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [result, setResult] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [actionError, setActionError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, meta } = await apiFetchWithMeta(`/admin/approval-requests${buildQuery({ page, limit: LIMIT, status })}`);
      setResult({ items: data, total: meta?.total ?? data.length });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [apiFetchWithMeta, page, status]);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async () => {
    const request = cancelTarget;
    setCancelTarget(null);
    setActionError(null);
    try {
      await apiFetch(`/admin/approval-requests/${request._id}/cancel`, { method: 'POST', body: {} });
      await load();
    } catch (err) {
      setActionError(apiErrorMessage(err));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <NewRequest department={department} onCreated={load} />
      <section aria-labelledby="history" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="history" className="font-sans text-sm font-bold text-charcoal">
            Request history
          </h2>
          <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
            Status
            <select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} className="mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 text-sm">
              <option value="">Any</option>
              {['pending', 'applying', 'approved', 'rejected', 'cancelled', 'stale'].map((s) => (
                <option key={s} value={s}>
                  {statusInfo(s).label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {actionError && (
          <p role="alert" className="font-sans text-sm text-admin-destructive">
            {actionError}
          </p>
        )}
        <StateBlock loading={loading} error={error} empty={!result.items.length} emptyMessage="No change requests yet.">
          <ul className="flex flex-col gap-2">
            {result.items.map((r) => {
              const info = statusInfo(r.status);
              return (
                <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-white px-4 py-3 shadow-card">
                  <div className="font-sans text-sm text-charcoal">
                    <div className="font-semibold">{requestTargetLabel(r, targetByKey(r.targetKey))}</div>
                    <div className="text-xs text-charcoal/75">
                      Requested {formatDateTime(r.createdAt)} by {r.requestedByEmail}
                      {r.reviewedAt ? ` · reviewed ${formatDateTime(r.reviewedAt)}` : ''}
                      {r.decisionNote ? ` · note: ${r.decisionNote}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-pill px-2 py-0.5 font-sans text-xs font-semibold ${TONE[info.tone]}`}>{info.label}</span>
                    {canCancel(r) && (
                      <button type="button" onClick={() => setCancelTarget(r)} className="rounded-md border border-charcoal/30 px-2.5 py-1 font-sans text-xs font-semibold">
                        Cancel
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination page={page} limit={LIMIT} total={result.total} onPageChange={setPage} />
        </StateBlock>
      </section>
      <ConfirmDialog
        open={!!cancelTarget}
        title="Cancel this change request?"
        message="The request will no longer be reviewed. You can submit a new one later."
        confirmLabel="Cancel request"
        onConfirm={cancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}

export default function DepartmentApprovalsPage() {
  return (
    <DepartmentFrame title="Change requests" description="Sensitive changes are proposed here and applied only after a Super Admin approves the exact proposal.">
      <Requests />
    </DepartmentFrame>
  );
}
