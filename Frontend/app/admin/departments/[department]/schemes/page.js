'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage, buildQuery, dayEndIso, dayStartIso, formatDateTime } from '@/lib/departmentFormat';
import { statusInfo } from '@/lib/approvalWorkflow';
import {
  canManageSchemes,
  hasActiveRequest,
  draftFromScheme,
  buildSchemeProposal,
  schemeRequestBody,
  isStaleSchemeConflict,
  schemeProposalErrorMessage,
  SCHEME_FIELD_LABELS,
  SCHEME_LIMITS,
  SCHEME_STATUSES,
} from '@/lib/donationSchemeProposal';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';
import { CurrencyTotals } from '@/components/admin/departments/MetricBlocks';

// Donation schemes and verified totals per currency from GET
// /admin/donations/totals. The scheme list and totals are read-only. A
// Finance session holding donation-schemes:manage may also PROPOSE changes
// to an existing scheme's name, description, note, suggested amounts,
// status and display order; each proposal is a change request applied only
// after a Super Admin approves it. Finance never writes a scheme directly,
// never changes slug, payment configuration or image, and never creates or
// deletes a scheme.
const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';

const TONE = { info: 'bg-sky-mist text-vyoma-blue', success: 'bg-green-100 text-green-800', danger: 'bg-red-100 text-red-800', warning: 'bg-amber-gold/25 text-charcoal', muted: 'bg-charcoal/10 text-charcoal' };
const inputClass = 'mt-1 w-full rounded-md border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 font-sans text-sm';

function FieldError({ text }) {
  return text ? <span className="mt-1 block font-sans text-xs text-admin-destructive">{text}</span> : null;
}

