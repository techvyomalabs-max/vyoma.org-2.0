'use client';

import { useState } from 'react';
import { useContentEditor } from '@/lib/useContentEditor';
import { Tabs } from '@/components/admin/ui/Tabs';
import { ConfirmDialog } from '@/components/admin/ui/ConfirmDialog';
import { SectionEditorHeader } from '@/components/admin/cms/SectionEditorHeader';
import { Button } from '@/components/common/Button';
import { RevisionSafetyNotices, restoreConfirmationMessage } from '@/components/admin/cms/RevisionSafetyNotices';

// Generic structured page editor shell — the same shape proven on Home
// (Phase B), parameterized so About/Our Work/Impact/Credibility/Join Us
// don't each reimplement the header/tabs/actions/revision-history UI.
// `pageLabel`: shown as the H1. `type`: the Content type key.
// `sections`: [{ key, label, description, publicPath, Form }] — `key` is
// the field within this type's data object; `Form` gets {value, onChange}.
// `validate(data, baseline)`: optional, returns an error string or null.
// `baseline` (QA Bug 19 Stage 5D) is supplied by useContentEditor's own
// saveDraft/publish, each with its own operation-specific value — see that
// hook's own header comment on saveDraft for the exact policy.
export function ContentEditorShell({ pageLabel, type, sections, validate }) {
  const {
    doc,
    draftValue,
    setSectionValue,
    revisions,
    loading,
    error,
    busy,
    saveDraft,
    publish,
    unpublish,
    restore,
    conflict,
    reloadLatest,
    keepEditsAgainstLatest,
    pendingDepartmentDrafts,
  } = useContentEditor(type);
  const [activeTab, setActiveTab] = useState(sections[0].key);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(null);

  const section = sections.find((s) => s.key === activeTab);

  return (
    <div className="mx-auto mt-8 max-w-[900px] px-4 pb-16">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-sans text-h2 font-bold text-vyoma-blue">{pageLabel}</h1>
          {doc && (
            <div className="mt-1 flex flex-wrap items-center gap-2 font-sans text-sm text-charcoal/75">
              <span>Status:</span>
              <span className="inline-flex items-center rounded-pill bg-sky-mist px-2.5 py-0.5 text-xs font-bold capitalize text-vyoma-blue">
                {doc.status}
              </span>
              {doc.draftData != null && (
                <span className="inline-flex items-center rounded-pill bg-amber-gold/20 px-2.5 py-0.5 text-xs font-semibold text-charcoal">
                  Unpublished draft changes pending
                </span>
              )}
            </div>
          )}
        </div>
        {/* UI-10: converted to the shared Button component -- Save draft
            (Primary/solid: the routine, frequent action), Publish
            (admin-success: this IS the "Approve"-shaped action here, the
            one that makes a draft live), Unpublish (admin-destructive:
            it's reversible by republishing, but visually it's the "takes
            something off the live site" action, same family as delete).
            `loading` reuses the EXISTING `busy` state this component
            already had -- no new async state introduced, and the exact
            same dynamic label ("Saving…"/"Publishing…"/"Unpublishing…")
            is preserved unchanged, now shown alongside the spinner rather
            than instead of it. The onClick handlers, disabled timing, and
            the Unpublish button's existing confirm-dialog trigger flow are
            byte-for-byte unchanged. */}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="solid"
            disabled={busy === 'draft'}
            loading={busy === 'draft'}
            onClick={() => saveDraft(validate)}
          >
            {busy === 'draft' ? 'Saving…' : 'Save draft'}
          </Button>
          <Button
            type="button"
            variant="admin-success"
            disabled={busy === 'publish'}
            loading={busy === 'publish'}
            onClick={() => publish(validate)}
          >
            {busy === 'publish' ? 'Publishing…' : 'Publish'}
          </Button>
          <Button
            type="button"
            variant="admin-destructive"
            disabled={busy === 'unpublish'}
            loading={busy === 'unpublish'}
            onClick={() => setConfirmUnpublish(true)}
          >
            {busy === 'unpublish' ? 'Unpublishing…' : 'Unpublish'}
          </Button>
        </div>
      </div>

      {loading && <p className="font-sans text-sm text-charcoal/60">Loading…</p>}
      {error && <p className="font-sans text-sm text-red-600">{error}</p>}
      <RevisionSafetyNotices
        pendingDepartmentDrafts={pendingDepartmentDrafts}
        conflict={conflict}
        busy={busy}
        onReloadLatest={reloadLatest}
        onKeepEdits={keepEditsAgainstLatest}
      />

      {!loading && draftValue && (
        <>
          <Tabs tabs={sections.map((s) => ({ key: s.key, label: s.label }))} active={activeTab} onChange={setActiveTab} />

          <SectionEditorHeader
            pageName={pageLabel}
            sectionName={section.label}
            description={section.description}
            publicPath={section.publicPath}
          />

          <div className="mb-8">
            <section.Form value={draftValue[section.key]} onChange={(v) => setSectionValue(section.key, v)} />
          </div>

          <div className="rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
            <h2 className="mb-3 font-sans text-sm font-bold text-charcoal">Revision history</h2>
            {!revisions.length && <p className="font-sans text-sm text-charcoal/75">No revisions yet — publish once to create the first one.</p>}
            <ul className="flex flex-col gap-2">
              {revisions.map((r) => (
                <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] px-3.5 py-2.5 transition-colors hover:bg-sky-mist/30">
                  <span className="flex flex-wrap items-center gap-2 font-sans text-sm text-charcoal">
                    <span className="rounded-pill bg-sky-mist px-2 py-0.5 text-xs font-bold text-vyoma-blue">v{r.version}</span>
                    <span className="font-semibold">{r.action}</span>
                    <span className="text-charcoal/70">· {new Date(r.createdAt).toLocaleString()}</span>
                    <span className="text-charcoal/70">· {r.publishedByEmail}</span>
                  </span>
                  <button
                    type="button"
                    disabled={busy === r._id}
                    // The confirmation token is captured from the state shown NOW
                    // (the one the user reviews in the dialog), never re-read later.
                    onClick={() => setConfirmRestore({ ...r, reviewedToken: pendingDepartmentDrafts?.confirmationToken })}
                    className="cursor-pointer rounded-md border border-vyoma-blue/30 bg-white px-2.5 py-1 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-soft-blue disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
                  >
                    {busy === r._id ? 'Restoring…' : 'Restore'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmUnpublish}
        title={`Unpublish ${pageLabel}?`}
        message="It will stop appearing on the public site immediately. Its content is kept and can be republished later."
        confirmLabel="Unpublish"
        onConfirm={() => {
          setConfirmUnpublish(false);
          unpublish();
        }}
        onCancel={() => setConfirmUnpublish(false)}
      />
      <ConfirmDialog
        open={!!confirmRestore}
        title={confirmRestore ? `Restore version ${confirmRestore.version}?` : ''}
        message={restoreConfirmationMessage(pendingDepartmentDrafts)}
        confirmLabel="Restore"
        onConfirm={() => {
          restore(confirmRestore, confirmRestore.reviewedToken);
          setConfirmRestore(null);
        }}
        onCancel={() => setConfirmRestore(null)}
      />
    </div>
  );
}
