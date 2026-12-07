'use client';

// Blocking confirmation for destructive actions (delete a repeatable item,
// remove a file/image, replace a file that's currently live on a published
// page) — per the "safe editing workflow" requirement, these must not be
// one-click.
export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger = true, onConfirm, onCancel }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-sm rounded-md bg-white p-5 shadow-lg">
        <h2 className="mb-2 font-sans text-base font-bold text-charcoal">{title}</h2>
        {message && <p className="mb-4 font-sans text-sm text-charcoal/70">{message}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[var(--border-subtle)] px-3.5 py-2 font-sans text-sm font-semibold text-charcoal transition-colors duration-[var(--duration-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-md px-3.5 py-2 font-sans text-sm font-semibold text-white transition-colors duration-[var(--duration-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
              // UI-10: the approved admin-destructive semantic colour --
              // this is the one confirm action in the whole admin UI that
              // every delete/remove/replace flow already routes through,
              // so fixing it here covers all of them at once. The
              // non-danger branch (bg-vyoma-blue) is left exactly as
              // before -- it isn't necessarily a "success" action
              // everywhere it's used, so it isn't recoloured without
              // knowing each call site's own semantics.
              danger ? 'bg-admin-destructive hover:bg-admin-destructive-hover' : 'bg-vyoma-blue hover:bg-vyoma-blue-darker'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
