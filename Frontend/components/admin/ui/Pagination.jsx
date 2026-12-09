'use client';

// Matches the { page, limit, total } shape every existing paginated admin
// endpoint already returns as `meta` (Users/Donations/Audit/Redirects) —
// built now so Phase F's pages don't each reinvent this.
export function Pagination({ page, limit, total, onPageChange }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between gap-3 pt-4 font-sans text-sm text-charcoal">
      <span className="text-charcoal/75">
        Page {page} of {totalPages} · {total} total
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-white px-3.5 py-1.5 font-semibold shadow-sm transition-colors duration-[var(--duration-fast)] hover:bg-sky-mist/60 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
        >
          Prev
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-white px-3.5 py-1.5 font-semibold shadow-sm transition-colors duration-[var(--duration-fast)] hover:bg-sky-mist/60 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
        >
          Next
        </button>
      </div>
    </div>
  );
}
