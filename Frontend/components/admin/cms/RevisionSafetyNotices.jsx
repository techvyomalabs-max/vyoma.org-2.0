'use client';

import { humanizeKey } from '@/lib/departmentFormat';

// CMS-003 notices shared by the structured core editors:
// - pending department drafts in this document (sections a department has
//   saved but not yet published);
// - a save/publish/restore conflict, with the two explicit choices the user
//   has (never an automatic retry, never a silent discard of their edits).
export function RevisionSafetyNotices({ pendingDepartmentDrafts, conflict, onReloadLatest, onKeepEdits, busy }) {
  return (
    <>
      {pendingDepartmentDrafts && (
        <div role="status" className="mb-4 rounded-md border border-amber-gold/50 bg-amber-gold/10 px-4 py-3 font-sans text-sm text-charcoal">
          <strong>Department changes pending:</strong> {pendingDepartmentDrafts.sections.map(humanizeKey).join(', ')}. These sections hold a
          department&rsquo;s saved, unpublished draft. Saving keeps them unless you change them; publishing or restoring affects them.
        </div>
      )}
      {conflict && (
        <div role="alert" className="mb-4 rounded-md border border-admin-destructive/30 bg-red-50 px-4 py-3 font-sans text-sm text-charcoal">
          <p className="font-semibold text-admin-destructive">
            {conflict.code === 'DEPARTMENT_DRAFT_PENDING' ? 'A department has pending changes here.' : 'This content changed since you loaded it.'}
          </p>
          <p className="mt-1">
            Your edits are still on screen and nothing was saved.
            {conflict.sections?.length ? ` Affected sections: ${conflict.sections.map(humanizeKey).join(', ')}.` : ''}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!!busy}
              onClick={onReloadLatest}
              className="rounded-md border border-vyoma-blue/40 bg-white px-3 py-1 font-semibold text-vyoma-blue hover:bg-soft-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue disabled:opacity-60"
            >
              Discard my edits and load the latest
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={onKeepEdits}
              className="rounded-md border border-charcoal/30 bg-white px-3 py-1 font-semibold text-charcoal hover:bg-sky-mist focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue disabled:opacity-60"
            >
              Keep my edits (my next save replaces the latest)
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// Message for the restore confirmation dialog.
export function restoreConfirmationMessage(pendingDepartmentDrafts) {
  const base = 'This immediately replaces the live published content and any unsaved draft edits will be lost.';
  if (!pendingDepartmentDrafts) return base;
  return `${base} It also discards pending department changes in: ${pendingDepartmentDrafts.sections.map(humanizeKey).join(', ')}.`;
}
