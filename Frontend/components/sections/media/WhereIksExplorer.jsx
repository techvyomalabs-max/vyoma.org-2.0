'use client';

// Curated Indian Knowledge Systems directory for /media/where-iks (O-MANTRI).
// Provides the top O-MANTRI global keyword search + Filter Keywords bar alongside
// the 2-tier Series -> Category pills and grouped TablePress-style tables.
import { useMemo, useState } from 'react';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  filterRows,
  getPagination,
} from './resourcesTableLogic.mjs';
import {
  buildOmantriCatalog,
  highlightSegments,
  searchOmantriCatalog,
  shortenUrl,
  sortEntriesByQuery,
} from '@/lib/omantriSearch.mjs';

function HighlightText({ text, query }) {
  const parts = highlightSegments(text, query);
  return (
    <>
      {parts.map((part, idx) =>
        part.match ? (
          <mark key={idx} className="rounded bg-amber-gold/40 px-0.5 text-inherit">
            {part.text}
          </mark>
        ) : (
          <span key={idx}>{part.text}</span>
        )
      )}
    </>
  );
}

const DISCIPLINE_BADGE_TONE = {
  'Bhāratīya': 'bg-vyoma-blue/12 text-vyoma-blue-deep border border-vyoma-blue/20',
  HSS: 'bg-teal/12 text-teal border border-teal/25',
  STEM: 'bg-amber-gold/20 text-vyoma-blue-deep border border-amber-gold/40',
};

function FormattedCategoryIntro({ text }) {
  if (!text) return null;
  const lines = String(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div className="mb-5 rounded-r-xl border border-vyoma-blue/15 border-l-4 border-l-vyoma-blue bg-sky-tint/55 px-4 py-3.5 font-sans text-sm leading-relaxed text-charcoal/90">
      {lines.map((line, idx) => {
        const tagMatch = line.match(/^\[(Bhāratīya|HSS|STEM)\]\s*(.*)$/);
        if (tagMatch) {
          const pillTone = DISCIPLINE_BADGE_TONE[tagMatch[1]] || 'bg-vyoma-blue/12 text-vyoma-blue-deep';
          return (
            <p key={idx} className="mt-2 first:mt-0">
              <span className={`mr-2 inline-block rounded-md px-2 py-0.5 text-xs font-bold ${pillTone}`}>
                {tagMatch[1]}
              </span>
              <span>{tagMatch[2]}</span>
            </p>
          );
        }
        return (
          <p key={idx} className="mt-1.5 font-medium first:mt-0">
            {line}
          </p>
        );
      })}
    </div>
  );
}

