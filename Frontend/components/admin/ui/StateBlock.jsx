'use client';

// Consistent loading/error/empty rendering — replaces each admin page's own
// ad-hoc `{loading && <p>...}` handling as pages migrate to the new CMS forms.
// Existing pages are left as-is for now; this is additive, not a refactor.
export function StateBlock({ loading, error, empty, emptyMessage = 'Nothing here yet.', children }) {
  if (loading) {
    return (
      <div className="flex items-center gap-2.5 rounded-md border border-[var(--border-subtle)] bg-white px-4 py-6 font-sans text-sm text-charcoal/75 shadow-sm">
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-vyoma-blue border-t-transparent motion-reduce:animate-none"
        />
        Loading…
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-md border border-admin-destructive/30 bg-red-50 px-4 py-3 font-sans text-sm font-medium text-admin-destructive">
        {error}
      </div>
    );
  }
  if (empty) {
    return (
      <div className="rounded-md border border-dashed border-[var(--border-subtle)] bg-sky-mist/30 p-8 text-center font-sans text-sm text-charcoal/75">
        {emptyMessage}
      </div>
    );
  }
  return children;
}
