'use client';

import { useEffect, useRef, useState } from 'react';
import { EventCard } from './EventCard';

const PAGE_SIZE = 12;

// Client-side pill filter (by event type) + grid + real pagination for the
// "Past Events" section of /media/events.
export function EventsPastClient({ events, categories }) {
  const [active, setActive] = useState('All');
  const [page, setPage] = useState(1);
  const topRef = useRef(null);

  useEffect(() => {
    setPage(1);
  }, [active]);

  const filtered = active === 'All' ? events : events.filter((e) => e.type === active);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pageEvents = filtered.slice(startIndex, startIndex + PAGE_SIZE);
  const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(filtered.length, startIndex + pageEvents.length);

  function goToPage(nextPage) {
    setPage(nextPage);
    if (topRef.current && typeof topRef.current.scrollIntoView === 'function') {
      topRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  return (
    <div ref={topRef} className="scroll-mt-24">
      <div className="mb-6 rounded-2xl border border-vyoma-blue/12 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => {
              const isSelected = active === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setActive(c)}
                  className={`inline-flex cursor-pointer items-center rounded-full px-3.5 py-1.5 font-sans text-caption font-semibold transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue ${
                    isSelected
                      ? 'border border-vyoma-blue bg-vyoma-blue !text-white shadow-xs'
                      : 'border border-[var(--border-subtle)] bg-sky-tint/45 text-charcoal hover:border-vyoma-blue/35 hover:bg-sky-mist hover:text-vyoma-blue-deep'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
          <div className="inline-flex shrink-0 items-center self-start rounded-full border border-vyoma-blue/12 bg-sky-mist/60 px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue-deep sm:self-center">
            {filtered.length === 0
              ? '0 events'
              : filtered.length > PAGE_SIZE
                ? `Showing ${rangeStart}–${rangeEnd} of ${filtered.length} events`
                : `${filtered.length} ${filtered.length === 1 ? 'event' : 'events'}`}
          </div>
        </div>
      </div>

      {pageEvents.length === 0 ? (
        <div className="rounded-2xl border border-vyoma-blue/12 bg-white px-6 py-10 text-center shadow-xs">
          <p className="m-0 font-sans text-sm font-medium text-charcoal/75">
            No events found in the <span className="font-semibold text-vyoma-blue-deep">{active}</span> category yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {pageEvents.map((e, idx) => (
            <EventCard key={`${e.title}-${e.date}-${startIndex + idx}`} event={e} />
          ))}
        </div>
      )}

      {filtered.length > PAGE_SIZE && (
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => goToPage(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-white px-4 py-2 font-sans text-sm font-semibold text-vyoma-blue shadow-xs transition-colors hover:border-vyoma-blue/40 hover:bg-sky-tint disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span aria-hidden="true">←</span>
            <span>Previous</span>
          </button>
          <div className="rounded-full border border-vyoma-blue/12 bg-white px-4 py-2 font-sans text-sm font-semibold text-vyoma-blue-deep shadow-xs">
            Page {currentPage} of {totalPages}
          </div>
          <button
            type="button"
            onClick={() => goToPage(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-white px-4 py-2 font-sans text-sm font-semibold text-vyoma-blue shadow-xs transition-colors hover:border-vyoma-blue/40 hover:bg-sky-tint disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>Next</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </div>
  );
}
