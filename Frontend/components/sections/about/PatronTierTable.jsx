'use client';

import { useEffect, useMemo, useState } from 'react';

const PAGE_SIZE = 25;

// `categories`: PATRON_CATEGORIES — an array, not a fixed hardcoded tab
// list, so any category an admin adds/renames/reorders and publishes
// shows up here automatically with zero code change.
export function PatronTierTable({ categories }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const visibleCategories = categories.filter((c) => c.active !== false);
  const safeIndex = Math.min(activeIndex, Math.max(0, visibleCategories.length - 1));
  const active = visibleCategories[safeIndex];

  // Reset to page 1 whenever the active category or search term changes, so
  // a stale page number from a longer category/filter never shows an empty
  // table.
  useEffect(() => {
    setPage(1);
  }, [activeIndex, search]);

  const activeRows = (active?.rows || []).filter((r) => r.active !== false);
  const hasProductColumn = !!active?.hasProductField;

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeRows;
    return activeRows.filter((r) => [r.name, r.place, r.product].some((v) => v && v.toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startOffset = (currentPage - 1) * PAGE_SIZE;
  const pageRows = filteredRows.slice(startOffset, startOffset + PAGE_SIZE);

  if (!active) {
    return (
      <div className="mx-auto max-w-[1100px] rounded-2xl border border-[var(--border-subtle)] bg-white p-8 text-center font-sans text-[15px] text-charcoal/60 shadow-card">
        No patron categories yet.
      </div>
    );
  }

  return (
    <div id="patron-directory" style={{ scrollMarginTop: '125px' }} className="mx-auto max-w-[1100px]">
      <div className="overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-white shadow-card">
        <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />

        <div className="border-b border-[var(--border-subtle)] bg-sky-tint/70 p-4 sm:px-6 sm:py-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>Honour Directory</span>
              </span>
              <h3 className="font-display text-xl font-semibold text-vyoma-blue-deep sm:text-2xl">
                {active.sanskrit} {active.meaning ? <span className="font-sans text-sm font-medium text-charcoal/65">· {active.meaning}</span> : null}
              </h3>
            </div>

            <div className="relative w-full sm:w-auto sm:min-w-[290px]">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-vyoma-blue/70"
              >
                <path
                  d="M8.5 3.5a5 5 0 1 0 3.18 8.86l3.98 3.98a.75.75 0 1 0 1.06-1.06l-3.98-3.98A5 5 0 0 0 8.5 3.5Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${active.sanskrit} by name or place…`}
                aria-label="Search patrons by name or place"
                className="w-full rounded-full border border-vyoma-blue/20 bg-white py-2 pl-10 pr-9 font-sans text-sm text-charcoal placeholder:text-charcoal/55 transition-all focus:border-vyoma-blue focus:outline-none focus:ring-2 focus:ring-vyoma-blue/15"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear patron search"
                  className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-charcoal/60 hover:bg-sky-mist hover:text-vyoma-blue-deep"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Patron circles"
            className="dropdown-scroll flex items-center gap-1.5 overflow-x-auto rounded-xl border border-vyoma-blue/12 bg-white/80 p-1.5"
          >
            {visibleCategories.map((c, i) => {
              const rowTotal = (c.rows || []).filter((r) => r.active !== false).length;
              const isSelected = i === safeIndex;
              return (
                <button
                  key={c.sanskrit}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveIndex(i)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] sm:text-sm ${
                    isSelected
                      ? 'bg-gradient-to-r from-vyoma-blue to-vyoma-blue-deep text-white shadow-sm'
                      : 'text-charcoal/80 hover:bg-sky-mist hover:text-vyoma-blue-deep'
                  }`}
                >
                  <span>{c.sanskrit}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold leading-none ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-sky-tint text-vyoma-blue'
                    }`}
                  >
                    {rowTotal}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-sans text-xs text-charcoal/70">
            <span>{active.note}</span>
            <span className="font-semibold text-vyoma-blue-deep">
              {filteredRows.length === 0
                ? '0 matching patrons'
                : `Showing ${startOffset + 1}–${startOffset + pageRows.length} of ${filteredRows.length} ${filteredRows.length === 1 ? 'patron' : 'patrons'}`}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto bg-white">
          <table className="w-full border-collapse font-sans">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-sky-tint/60">
                <th className="w-16 px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-teal">#</th>
                <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-vyoma-blue-deep">Patron Name</th>
                <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-vyoma-blue-deep">Place</th>
                {hasProductColumn && (
                  <th className="px-5 py-3 text-left text-xs font-bold uppercase tracking-wider text-vyoma-blue-deep">
                    Product Sponsored
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]/70">
              {pageRows.length ? (
                pageRows.map((r, i) => (
                  <tr
                    key={`${r.name}-${i}`}
                    className="transition-colors duration-150 odd:bg-white even:bg-sky-tint/35 hover:bg-sky-mist/60"
                  >
                    <td className="px-5 py-3.5 text-xs font-semibold text-charcoal/55">
                      {String(startOffset + i + 1).padStart(2, '0')}
                    </td>
                    <td className="px-5 py-3.5 text-[15px] font-semibold text-vyoma-blue-deep">{r.name}</td>
                    <td className="px-5 py-3.5 text-sm text-charcoal/80">
                      {r.place && r.place !== 'NOT AVAILABLE' ? (
                        <span className="inline-flex items-center rounded-full border border-vyoma-blue/12 bg-white px-2.5 py-0.5 text-xs font-medium text-charcoal">
                          {r.place}
                        </span>
                      ) : (
                        <span className="text-charcoal/40">—</span>
                      )}
                    </td>
                    {hasProductColumn && (
                      <td className="px-5 py-3.5 text-sm text-charcoal">
                        {r.product ? (
                          <span className="inline-flex items-center rounded-full border border-amber-gold/30 bg-amber-gold/10 px-3 py-0.5 text-xs font-medium text-charcoal">
                            {r.product}
                          </span>
                        ) : (
                          <span className="text-charcoal/40">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={hasProductColumn ? 4 : 3} className="px-5 py-10 text-center text-[15px] text-charcoal/60">
                    {search ? 'No matching patrons found for this search.' : 'No entries yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filteredRows.length > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-sky-tint/70 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(1)}
                disabled={currentPage <= 1}
                className="cursor-pointer rounded-full border border-vyoma-blue/20 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-mist disabled:cursor-not-allowed disabled:opacity-40"
              >
                First
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="cursor-pointer rounded-full border border-vyoma-blue/20 bg-white px-3.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-mist disabled:cursor-not-allowed disabled:opacity-40"
              >
                ← Previous
              </button>
            </div>

            <div className="font-sans text-xs font-semibold text-charcoal/75 sm:text-sm">
              Page <span className="text-vyoma-blue-deep">{currentPage}</span> of {totalPages}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="cursor-pointer rounded-full border border-vyoma-blue/20 bg-white px-3.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-mist disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next →
              </button>
              <button
                type="button"
                onClick={() => setPage(totalPages)}
                disabled={currentPage >= totalPages}
                className="cursor-pointer rounded-full border border-vyoma-blue/20 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-mist disabled:cursor-not-allowed disabled:opacity-40"
              >
                Last
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
