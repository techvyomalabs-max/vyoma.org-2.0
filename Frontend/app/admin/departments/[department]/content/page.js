'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { changeRequestHref, CHANGE_REQUEST_UNAVAILABLE_MESSAGE } from '@/lib/adminAccess';
import { summariseContentCoverage, missingPageLabel, MISSING_PAGES_HEADING } from '@/lib/contentCoverage';
import { useSectionEditor } from '@/lib/useSectionEditor';
import { apiErrorMessage, formatDateTime, humanizeKey } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { ConfirmDialog } from '@/components/admin/ui/ConfirmDialog';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';
import { GenericValueEditor } from '@/components/admin/departments/GenericValueEditor';
import { sectionFormFor, TYPES_WITH_PUBLIC_TWIN_NOTICE } from '@/components/admin/departments/sectionFormRegistry';
import { missingRequired, sectionStatus } from '@/lib/sectionFields';

function Badge({ tone, children }) {
  const tones = { warn: 'bg-amber-gold/25 text-charcoal', info: 'bg-sky-mist text-vyoma-blue' };
  return <span className={`ml-2 rounded-pill px-2 py-0.5 font-sans text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

// Department CMS sections (CMS-003): only the sections this role may edit
// are shown as editable and sent on save; approval-controlled sections are
// read-only here and change only through a change request.

function SectionEditor({ type, department }) {
  const editor = useSectionEditor(type);
  const { apiFetch, profile } = useAdminAuth();
  // Approval link only with the effective change-request permission;
  // otherwise read-only guidance (the server enforces the same rule).
  const changeHref = changeRequestHref(profile, department, 'cms');
  const [revisions, setRevisions] = useState([]);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [missing, setMissing] = useState([]);

  useEffect(() => {
    apiFetch(`/admin/content/revisions?type=${encodeURIComponent(type)}`).then(setRevisions).catch(() => setRevisions([]));
  }, [apiFetch, type, editor.view?.baseRevision]);

  const readOnlyApproval = editor.approvalSections.filter((key) => editor.view?.data && key in (editor.view.draftData ?? editor.view.data ?? {}));
  const working = editor.view ? editor.view.draftData ?? editor.view.data ?? {} : {};

  return (
    <StateBlock loading={editor.loading} error={editor.error ? apiErrorMessage(editor.error) : null}>
      {editor.view && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-sans text-sm text-charcoal/80">
              Page status: <strong>{editor.view.status}</strong>
              {editor.dirty && <span className="ml-2 rounded-pill bg-amber-gold/20 px-2 py-0.5 text-xs font-semibold">Unsaved changes</span>}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  // Required fields (an item's title/name/heading...) must be
                  // filled before saving; nothing is sent otherwise.
                  const problems = editor.editableSections.flatMap((key) => missingRequired(editor.draft?.[key], humanizeKey(key)));
                  setMissing(problems);
                  if (!problems.length) editor.save();
                }}
                disabled={!!editor.busy || !editor.dirty || !!editor.conflict}
                className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-50"
              >
                {editor.busy === 'save' ? 'Saving…' : 'Save draft'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmPublish(true)}
                disabled={!!editor.busy || editor.dirty || !!editor.conflict}
                className="rounded-lg bg-admin-success px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-50"
              >
                {editor.busy === 'publish' ? 'Publishing…' : 'Publish my sections'}
              </button>
            </div>
          </div>

          {TYPES_WITH_PUBLIC_TWIN_NOTICE.includes(type) && (
            <p role="note" className="rounded-md border border-amber-gold/50 bg-amber-gold/10 px-3 py-2 font-sans text-sm text-charcoal">
              Known limitation: some public media pages (events, gallery, newsletter, press, resources) read a second copy of this content that
              department publishing does not yet update. Ask a core administrator to confirm changes appear on the public page.
            </p>
          )}
          {missing.length > 0 && (
            <div role="alert" className="rounded-md border border-admin-destructive/30 bg-red-50 px-3 py-2 font-sans text-sm text-admin-destructive">
              Fill in the required fields before saving:
              <ul className="mt-1 list-disc pl-5">
                {missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          {editor.notice && (
            <p role="status" className="font-sans text-sm text-green-700">
              {editor.notice}
            </p>
          )}
          {editor.actionError && !editor.conflict && (
            <p role="alert" className="font-sans text-sm text-admin-destructive">
              {apiErrorMessage(editor.actionError)}
              {editor.actionError.code === 'APPROVAL_REQUIRED' &&
                (changeHref ? (
                  <Link href={changeHref} className="ml-2 font-semibold underline">
                    Create a change request
                  </Link>
                ) : (
                  <span className="ml-2">{CHANGE_REQUEST_UNAVAILABLE_MESSAGE.cms}</span>
                ))}
            </p>
          )}
          {editor.conflict && (
            <div role="alert" className="rounded-md border border-admin-destructive/30 bg-red-50 p-4 font-sans text-sm text-charcoal">
              <p className="font-semibold text-admin-destructive">{apiErrorMessage(editor.actionError)}</p>
              <p className="mt-1">Nothing was saved. Choose how to continue:</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={editor.takeLatest} className="rounded-md border border-vyoma-blue/40 bg-white px-3 py-1 font-semibold text-vyoma-blue">
                  Discard my edits and load the latest
                </button>
                <button type="button" onClick={editor.keepMineAgainstLatest} disabled={!editor.conflict.latest} className="rounded-md border border-charcoal/30 bg-white px-3 py-1 font-semibold disabled:opacity-50">
                  Keep my edits (my next save replaces the latest)
                </button>
              </div>
            </div>
          )}

          {!editor.editableSections.length && <p className="font-sans text-sm text-charcoal/75">Your role has no directly editable sections on this page.</p>}
          {editor.editableSections.map((key) => {
            const known = sectionFormFor(type, key);
            const status = sectionStatus({ key, draft: editor.draft, synced: editor.synced, view: editor.view });
            const Form = known?.Form;
            return (
              <section key={key} className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" aria-labelledby={`section-${key}`}>
                <h2 id={`section-${key}`} className="mb-1 font-sans text-sm font-bold text-vyoma-blue-darker">
                  {known?.label || humanizeKey(key)}
                  {status.unsaved && <Badge tone="warn">Unsaved changes</Badge>}
                  {!status.unsaved && status.unpublished && <Badge tone="info">Saved draft — not published</Badge>}
                </h2>
                {known?.description && <p className="mb-2 font-sans text-xs text-charcoal/75">{known.description}</p>}
                <div className="mt-2">
                  {Form ? (
                    <Form value={editor.draft?.[key]} onChange={(v) => editor.setSection(key, v)} />
                  ) : (
                    <GenericValueEditor value={editor.draft?.[key]} onChange={(v) => editor.setSection(key, v)} path={key} fieldKey={key} />
                  )}
                </div>
              </section>
            );
          })}

          {readOnlyApproval.length > 0 && (
            <section className="rounded-md border border-dashed border-[var(--border-subtle)] bg-white p-4" aria-labelledby="approval-sections">
              <h2 id="approval-sections" className="font-sans text-sm font-bold text-charcoal">
                Approval-controlled sections (read-only)
              </h2>
              {changeHref ? (
                <p className="mb-3 mt-1 font-sans text-xs text-charcoal/75">
                  These change only through a change request approved by a Super Admin.{' '}
                  <Link href={changeHref} className="font-semibold text-vyoma-blue underline">
                    Change requests
                  </Link>
                </p>
              ) : (
                <p className="mb-3 mt-1 font-sans text-xs text-charcoal/75">{CHANGE_REQUEST_UNAVAILABLE_MESSAGE.cms}</p>
              )}
              {readOnlyApproval.map((key) => (
                <div key={key} className="mb-3">
                  <GenericValueEditor value={working[key]} onChange={() => {}} path={`ro-${key}`} label={humanizeKey(key)} fieldKey={key} readOnly />
                </div>
              ))}
            </section>
          )}

          <section className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" aria-labelledby="revisions">
            <h2 id="revisions" className="mb-2 font-sans text-sm font-bold text-charcoal">
              Published versions
            </h2>
            {!revisions.length && <p className="font-sans text-sm text-charcoal/75">No published versions yet.</p>}
            <ul className="flex flex-col gap-1.5">
              {revisions.map((r) => (
                <li key={r._id} className="font-sans text-sm text-charcoal">
                  v{r.version} · {r.action} · {formatDateTime(r.createdAt)} · {r.publishedByEmail}
                </li>
              ))}
            </ul>
            <p className="mt-2 font-sans text-xs text-charcoal/70">Restoring an earlier version is reserved for core administrators.</p>
          </section>

          <ConfirmDialog
            open={confirmPublish}
            danger={false}
            title="Publish your sections?"
            message="Only your department's saved sections are published. Other sections of this page are not changed."
            confirmLabel="Publish"
            onConfirm={() => {
              setConfirmPublish(false);
              editor.publish();
            }}
            onCancel={() => setConfirmPublish(false)}
          />
        </div>
      )}
    </StateBlock>
  );
}

function ContentScreen() {
  const department = useDepartmentParam();
  const { apiFetch } = useAdminAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const selected = searchParams.get('type');
  const [coverage, setCoverage] = useState(null);
  const [error, setError] = useState(null);

  // Configured ownership vs pages whose content exists (read-only).
  useEffect(() => {
    apiFetch('/admin/content/types/coverage')
      .then((data) => setCoverage(summariseContentCoverage(data)))
      .catch((err) => setError(apiErrorMessage(err)));
  }, [apiFetch]);

  const types = coverage ? coverage.availableTypes : null;

  return (
    <div className="flex flex-col gap-4">
      <StateBlock loading={coverage === null && !error} error={error} empty={coverage ? !coverage.availableTypes.length : false} emptyMessage={coverage?.emptyMessage}>
        <label className="flex max-w-sm flex-col font-sans text-xs font-semibold text-charcoal/80">
          Page
          <select
            value={selected || ''}
            onChange={(e) => router.replace(`/admin/departments/${department}/content${e.target.value ? `?type=${encodeURIComponent(e.target.value)}` : ''}`)}
            className="mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 text-sm"
          >
            <option value="">Choose a page…</option>
            {(types || []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </StateBlock>
      {coverage?.missingPages.length > 0 && (
        <section className="rounded-md border border-dashed border-[var(--border-subtle)] bg-white p-4" aria-labelledby="missing-pages">
          <h2 id="missing-pages" className="font-sans text-sm font-bold text-charcoal">
            {MISSING_PAGES_HEADING}
          </h2>
          <p className="mb-2 mt-1 font-sans text-xs text-charcoal/75">
            Your department is configured to own sections on these pages, but their page content does not exist in this environment yet.
          </p>
          <ul className="list-disc pl-5 font-sans text-sm text-charcoal">
            {coverage.missingPages.map((page) => (
              <li key={page.type}>{missingPageLabel(page)}</li>
            ))}
          </ul>
        </section>
      )}
      {selected && types?.includes(selected) && <SectionEditor key={selected} type={selected} department={department} />}
    </div>
  );
}

export default function DepartmentContentPage() {
  return (
    <DepartmentFrame title="Website content" description="Edit the page sections your department owns. Saving creates a draft; publishing makes only your sections live.">
      <Suspense fallback={null}>
        <ContentScreen />
      </Suspense>
    </DepartmentFrame>
  );
}