// One scheme's proposal form. `loaded` is the scheme as the user last loaded
// it (its baseVersion is what the request is bound to). On a stale-version
// conflict the edits stay on screen, submission is blocked until the user
// reloads the latest values, and then until they confirm they have reviewed
// their edits against those values. Nothing is ever rebased automatically.
function SchemeProposalForm({ initial, onSubmitted, onClose }) {
  const { apiFetch } = useAdminAuth();
  const [loaded, setLoaded] = useState(initial);
  const [draft, setDraft] = useState(() => draftFromScheme(initial));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const blocked = conflict || (needsReview && !reviewed) || hasActiveRequest(loaded);

  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  const reloadLatest = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const view = await apiFetch('/admin/donations/schemes/manage');
      const latest = (view.schemes || []).find((s) => s.slug === loaded.slug);
      if (!latest) {
        setMessage({ ok: false, text: 'This scheme no longer exists.' });
        return;
      }
      setLoaded(latest);
      setConflict(false);
      setNeedsReview(true);
      setReviewed(false);
      setMessage({ ok: true, text: 'Latest values loaded. Your edits are unchanged: compare them with the latest values below before submitting.' });
    } catch (err) {
      setMessage({ ok: false, text: apiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy || blocked) return;
    setMessage(null);
    const proposal = buildSchemeProposal(loaded, draft);
    if (proposal.errors) {
      setErrors(proposal.errors);
      return;
    }
    setErrors({});
    if (proposal.empty) {
      setMessage({ ok: false, text: 'Nothing has changed yet.' });
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/admin/approval-requests', { method: 'POST', body: schemeRequestBody(loaded, proposal.value) });
      onSubmitted(`Change request for "${loaded.name}" submitted for Super Admin review.`);
    } catch (err) {
      if (isStaleSchemeConflict(err)) setConflict(true);
      setMessage({ ok: false, text: schemeProposalErrorMessage(err, apiErrorMessage) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3" aria-label={`Propose a change to ${loaded.name}`}>
      {(needsReview || conflict) && (
        <div className="rounded-md bg-sky-mist/30 p-3 font-sans text-xs text-charcoal/80">
          <div className="mb-1 font-bold uppercase tracking-wide">Latest values {conflict ? '(as last loaded)' : ''}</div>
          <dl>
            {['name', 'description', 'note', 'amountOptions', 'status', 'displayOrder'].map((f) => (
              <div key={f} className="flex gap-2">
                <dt className="font-semibold">{SCHEME_FIELD_LABELS[f]}:</dt>
                <dd className="whitespace-pre-wrap break-words">{draftFromScheme(loaded)[f] || '—'}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <label className="font-sans text-xs font-semibold text-charcoal/80">
        {SCHEME_FIELD_LABELS.name}
        <input value={draft.name} maxLength={SCHEME_LIMITS.name} onChange={set('name')} className={inputClass} />
        <FieldError text={errors.name} />
      </label>
      <label className="font-sans text-xs font-semibold text-charcoal/80">
        {SCHEME_FIELD_LABELS.description}
        <textarea value={draft.description} maxLength={SCHEME_LIMITS.description} rows={3} onChange={set('description')} className={inputClass} />
        <FieldError text={errors.description} />
      </label>
      <label className="font-sans text-xs font-semibold text-charcoal/80">
        {SCHEME_FIELD_LABELS.note} (not shown publicly)
        <textarea value={draft.note} maxLength={SCHEME_LIMITS.note} rows={2} onChange={set('note')} className={inputClass} />
        <FieldError text={errors.note} />
      </label>
      <label className="font-sans text-xs font-semibold text-charcoal/80">
        {SCHEME_FIELD_LABELS.amountOptions} (whole rupees, separated by commas)
        <input value={draft.amountOptions} inputMode="numeric" onChange={set('amountOptions')} className={inputClass} />
        <FieldError text={errors.amountOptions} />
      </label>
      <div className="flex flex-wrap gap-3">
        <label className="font-sans text-xs font-semibold text-charcoal/80">
          {SCHEME_FIELD_LABELS.status}
          <select value={draft.status} onChange={set('status')} className={inputClass}>
            {SCHEME_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === 'active' ? 'Active (shown and accepts donations)' : 'Inactive (hidden, no new donations)'}
              </option>
            ))}
          </select>
          <FieldError text={errors.status} />
        </label>
        <label className="font-sans text-xs font-semibold text-charcoal/80">
          {SCHEME_FIELD_LABELS.displayOrder}
          <input value={draft.displayOrder} inputMode="numeric" onChange={set('displayOrder')} className={inputClass} />
          <FieldError text={errors.displayOrder} />
        </label>
      </div>
      <p className="font-sans text-xs text-charcoal/70">Slug, payment configuration and image are managed by core administrators and cannot be proposed here.</p>
      {needsReview && !conflict && (
        <label className="flex items-center gap-2 font-sans text-sm text-charcoal">
          <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
          I have reviewed my edits against the latest values.
        </label>
      )}
      {hasActiveRequest(loaded) && <p className="font-sans text-sm text-charcoal/80">A change request for this scheme is already awaiting review.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || blocked} className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-60">
          {busy ? 'Working…' : 'Submit for approval'}
        </button>
        {conflict && (
          <button type="button" onClick={reloadLatest} disabled={busy} className="rounded-lg border border-vyoma-blue/40 px-4 py-2 font-sans text-sm font-semibold text-vyoma-blue">
            Reload latest values
          </button>
        )}
        <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-charcoal/30 px-4 py-2 font-sans text-sm font-semibold">
          Close
        </button>
      </div>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`font-sans text-sm ${message.ok ? 'text-green-700' : 'text-admin-destructive'}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}

// Finance scheme management (donation-schemes:manage only): existing schemes,
// their pending change requests, and a proposal form per scheme.
function SchemeManagement() {
  const department = useDepartmentParam();
  const { apiFetch, profile } = useAdminAuth();
  const allowed = canManageSchemes(profile, department);
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setView(await apiFetch('/admin/donations/schemes/manage'));
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, [apiFetch]);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  if (!allowed) return null;
  const schemes = view?.schemes || [];

  return (
    <section aria-labelledby="manage-schemes" className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
      <h2 id="manage-schemes" className="mb-1 font-sans text-sm font-bold text-charcoal">
        Propose scheme changes
      </h2>
      <p className="mb-3 font-sans text-xs text-charcoal/75">
        Changes are applied only after a Super Admin approves them. One request per scheme can await review at a time.{' '}
        <Link href={`/admin/departments/${department}/approvals`} className="font-semibold text-vyoma-blue underline">
          Request history
        </Link>
      </p>
      {notice && (
        <p role="status" className="mb-2 font-sans text-sm text-green-700">
          {notice}
        </p>
      )}
      <StateBlock loading={!view && !error} error={error} empty={view && !schemes.length} emptyMessage="No donation schemes.">
        <ul className="flex flex-col gap-2">
          {schemes.map((s) => {
            const active = hasActiveRequest(s);
            const info = active ? statusInfo(s.activeRequest.status) : null;
            return (
              <li key={s.slug} className="rounded-md border border-[var(--border-subtle)] px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-sans text-sm">
                    <span className="font-semibold text-charcoal">{s.name}</span>{' '}
                    <span className="text-xs text-charcoal/75">
                      {s.slug} · {s.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {info && (
                      <span className={`rounded-pill px-2 py-0.5 font-sans text-xs font-semibold ${TONE[info.tone]}`} title={`Requested ${formatDateTime(s.activeRequest.createdAt)} by ${s.activeRequest.requestedByEmail}`}>
                        {info.label}
                      </span>
                    )}
                    {editing !== s.slug && (
                      <button
                        type="button"
                        disabled={active}
                        onClick={() => {
                          setNotice(null);
                          setEditing(s.slug);
                        }}
                        className="rounded-md border border-vyoma-blue/40 px-2.5 py-1 font-sans text-xs font-semibold text-vyoma-blue disabled:opacity-50"
                      >
                        Propose a change
                      </button>
                    )}
                  </div>
                </div>
                {editing === s.slug && (
                  <SchemeProposalForm
                    initial={s}
                    onClose={() => setEditing(null)}
                    onSubmitted={async (text) => {
                      setEditing(null);
                      setNotice(text);
                      await load();
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </StateBlock>
    </section>
  );
}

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

      <SchemeManagement />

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
    <DepartmentFrame title="Donation schemes" description="Scheme changes are proposed for Super Admin approval and applied only once approved. Payment configuration is reserved for core administrators.">
      <Schemes />
    </DepartmentFrame>
  );
}
