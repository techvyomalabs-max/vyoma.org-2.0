'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

function getEra(year = '') {
  const str = String(year).trim();
  if (!str || str === '[TBC]') return 'horizon';
  const match = str.match(/(19|20)\d{2}/);
  const num = match ? Number(match[0]) : 9999;
  if (num <= 2015) return 'roots';
  if (num <= 2021) return 'scale';
  return 'horizon';
}

function getNumericYear(year = '') {
  const match = String(year).match(/(19|20)\d{2}/);
  return match ? Number(match[0]) : null;
}

export function OurStoryTimeline({ items = [] }) {
  const [activeEra, setActiveEra] = useState('all');

  // Identify the spotlight milestone dynamically: prefer an entry matching the
  // current calendar year if present in CMS; otherwise spotlight the latest
  // dated milestone (before any "[TBC]" upcoming entries).
  const spotlightIndex = useMemo(() => {
    const thisYear = new Date().getFullYear();
    const exactCurrentIdx = items.findIndex((t) => getNumericYear(t.year) === thisYear);
    if (exactCurrentIdx !== -1) return exactCurrentIdx;

    let latestIdx = -1;
    let maxYear = -1;
    items.forEach((t, idx) => {
      const y = getNumericYear(t.year);
      if (y !== null && y >= maxYear) {
        maxYear = y;
        latestIdx = idx;
      }
    });
    return latestIdx;
  }, [items]);

  const counts = useMemo(
    () => ({
      all: items.length,
      roots: items.filter((t) => getEra(t.year) === 'roots').length,
      scale: items.filter((t) => getEra(t.year) === 'scale').length,
      horizon: items.filter((t) => getEra(t.year) === 'horizon').length,
    }),
    [items],
  );

  const visibleItems = useMemo(
    () =>
      items
        .map((t, idx) => ({ ...t, originalIndex: idx, era: getEra(t.year) }))
        .filter((t) => activeEra === 'all' || t.era === activeEra),
    [items, activeEra],
  );

  const eras = [
    { id: 'all', label: 'All Chapters', count: counts.all },
    { id: 'roots', label: '2010–2015 · Foundations', count: counts.roots },
    { id: 'scale', label: '2016–2021 · Expansion', count: counts.scale },
    { id: 'horizon', label: 'Latest & Horizon', count: counts.horizon },
  ];

  return (
    <section className="bg-white px-5 py-10 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-[980px]">
        <div className="mb-9 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-vyoma-blue/12 bg-sky-tint/80 p-2 shadow-sm">
          {eras.map((era) => {
            const selected = activeEra === era.id;
            return (
              <button
                key={era.id}
                type="button"
                onClick={() => setActiveEra(era.id)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] sm:text-sm ${
                  selected
                    ? 'bg-gradient-to-r from-vyoma-blue to-vyoma-blue-deep text-white shadow-sm'
                    : 'text-charcoal/80 hover:bg-white hover:text-vyoma-blue-deep'
                }`}
              >
                <span>{era.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold leading-none ${
                    selected ? 'bg-white/20 text-white' : 'bg-white text-vyoma-blue'
                  }`}
                >
                  {era.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          {/* Spine: left rail on mobile, centered spine on md+ */}
          <div
            aria-hidden="true"
            className="absolute bottom-2 left-4 top-2 w-0.5 rounded-full bg-gradient-to-b from-vyoma-blue via-teal to-amber-gold md:left-1/2 md:-translate-x-1/2"
          />

          <div className="space-y-6 md:space-y-8">
            {visibleItems.map((t, i) => {
              const isLeftDesktop = i % 2 === 0;
              const isSpotlight = t.originalIndex === spotlightIndex;
              const isUpcoming = String(t.year || '').trim() === '[TBC]';
              const displayYear = isUpcoming ? 'Next Horizon' : t.year;

              return (
                <div
                  key={`${t.year}-${t.originalIndex}`}
                  className="relative pl-12 md:grid md:grid-cols-2 md:items-center md:pl-0"
                >
                  {/* Node marker on spine */}
                  <div
                    aria-hidden="true"
                    className={`absolute left-4 top-6 z-10 -translate-x-1/2 rounded-full border-[3px] border-white transition-transform md:left-1/2 md:top-1/2 md:-translate-y-1/2 ${
                      isSpotlight
                        ? 'h-5 w-5 bg-amber-gold shadow-[0_0_0_4px_rgba(224,153,0,0.28)]'
                        : isUpcoming
                          ? 'h-3.5 w-3.5 bg-teal shadow-[0_0_0_3px_rgba(13,124,124,0.2)]'
                          : 'h-3.5 w-3.5 bg-vyoma-blue shadow-[0_0_0_3px_rgba(0,113,190,0.18)]'
                    }`}
                  />

                  <div
                    className={
                      isLeftDesktop
                        ? 'md:col-start-1 md:pr-10'
                        : 'md:col-start-2 md:pl-10'
                    }
                  >
                    <article
                      className={`group relative overflow-hidden rounded-2xl border p-5 transition-all duration-300 hover:-translate-y-0.5 ${
                        isSpotlight
                          ? 'border-amber-gold/60 bg-gradient-to-br from-sky-mist/70 via-white to-sky-tint/60 shadow-hover ring-2 ring-amber-gold/25'
                          : 'border-vyoma-blue/12 bg-white shadow-card hover:border-vyoma-blue/35 hover:shadow-hover'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className={`absolute inset-x-0 top-0 h-1 ${
                          isSpotlight
                            ? 'bg-gradient-to-r from-vyoma-blue via-amber-gold to-teal'
                            : isUpcoming
                              ? 'bg-teal/70'
                              : 'bg-gradient-to-r from-vyoma-blue/80 to-teal/70'
                        }`}
                      />

                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 font-display text-sm font-semibold tracking-tight ${
                            isSpotlight
                              ? 'bg-gradient-to-r from-vyoma-blue to-vyoma-blue-deep text-white shadow-sm'
                              : isUpcoming
                                ? 'border border-teal/30 bg-sky-tint text-teal'
                                : 'border border-vyoma-blue/20 bg-sky-mist text-vyoma-blue-deep'
                          }`}
                        >
                          {isSpotlight && (
                            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-gold" />
                          )}
                          <span>{displayYear}</span>
                        </span>

                        <div className="flex items-center gap-2">
                          {isSpotlight && (
                            <span className="inline-flex items-center rounded-full border border-amber-gold/40 bg-amber-gold/15 px-2.5 py-0.5 font-sans text-[11px] font-bold uppercase tracking-wider text-charcoal">
                              Spotlight Milestone
                            </span>
                          )}
                          {isUpcoming && (
                            <span className="inline-flex items-center rounded-full border border-teal/25 bg-sky-tint px-2.5 py-0.5 font-sans text-[11px] font-bold uppercase tracking-wider text-teal">
                              In Progress
                            </span>
                          )}
                          <span className="font-sans text-[11px] font-semibold text-charcoal/50">
                            #{String(t.originalIndex + 1).padStart(2, '0')}
                          </span>
                        </div>
                      </div>

                      <p
                        className={`font-sans leading-relaxed ${
                          isSpotlight ? 'text-[16px] font-medium text-vyoma-blue-deep' : 'text-[15px] text-charcoal/85'
                        }`}
                      >
                        {t.text}
                      </p>
                    </article>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-12 overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/80 via-sky-tint to-white p-6 text-center shadow-card sm:p-8">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
            <span>Looking Ahead</span>
          </div>
          <p className="mx-auto max-w-[680px] font-sans text-[16px] leading-relaxed text-charcoal/85 sm:text-[17px]">
            The journey ahead is our most ambitious yet: seven Schools of Sanskrit and Indian Knowledge Systems, growing towards a{' '}
            <strong className="font-semibold text-vyoma-blue-deep">Vyoma Global Virtual University</strong>.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/our-work"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-vyoma-blue to-vyoma-blue-deep px-5 py-2 font-sans text-sm font-semibold text-white shadow-sm transition-transform hover:scale-[1.02]"
            >
              <span>Explore Our Work</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              href="/about/roadmap"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-white px-5 py-2 font-sans text-sm font-semibold text-vyoma-blue transition-colors hover:bg-sky-mist"
            >
              <span>View 2032 Roadmap</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
