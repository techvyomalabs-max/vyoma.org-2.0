'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { targetByKey, statusInfo, decisionState, decisionBody } from '@/lib/approvalWorkflow';
import { requestTargetLabel, schemeReviewRows } from '@/lib/donationSchemeProposal';
import { DEPARTMENTS } from '@/lib/adminAccess';
import { apiErrorMessage, formatDateTime } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { ConfirmDialog } from '@/components/admin/ui/ConfirmDialog';
import { GenericValueEditor } from '@/components/admin/departments/GenericValueEditor';

// Super Admin review of one change request.
// - Current and proposed values side by side (current value from the
//   server's review data). Donation scheme requests show a field-by-field
//   before/after table for the named scheme, with its other fields
//   (including payment configuration) as read-only context.
// - Approve/reject send the fingerprint of the request AS LOADED; if the
//   request changed meanwhile the server refuses it (FINGERPRINT_MISMATCH).
// - One decision at a time: the buttons lock while a decision is in flight.
// - APPROVAL_APPLY_UNRESOLVED locks all decisions until the request is
//   reloaded and the server shows it settled (no longer 'applying').
// Field-by-field before/after for a donation scheme request. "Before" is the
// scheme's CURRENT value from the server's review data, so a change made
// since the request was submitted is visible here (and the request is then
// out of date: approving it applies nothing).
function SchemeReview({ request }) {
  const rows = schemeReviewRows(request.currentValue, request.proposedValue);
  return (
    <section className="overflow-x-auto rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" aria-labelledby="scheme-diff">
      <h3 id="scheme-diff" className="mb-2 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">
        Scheme {request.targetRef}: current and proposed values
      </h3>
      {request.currentValue == null && <p className="mb-2 font-sans text-sm text-admin-destructive">The scheme could not be found. Approving will not apply anything.</p>}
      <table className="w-full border-collapse font-sans text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-charcoal/70">
            <th scope="col" className="border-b border-[var(--border-subtle)] py-1.5 pr-3">Field</th>
            <th scope="col" className="border-b border-[var(--border-subtle)] py-1.5 pr-3">Current</th>
            <th scope="col" className="border-b border-[var(--border-subtle)] py-1.5">Proposed</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.field} className={row.changed ? 'bg-amber-gold/15' : ''}>
              <th scope="row" className="border-b border-[var(--border-subtle)] py-1.5 pr-3 text-left align-top font-semibold text-charcoal">
                {row.label}
                {row.proposed ? (row.changed ? ' (changed)' : ' (unchanged)') : ''}
              </th>
              <td className="whitespace-pre-wrap break-words border-b border-[var(--border-subtle)] py-1.5 pr-3 align-top text-charcoal/80">{row.before}</td>
              <td className="whitespace-pre-wrap break-words border-b border-[var(--border-subtle)] py-1.5 align-top text-charcoal">{row.proposed ? row.after : <span className="text-charcoal/60">not part of this request</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Review() {
  const { apiFetch } = useAdminAuth();
  const params = useParams();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [inFlight, setInFlight] = useState(false);
  const [unresolved, setUnresolved] = useState(false);
  const [message, setMessage] = useState(null);
  const [confirm, setConfirm] = useState(null); // 'approve' | 'reject'
  const [note, setNote] = useState('');
  const lock = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loaded = await apiFetch(`/admin/approval-requests/${encodeURIComponent(params.id)}`);
      setRequest(loaded);
      // The unresolved lock clears only once the server shows it settled.
      if (loaded.status !== 'applying') setUnresolved(false);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [apiFetch, params.id]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (action) => {
    if (lock.current || !request) return;
    lock.current = true;
    setInFlight(true);
    setMessage(null);
    try {
      await apiFetch(`/admin/approval-requests/${request._id}/${action}`, {
        method: 'POST',
        body: decisionBody(request, action === 'reject' ? note : undefined),
      });
      // Show the server's settled state (status, review data) after a decision.
      await load();
      setMessage({ ok: true, text: action === 'approve' ? 'Approved and applied.' : 'Rejected.' });
    } catch (err) {
      if (err.code === 'APPROVAL_APPLY_UNRESOLVED') setUnresolved(true);
      setMessage({ ok: false, text: apiErrorMessage(err) });
      if (err.code !== 'APPROVAL_APPLY_UNRESOLVED') await load();
    } finally {
      lock.current = false;
      setInFlight(false);
    }
  };

  const state = decisionState(request, { inFlight, unresolved });
  const target = request ? targetByKey(request.targetKey) : null;
  const info = request ? statusInfo(request.status) : null;

  return (
    <StateBlock loading={loading && !request} error={error}>
      {request && (
        <div className="flex flex-col gap-4">
          <Link href="/admin/approvals" className="font-sans text-sm font-semibold text-vyoma-blue hover:underline">
            ← All requests
          </Link>
          <div className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
            <h2 className="font-sans text-lg font-bold text-vyoma-blue-darker">{requestTargetLabel(request, target)}</h2>
            <p className="mt-1 font-sans text-sm text-charcoal/80">
              {DEPARTMENTS[request.department]?.label} · requested by {request.requestedByEmail} on {formatDateTime(request.createdAt)}
            </p>
            <p className="mt-1 font-sans text-sm">
              Status: <strong>{info.label}</strong>
              {request.staleReason ? ` (${request.staleReason})` : ''}
            </p>
            {request.isCurrent === false && request.status === 'pending' && (
              <p role="alert" className="mt-2 rounded-md bg-amber-gold/15 px-3 py-2 font-sans text-sm">
                The target has changed since this request was made. Approving will mark it out of date instead of applying it.
              </p>
            )}
          </div>
          {target?.kind === 'donation-scheme' ? (
            <SchemeReview request={request} />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <section className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" aria-labelledby="current">
                <h3 id="current" className="mb-2 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">
                  Current value
                </h3>
                <GenericValueEditor value={request.currentValue ?? null} onChange={() => {}} path="current" readOnly />
              </section>
              <section className="rounded-md border border-vyoma-blue/30 bg-white p-4 shadow-card" aria-labelledby="proposed">
                <h3 id="proposed" className="mb-2 font-sans text-xs font-bold uppercase tracking-wide text-vyoma-blue">
                  Proposed value
                </h3>
                <GenericValueEditor value={request.proposedValue} onChange={() => {}} path="proposed" readOnly />
              </section>
            </div>
          )}

          <div className="flex flex-col gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
            {!state.allowed && state.reason && <p className="font-sans text-sm text-charcoal/80">{state.reason}</p>}
            {unresolved && (
              <button type="button" onClick={load} className="self-start rounded-md border border-vyoma-blue/40 px-3 py-1 font-sans text-sm font-semibold text-vyoma-blue">
                Reload request
              </button>
            )}
            {state.allowed && (
              <>
                <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
                  Note for rejection (optional, shown to the department)
                  <textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-1 rounded-md border border-[var(--border-subtle)] px-2 py-1.5 text-sm" />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setConfirm('approve')} disabled={inFlight} className="rounded-lg bg-admin-success px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-50">
                    Approve and apply
                  </button>
                  <button type="button" onClick={() => setConfirm('reject')} disabled={inFlight} className="rounded-lg bg-admin-destructive px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-50">
                    Reject
                  </button>
                </div>
              </>
            )}
            {message && (
              <p role={message.ok ? 'status' : 'alert'} className={`font-sans text-sm ${message.ok ? 'text-green-700' : 'text-admin-destructive'}`}>
                {message.text}
              </p>
            )}
          </div>

          <ConfirmDialog
            open={!!confirm}
            danger={confirm === 'reject'}
            title={confirm === 'approve' ? 'Approve and apply this change?' : 'Reject this request?'}
            message={
              confirm === 'approve'
                ? 'The proposed value you reviewed is applied immediately. If the request or its target changed since you loaded it, nothing is applied.'
                : 'The department will see that the request was rejected.'
            }
            confirmLabel={confirm === 'approve' ? 'Approve' : 'Reject'}
            onConfirm={() => {
              const action = confirm;
              setConfirm(null);
              decide(action);
            }}
            onCancel={() => setConfirm(null)}
          />
        </div>
      )}
    </StateBlock>
  );
}

export default function ApprovalReviewPage() {
  return (
    <RequireAdminAuth>
      <div className="mx-auto mt-8 max-w-[1100px] px-4 pb-16">
        <h1 className="font-sans text-h2 font-bold text-vyoma-blue">Review change request</h1>
        <div className="mt-6">
          <Review />
        </div>
      </div>
    </RequireAdminAuth>
  );
}