function SearchResultCard({ item, query, onJumpToCategory }) {
  const [expanded, setExpanded] = useState(false);
  const rawEntries = item.entries?.length
    ? item.entries
    : (item.resources || []).map((href) => ({ href, desc: '' }));
  const sortedEntries = useMemo(() => sortEntriesByQuery(rawEntries, query), [rawEntries, query]);
  const visibleEntries = expanded ? sortedEntries : sortedEntries.slice(0, 3);
  const hiddenCount = Math.max(0, sortedEntries.length - 3);

  return (
    <article className="rounded-xl border border-[var(--border-subtle)] border-l-4 border-l-vyoma-blue bg-white p-4 shadow-xs transition-shadow hover:shadow-card sm:p-5">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        {item.series ? (
          <div className="inline-flex items-center rounded-full bg-sky-mist/80 px-2.5 py-0.5 font-sans text-mini font-bold text-vyoma-blue-deep">
            <HighlightText text={item.series} query={query} />
          </div>
        ) : <span />}
        {onJumpToCategory && item.domain && (
          <button
            type="button"
            onClick={() => onJumpToCategory(item.domain)}
            className="font-sans text-mini font-bold text-vyoma-blue hover:underline"
          >
            Open in directory ↓
          </button>
        )}
      </div>
      <div className="mb-1.5 font-sans text-caption text-charcoal/75">
        <strong className="text-vyoma-blue-deep">Domain:</strong>{' '}
        <HighlightText text={item.domain || '-'} query={query} />
      </div>
      <div className="font-sans text-[15px] text-charcoal">
        <strong className="text-vyoma-blue-deep">Topic:</strong>{' '}
        <HighlightText text={item.topic || 'Resources'} query={query} />
      </div>

      {sortedEntries.length > 0 && (
        <div className="mt-3 rounded-lg bg-sky-tint/45 p-3">
          <div className="mb-1.5 font-sans text-xs font-bold uppercase tracking-wide text-vyoma-blue-deep">
            Links ({sortedEntries.length})
          </div>
          <div className="flex flex-col gap-2">
            {visibleEntries.map((entry, idx) => (
              <div key={`${entry.href}-${idx}`} className="border-b border-[var(--border-subtle)]/50 pb-1.5 last:border-b-0 last:pb-0">
                <a
                  href={entry.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block break-words font-sans text-sm font-medium text-vyoma-blue hover:underline"
                >
                  <HighlightText
                    text={shortenUrl(entry.href)}
                    query={query.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')}
                  />
                  <span aria-hidden="true" className="ml-1 text-xs opacity-75">↗</span>
                </a>
                {entry.desc && (
                  <p className="mt-0.5 font-sans text-xs leading-snug text-charcoal/75">
                    <HighlightText text={entry.desc.length > 160 ? `${entry.desc.slice(0, 160)}…` : entry.desc} query={query} />
                  </p>
                )}
              </div>
            ))}
          </div>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="mt-2 inline-flex items-center rounded-full bg-white px-2.5 py-1 font-sans text-xs font-bold text-vyoma-blue shadow-xs ring-1 ring-vyoma-blue/20 hover:bg-sky-mist/60"
            >
              {expanded ? 'Show fewer links' : `View Full Links (${hiddenCount} more)`}
            </button>
          )}
        </div>
      )}

      {item.relatedTopics.length > 0 && (
        <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 font-sans text-xs leading-relaxed text-charcoal/70">
          <strong className="text-charcoal/85">Related topics in this domain:</strong>{' '}
          {item.relatedTopics.map((topic, idx) => (
            <span key={topic}>
              {idx > 0 ? ' · ' : ''}
              <HighlightText text={topic} query={query} />
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

export function WhereIksExplorer({ series, categories, categoryMeta = {}, rows }) {
  const safeSeries = useMemo(() => (Array.isArray(series) ? series : []), [series]);
  const safeCategories = useMemo(() => (Array.isArray(categories) ? categories : []), [categories]);
  const safeRows = useMemo(() => (rows && typeof rows === 'object' ? rows : {}), [rows]);

  const catalog = useMemo(
    () => buildOmantriCatalog({ series: safeSeries, categories: safeCategories, rows: safeRows }),
    [safeSeries, safeCategories, safeRows]
  );
  const [globalQuery, setGlobalQuery] = useState('');
  const [selectedKeyword, setSelectedKeyword] = useState('');

  const globalSearch = useMemo(
    () => searchOmantriCatalog(catalog, { query: globalQuery, keyword: selectedKeyword }),
    [catalog, globalQuery, selectedKeyword]
  );

  const [seriesKey, setSeriesKey] = useState(safeSeries[0]?.key);
  const activeSeries = safeSeries.find((s) => s.key === seriesKey) || safeSeries[0];
  const availableCategoriesForSeries = useMemo(
    () => (activeSeries ? (activeSeries.categories || []).filter((c) => safeCategories.includes(c)) : []),
    [activeSeries, safeCategories]
  );

  const [category, setCategory] = useState(availableCategoriesForSeries[0]);
  const effectiveCategory = availableCategoriesForSeries.includes(category)
    ? category
    : availableCategoriesForSeries[0];

  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);

  const all = effectiveCategory ? safeRows[effectiveCategory] || [] : [];
  const filtered = filterRows(all, search);
  const { totalPages, currentPage, startIndex } = getPagination(filtered.length, { perPage, page });
  const visible = filtered.slice(startIndex, startIndex + perPage);
  const showPagination = totalPages > 1;
  const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + perPage, filtered.length);

  const groups = [];
  for (const r of visible) {
    const last = groups[groups.length - 1];
    if (last && last.topic === r.topic) last.items.push(r);
    else groups.push({ topic: r.topic, items: [r] });
  }

  const activeCategoryMeta = effectiveCategory ? categoryMeta?.[effectiveCategory] || {} : {};
  const metaHeaders = Array.isArray(activeCategoryMeta.headers) ? activeCategoryMeta.headers : [];
  const showTopicCol = metaHeaders.length > 1 || groups.some((g) => Boolean(g.topic));
  const showDescCol = (metaHeaders.length === 0 || metaHeaders.length >= 3) && visible.some((r) => Boolean(r.desc));
  const topicColLabel = metaHeaders[0] && metaHeaders.length >= 2 ? metaHeaders[0] : 'Topic';
  const linkColLabel =
    metaHeaders.length >= 2 ? metaHeaders[1] : metaHeaders[0] || 'Resource Link';
  const descColLabel = metaHeaders.length >= 3 ? metaHeaders[2] : 'Description';

  const handleJumpToCategory = (targetDomain) => {
    const owner = safeSeries.find((s) => (s.categories || []).includes(targetDomain));
    if (owner) setSeriesKey(owner.key);
    setCategory(targetDomain);
    setSearch('');
    setPage(1);
    if (typeof document !== 'undefined') {
      document.getElementById('omantri-directory-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (safeSeries.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-sky-tint p-6 font-sans text-[15px] text-charcoal/80">
        Directory entries are not available right now.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Global O-MANTRI Keyword Search + Filter Keywords Card */}
      <div className="overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-[0_6px_24px_-10px_rgba(15,47,87,0.14)]">
        <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />
        <div className="p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_290px] md:items-end">
          <div>
            <label htmlFor="omantri-global-search" className="mb-1.5 block font-sans text-xs font-bold uppercase tracking-wider text-vyoma-blue-deep">
              Search O-MANTRI Resources
            </label>
            <div className="relative">
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-vyoma-blue/70"
              >
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                id="omantri-global-search"
                type="search"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search topics, domains, or links…"
                className="w-full rounded-xl border border-vyoma-blue/15 bg-sky-tint/35 py-2.5 pl-10 pr-4 font-sans text-sm text-charcoal placeholder:text-charcoal/45 focus:border-vyoma-blue focus:bg-white focus:outline-none focus:ring-2 focus:ring-vyoma-blue/20"
              />
            </div>
          </div>
          <div>
            <label htmlFor="omantri-filter-keywords" className="mb-1.5 block font-sans text-xs font-bold uppercase tracking-wider text-vyoma-blue-deep">
              Filter Keywords ({catalog.keywords.length})
            </label>
            <select
              id="omantri-filter-keywords"
              value={selectedKeyword}
              onChange={(e) => setSelectedKeyword(e.target.value)}
              className="w-full rounded-xl border border-vyoma-blue/15 bg-sky-tint/35 px-3.5 py-2.5 font-sans text-sm text-charcoal focus:border-vyoma-blue focus:bg-white focus:outline-none focus:ring-2 focus:ring-vyoma-blue/20"
            >
              <option value="">All Keywords</option>
              {catalog.keywords.map((kw) => (
                <option key={kw} value={kw}>
                  {kw}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="mt-3.5 rounded-lg bg-sky-tint/60 px-4 py-2 text-center font-sans text-xs leading-relaxed text-charcoal/75 sm:text-caption">
          The search feature performs a <strong>keyword-based search</strong> across the available links. If you are unable to locate the desired resource, we encourage you to browse the thematic sections and tabs below, where you may discover related content organized under broader subject areas.
        </p>

        {globalSearch.active && (
          <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="font-sans text-sm text-vyoma-blue-deep">
                <strong>{globalSearch.items.length}</strong> topic(s) found.
                {globalSearch.matchMode === 'spelling' && globalSearch.effectiveQuery && (
                  <span className="ml-2 text-charcoal/80">
                    Showing results for <strong>{globalSearch.effectiveQuery}</strong>.
                  </span>
                )}
                {globalSearch.matchMode === 'phonetic' && globalSearch.phoneticLabel && (
                  <span className="ml-2 text-charcoal/80">
                    Showing phonetic matches for <strong>{globalSearch.phoneticLabel}</strong>.
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setGlobalQuery('');
                  setSelectedKeyword('');
                }}
                className="rounded-full border border-vyoma-blue/25 bg-sky-tint px-3.5 py-1 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist"
              >
                Clear Search ×
              </button>
            </div>

            {globalSearch.items.length === 0 ? (
              <p className="rounded-lg bg-sky-tint/60 p-4 font-sans text-sm text-charcoal/80">
                No matching topics found. Try clearing the keyword filter or browsing the series tabs below.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                {globalSearch.items.map((item) => (
                  <SearchResultCard
                    key={item.id}
                    item={item}
                    query={globalSearch.effectiveQuery || selectedKeyword}
                    onJumpToCategory={handleJumpToCategory}
                  />
                ))}
              </div>
            )}
          </div>
        )}
        </div>
      </div>

      {/* Main 2-Tier Series & Category Explorer */}
      <div id="omantri-directory-tabs" className="overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-[0_8px_28px_-10px_rgba(15,47,87,0.14)]">
        <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />
        <div className="p-4 sm:p-6">
        <div
          role="tablist"
          aria-label="Series"
          className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-vyoma-blue/12 bg-sky-tint/70 p-1.5 sm:flex sm:flex-wrap"
        >
          {safeSeries.map((s) => {
            const active = s.key === activeSeries?.key;
            return (
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSeriesKey(s.key);
                  const nextCats = (s.categories || []).filter((c) => safeCategories.includes(c));
                  setCategory(nextCats[0]);
                  setSearch('');
                  setPage(1);
                }}
                className={`cursor-pointer rounded-lg px-4 py-2.5 text-left font-sans text-sm font-bold transition-all duration-[var(--duration-fast)] sm:text-center ${
                  active
                    ? 'bg-vyoma-blue !text-white shadow-sm'
                    : 'bg-white/85 text-vyoma-blue-deep hover:bg-white hover:text-vyoma-blue'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {activeSeries?.description && (
          <p className="mb-4 rounded-xl border border-vyoma-blue/15 bg-gradient-to-r from-sky-mist/55 to-white px-4 py-3 font-sans text-sm leading-relaxed text-charcoal/85 sm:text-[15px]">
            {activeSeries.description}
          </p>
        )}

        <div className="mb-5 flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-4">
          {availableCategoriesForSeries.map((c) => {
            const active = c === effectiveCategory;
            return (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setCategory(c);
                  setSearch('');
                  setPage(1);
                }}
                className={`cursor-pointer rounded-full border px-3 py-1.5 font-sans text-caption font-semibold transition-all duration-[var(--duration-fast)] ${
                  active
                    ? 'border-vyoma-blue bg-vyoma-blue !text-white shadow-xs'
                    : 'border-vyoma-blue/15 bg-sky-tint/70 text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-sky-mist/70'
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>

        {effectiveCategory && (
          <>
            <FormattedCategoryIntro text={activeCategoryMeta.intro} />

            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-sans text-sm text-charcoal">
                <span>Show</span>
                <select
                  aria-label="Entries per page"
                  value={perPage}
                  onChange={(e) => {
                    setPerPage(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1.5"
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
                <span>entries</span>
              </div>

              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search in category…"
                aria-label="Search in category"
                className="w-full max-w-[280px] rounded-lg border border-[var(--border-subtle)] bg-sky-tint/25 px-3.5 py-2 font-sans text-sm text-charcoal focus:border-vyoma-blue focus:bg-white focus:outline-none"
              />
            </div>

            {all.length === 0 ? (
              <p className="font-sans text-[15px] text-charcoal/70">
                No links are available in this category yet. We welcome suggestions from users.
              </p>
            ) : filtered.length === 0 ? (
              <p className="font-sans text-[15px] text-charcoal/70">
                No entries match your search filter in this category.
              </p>
            ) : (
              <>
                {/* Mobile grouped cards for comfortable reading */}
                <div className="space-y-3 md:hidden">
                  {groups.map((group, gi) => (
                    <div
                      key={`${group.topic || 'group'}-${gi}`}
                      className="rounded-xl border border-[var(--border-subtle)] bg-white p-4 shadow-xs"
                    >
                      {group.topic && (
                        <div className="mb-2.5 border-b border-[var(--border-subtle)] pb-1.5 font-sans text-xs font-bold uppercase tracking-wide text-vyoma-blue-deep">
                          {group.topic}
                        </div>
                      )}
                      <ul className="space-y-2.5">
                        {group.items.map((r, ri) => (
                          <li key={`${r.link || r.title}-${ri}`} className="font-sans text-sm">
                            {r.link ? (
                              <a href={r.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-vyoma-blue [overflow-wrap:anywhere] hover:underline">
                                {r.title}
                              </a>
                            ) : (
                              <span className="font-medium text-charcoal/90">{r.title}</span>
                            )}
                            {r.desc && (
                              <p className="mt-1 text-xs leading-relaxed text-charcoal/75">{r.desc}</p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {/* Desktop grouped TablePress table */}
                <div className="hidden overflow-x-auto rounded-xl border border-vyoma-blue/15 shadow-xs md:block">
                  <table className="w-full border-collapse font-sans text-sm sm:text-[15px]">
                    <thead>
                      <tr className="border-b border-vyoma-blue/15 bg-gradient-to-r from-sky-mist/80 via-sky-tint/60 to-sky-mist/80 text-left">
                        {showTopicCol && (
                          <th className="w-[210px] p-3.5 text-xs font-bold uppercase tracking-wider text-vyoma-blue-deep">
                            {topicColLabel}
                          </th>
                        )}
                        <th className="min-w-[240px] p-3.5 text-xs font-bold uppercase tracking-wider text-vyoma-blue-deep">
                          {linkColLabel}
                        </th>
                        {showDescCol && (
                          <th className="min-w-[230px] p-3.5 text-xs font-bold uppercase tracking-wider text-vyoma-blue-deep">
                            {descColLabel}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map((group, gi) =>
                        group.items.map((r, ri) => (
                          <tr
                            key={`${r.link || r.title}-${gi}-${ri}`}
                            className={`border-t border-[var(--border-subtle)] align-top transition-colors hover:bg-sky-mist/35 ${
                              gi % 2 === 1 ? 'bg-sky-tint/20' : 'bg-white'
                            }`}
                          >
                            {showTopicCol && ri === 0 && (
                              <td
                                rowSpan={group.items.length}
                                className="border-r border-[var(--border-subtle)]/70 bg-sky-tint/25 p-3.5 align-top font-semibold text-vyoma-blue-deep"
                              >
                                {group.topic ? (
                                  <span className="inline-block rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-vyoma-blue-deep shadow-2xs ring-1 ring-vyoma-blue/12">
                                    {group.topic}
                                  </span>
                                ) : (
                                  ''
                                )}
                              </td>
                            )}
                            <td className="p-3.5">
                              {r.link ? (
                                <a href={r.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-baseline gap-1 font-medium text-vyoma-blue [overflow-wrap:anywhere] hover:underline">
                                  <span>{r.title}</span>
                                  <span aria-hidden="true" className="shrink-0 text-xs opacity-65">↗</span>
                                </a>
                              ) : (
                                <span className="font-medium text-charcoal/90">{r.title}</span>
                              )}
                            </td>
                            {showDescCol && (
                              <td className="p-3.5 leading-relaxed text-charcoal/85">{r.desc || ''}</td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <p className="mt-4 font-sans text-caption text-charcoal/70">
              Showing {rangeStart} to {rangeEnd} of {filtered.length} entries.
            </p>

            {showPagination && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  className="cursor-pointer rounded-full border border-vyoma-blue/20 bg-white px-3.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-tint disabled:cursor-default disabled:opacity-40"
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    aria-current={n === currentPage ? 'page' : undefined}
                    className={`cursor-pointer rounded-full border px-3 py-1 font-sans text-xs font-semibold transition-colors ${
                      n === currentPage
                        ? 'border-vyoma-blue bg-vyoma-blue !text-white shadow-xs'
                        : 'border-vyoma-blue/15 bg-white text-charcoal hover:bg-sky-tint'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPage(currentPage + 1)}
                  disabled={currentPage >= totalPages}
                  className="cursor-pointer rounded-full border border-vyoma-blue/20 bg-white px-3.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-tint disabled:cursor-default disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
        </div>
      </div>
    </div>
  );
}
