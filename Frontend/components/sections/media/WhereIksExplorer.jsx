'use client';

import { useMemo, useState } from 'react';
import { PAGE_SIZES, DEFAULT_PAGE_SIZE, filterRows, getPagination } from './resourcesTableLogic.mjs';

// Series selector + category pills + topic-grouped, searchable, paginated
// resource list for /media/where-iks. Combines ResourcesTable's
// search/pagination/description pattern with WhatSanskritTabs' topic
// sub-grouping, because Where-IKS is both large (up to 151 rows in one
// category) AND has a real Topic grouping level within categories —
// neither existing component covers both needs on its own.
//
// QA fix: `filtered.slice(0, perPage)` used to always take only the FIRST
// `perPage` rows, with no page concept at all — a 52-row category showing
// "Show 10" only ever showed rows 1-10, with no way to reach the other 42
// (reported across every Where-IKS category). Reuses the same pagination
// math (getPagination) and search filtering (filterRows) already proven by
// ResourcesTable.jsx/resourcesTableLogic.mjs for /media/resources, rather
// than duplicating that logic — this component only adds its own extra
// Topic sub-grouping on top of the now-correctly-paginated page slice.
// Deliberately does NOT adopt ResourcesTable's URL-query-string mirroring
// (next/navigation router/searchParams) — this component never had that
// feature and the reported bug doesn't ask for it, so the page/search/
// size state here stays local component state, same as before this fix.
//
// `series` describes the full, static 3-series/29-category taxonomy (may
// list categories that haven't been migrated yet); `categories` is the
// flat list of categories actually present in `rows` right now. The UI
// treats a series with none of its categories yet migrated as "coming
// soon" rather than crashing or showing an empty table.
export function WhereIksExplorer({ series, categories, rows }) {
  const safeSeries = series || [];
  const safeCategories = categories || [];
  const safeRows = rows || {};

  const [seriesKey, setSeriesKey] = useState(safeSeries[0]?.key);
  const activeSeries = safeSeries.find((s) => s.key === seriesKey);
  const availableCategoriesForSeries = useMemo(
    () => (activeSeries ? activeSeries.categories.filter((c) => safeCategories.includes(c)) : []),
    [activeSeries, safeCategories]
  );

  const [category, setCategory] = useState(availableCategoriesForSeries[0]);
  // Keep the selected category valid when the series changes.
  const effectiveCategory = availableCategoriesForSeries.includes(category) ? category : availableCategoriesForSeries[0];

  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);

  const all = safeRows[effectiveCategory] || [];
  const filtered = filterRows(all, search);
  const { totalPages, currentPage, startIndex } = getPagination(filtered.length, { perPage, page });
  const visible = filtered.slice(startIndex, startIndex + perPage);
  const showPagination = totalPages > 1;
  const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + perPage, filtered.length);

  // Group the visible (current page's) rows by topic, preserving order,
  // same convention as WhatSanskritTabs — a blank topic stands alone with
  // no sub-header. Grouping runs AFTER slicing to the current page, so a
  // topic that continues from the previous page still gets its own
  // heading shown again here, rather than a page of orphaned, unlabeled
  // rows.
  const groups = [];
  for (const r of visible) {
    const last = groups[groups.length - 1];
    if (last && last.topic === r.topic) {
      last.items.push(r);
    } else {
      groups.push({ topic: r.topic, items: [r] });
    }
  }

  if (safeSeries.length === 0) {
    return <p className="font-sans text-[15px] text-charcoal/70">This resource directory hasn&apos;t been migrated yet. Check back soon.</p>;
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-3">
        {safeSeries.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => {
              setSeriesKey(s.key);
              setSearch('');
              setPage(1);
            }}
            className={`rounded-pill px-4 py-1.5 font-sans text-sm font-bold transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] ${
              seriesKey === s.key ? 'bg-vyoma-blue text-white' : 'border border-[var(--border-subtle)] bg-white text-charcoal'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {availableCategoriesForSeries.length === 0 ? (
        <p className="font-sans text-[15px] text-charcoal/70">This series hasn&apos;t been migrated yet. Check back soon.</p>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap gap-2">
            {availableCategoriesForSeries.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setCategory(c);
                  setSearch('');
                  setPage(1);
                }}
                className={`rounded-pill px-3.5 py-1 font-sans text-[13px] font-semibold transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] ${
                  effectiveCategory === c ? 'bg-amber-gold text-white' : 'border border-[var(--border-subtle)] bg-white text-charcoal'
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

            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search this category…"
              className="w-full max-w-[280px] rounded-md border border-[var(--border-subtle)] bg-white px-3.5 py-2 font-sans text-sm text-charcoal"
            />
          </div>

          {all.length === 0 ? (
            <p className="font-sans text-[15px] text-charcoal/70">No links are available in this category yet. We welcome suggestions from users.</p>
          ) : (
            <div className="flex flex-col gap-5">
              {groups.map((group, gi) => (
                <div key={gi}>
                  {group.topic && <div className="mb-2 font-sans text-sm font-bold uppercase tracking-wide text-vyoma-blue">{group.topic}</div>}
                  <ul className="flex flex-col gap-2">
                    {group.items.map((r, i) => (
                      <li key={`${r.link}-${gi}-${i}`} className="rounded-md border border-[var(--border-subtle)] bg-white p-3.5 font-sans text-[15px]">
                        {r.link ? (
                          <a href={r.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-vyoma-blue">
                            {r.title}
                          </a>
                        ) : (
                          <span className="font-semibold text-charcoal">{r.title}</span>
                        )}
                        {r.desc && <p className="mt-1 text-[14px] text-charcoal/80">{r.desc}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <p className="mt-4 font-sans text-[13px] text-charcoal/70">
            Showing {rangeStart} to {rangeEnd} of {filtered.length} entries.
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
        </>
      )}
    </div>
  );
}
