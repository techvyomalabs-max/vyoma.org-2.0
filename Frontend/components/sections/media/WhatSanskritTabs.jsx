'use client';

import { useState } from 'react';
import { PAGE_SIZES, DEFAULT_PAGE_SIZE, getPagination } from './resourcesTableLogic.mjs';

// Category pills + sub-category grouped, paginated list for
// /media/what-sanskrit. Dedicated component (not a ResourcesTable
// extension) because the real WordPress content has a 2nd grouping level
// (subcategory) that ResourcesTable's flat {title, desc, link} table has
// no concept of, and has no description text at all (an empty Description
// column on every row would be pure visual noise).
//
// QA fix: this component used to render every row in the active category
// unconditionally, with no pagination at all -- harmless while the
// largest category stayed at 23 rows, but not future-proof if a category
// ever grew well past one screenful. Reuses the exact same pagination
// math (getPagination) and controls/markup already proven by
// WhereIksExplorer.jsx (itself reusing resourcesTableLogic.mjs, the same
// module ResourcesTable.jsx uses) -- no duplicated calculation, no new
// dependency. Deliberately does NOT add a search box: this component
// never had one and none was requested; "Show N entries" + Previous/
// page-numbers/Next is the only interaction being added.
export function WhatSanskritTabs({ categories, rows }) {
  const [tab, setTab] = useState(categories[0]);
  const [perPage, setPerPage] = useState(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);

  const all = rows[tab] || [];
  const { totalPages, currentPage, startIndex } = getPagination(all.length, { perPage, page });
  const visible = all.slice(startIndex, startIndex + perPage);
  const showPagination = totalPages > 1;
  const rangeStart = all.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + perPage, all.length);

  // Group the visible (current page's) rows by subcategory, preserving
  // original order, same convention as before -- a row with
  // subcategory === '' stands alone (no sub-header rendered). Grouping
  // runs AFTER slicing to the current page, so a subcategory that
  // continues from the previous page still gets its own heading shown
  // again here, same reasoning as WhereIksExplorer's own Topic grouping.
  const groups = [];
  for (const r of visible) {
    const last = groups[groups.length - 1];
    if (last && last.subcategory === r.subcategory) {
      last.items.push(r);
    } else {
      groups.push({ subcategory: r.subcategory, items: [r] });
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-3">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              setTab(c);
              setPage(1);
            }}
            className={`rounded-pill px-4 py-1.5 font-sans text-sm font-semibold transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] ${
              tab === c ? 'bg-vyoma-blue text-white' : 'border border-[var(--border-subtle)] bg-white text-charcoal'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <label className="flex items-center gap-2 font-sans text-sm text-charcoal">
          Show
          <select
            value={perPage}
            onChange={(e) => {
              setPerPage(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm text-charcoal"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          entries
        </label>
      </div>

      {all.length === 0 ? (
        <p className="font-sans text-[15px] text-charcoal/70">No links are available in this category yet. We welcome suggestions from users.</p>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group, gi) => (
            <div key={gi}>
              {group.subcategory && (
                <div className="mb-2 font-sans text-sm font-bold uppercase tracking-wide text-vyoma-blue">{group.subcategory}</div>
              )}
              <ul className="flex flex-col gap-2">
                {group.items.map((r, i) => (
                  <li
                    key={`${r.link}-${gi}-${i}`}
                    className="rounded-md border border-[var(--border-subtle)] bg-white p-3.5 font-sans text-[15px]"
                  >
                    <a href={r.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-vyoma-blue">
                      {r.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <p className="mt-4 font-sans text-[13px] text-charcoal/70">
        Showing {rangeStart} to {rangeEnd} of {all.length} entries.
      </p>

      {showPagination && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setPage(currentPage - 1)}
            disabled={currentPage <= 1}
            className="rounded-md border border-[var(--border-subtle)] bg-white px-3 py-1.5 font-sans text-sm font-semibold text-vyoma-blue disabled:opacity-40"
          >
            Previous
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setPage(n)}
              aria-current={n === currentPage ? 'page' : undefined}
              className={`rounded-md border px-3 py-1.5 font-sans text-sm font-semibold ${
                n === currentPage
                  ? 'border-vyoma-blue bg-vyoma-blue text-white'
                  : 'border-[var(--border-subtle)] bg-white text-charcoal'
              }`}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPage(currentPage + 1)}
            disabled={currentPage >= totalPages}
            className="rounded-md border border-[var(--border-subtle)] bg-white px-3 py-1.5 font-sans text-sm font-semibold text-vyoma-blue disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
