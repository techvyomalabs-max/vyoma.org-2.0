'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

function getInitials(name = '') {
  const parts = String(name)
    .replace(/^(Dr\.|CA\.|Smt\.|Sri\.?)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CoreTeamDirectory({
  groups,
  totalMembers,
  countUnit = 'Specialists',
  groupUnit = 'Wings',
  itemUnit = 'teammates',
  crossLink = { href: '/about/leadership', label: 'Board & Advisors' },
  searchPlaceholder = 'Find by name, role, bio, or department...',
  emptyHeading = 'No matching teammates found',
  emptyHint = 'Try searching by a role like Linguist, AI, IKS, or clear the filter.',
  modalFallbackContext = 'Vyoma Linguistic Labs Foundation',
}) {
  const [query, setQuery] = useState('');
  const [activeGroupId, setActiveGroupId] = useState(groups[0]?.id || '');
  const [matchCount, setMatchCount] = useState(totalMembers);
  const [spotlightIndex, setSpotlightIndex] = useState(null);
  const [allMembers, setAllMembers] = useState([]);
  const modalCloseRef = useRef(null);
  const lastTriggerRef = useRef(null);

  const normalizedQuery = useMemo(() => query.trim().toLowerCase(), [query]);

  // Index rendered cards once on mount and wire progressive Spotlight click/key activation
  useEffect(() => {
    const root = document.querySelector('[data-core-team-root="true"]');
    if (!root) return undefined;

    const cards = Array.from(root.querySelectorAll('[data-team-card="true"]'));
    const indexed = cards.map((card, idx) => {
      card.setAttribute('data-member-idx', String(idx));
      return {
        idx,
        name: card.getAttribute('data-member-name') || '',
        role: card.getAttribute('data-member-role') || '',
        bio: card.getAttribute('data-member-bio') || '',
        dept: card.getAttribute('data-member-dept') || '',
        img: card.getAttribute('data-member-img') || '',
      };
    });
    setAllMembers(indexed);

    const handleClick = (e) => {
      const card = e.target.closest?.('[data-team-card="true"]');
      if (!card) return;
      const idx = Number(card.getAttribute('data-member-idx'));
      if (!Number.isNaN(idx)) {
        lastTriggerRef.current = card;
        setSpotlightIndex(idx);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest?.('[data-team-card="true"]');
      if (!card) return;
      e.preventDefault();
      const idx = Number(card.getAttribute('data-member-idx'));
      if (!Number.isNaN(idx)) {
        lastTriggerRef.current = card;
        setSpotlightIndex(idx);
      }
    };

    root.addEventListener('click', handleClick);
    root.addEventListener('keydown', handleKeyDown);
    return () => {
      root.removeEventListener('click', handleClick);
      root.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Filter cards & sections smoothly as the visitor types
  useEffect(() => {
    const root = document.querySelector('[data-core-team-root="true"]');
    if (!root) return;

    const sections = Array.from(root.querySelectorAll('[data-team-section]'));
    let visibleTotal = 0;

    for (const section of sections) {
      const cards = Array.from(section.querySelectorAll('[data-team-card="true"]'));
      let visibleInSection = 0;

      for (const card of cards) {
        const wrapper = card.parentElement;
        if (!wrapper) continue;

        if (!normalizedQuery) {
          wrapper.hidden = false;
          visibleInSection += 1;
          visibleTotal += 1;
          continue;
        }

        const haystack = [
          card.getAttribute('data-member-name'),
          card.getAttribute('data-member-role'),
          card.getAttribute('data-member-bio'),
          card.getAttribute('data-member-dept'),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        const matches = haystack.includes(normalizedQuery);
        wrapper.hidden = !matches;
        if (matches) {
          visibleInSection += 1;
          visibleTotal += 1;
        }
      }

      section.hidden = normalizedQuery ? visibleInSection === 0 : false;
    }

    setMatchCount(visibleTotal);
  }, [normalizedQuery]);

  // Scroll-spy for the active department pill
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const root = document.querySelector('[data-core-team-root="true"]');
    if (!root) return undefined;

    const sections = Array.from(root.querySelectorAll('[data-team-section]'));
    if (sections.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveGroupId(visible[0].target.id);
        }
      },
      { rootMargin: '-185px 0px -55% 0px', threshold: 0.01 },
    );

    sections.forEach((sec) => observer.observe(sec));
    return () => observer.disconnect();
  }, []);

  const closeSpotlight = useCallback(() => {
    setSpotlightIndex(null);
    if (lastTriggerRef.current && typeof lastTriggerRef.current.focus === 'function') {
      lastTriggerRef.current.focus();
    }
  }, []);

  // Spotlight modal keyboard controls & focus management
  useEffect(() => {
    if (spotlightIndex === null) return undefined;

    modalCloseRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSpotlight();
      } else if (e.key === 'ArrowRight' && allMembers.length > 0) {
        e.preventDefault();
        setSpotlightIndex((prev) => (prev === null ? 0 : (prev + 1) % allMembers.length));
      } else if (e.key === 'ArrowLeft' && allMembers.length > 0) {
        e.preventDefault();
        setSpotlightIndex((prev) => (prev === null ? 0 : (prev - 1 + allMembers.length) % allMembers.length));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [spotlightIndex, allMembers.length, closeSpotlight]);

  const handleJump = (id) => {
    if (query) setQuery('');
    setActiveGroupId(id);
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  const activeMember = spotlightIndex !== null ? allMembers[spotlightIndex] : null;

  return (
    <>
      <div className="sticky top-[68px] z-30 border-b border-[var(--border-subtle)] bg-white/90 shadow-sm backdrop-blur-xl md:top-[105px]">
        <div className="mx-auto max-w-[1240px] px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 md:max-w-[420px]">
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
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label="Filter team members"
                className="w-full rounded-full border border-vyoma-blue/20 bg-sky-tint/75 py-2 pl-10 pr-9 font-sans text-sm text-charcoal placeholder:text-charcoal/55 transition-all focus:border-vyoma-blue focus:bg-white focus:outline-none focus:ring-2 focus:ring-vyoma-blue/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear team filter"
                  className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-charcoal/60 transition-colors hover:bg-sky-mist hover:text-vyoma-blue-deep"
                >
                  ×
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 md:justify-end">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue-deep">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-teal" />
                {normalizedQuery ? (
                  <span>
                    Showing {matchCount} of {totalMembers}
                  </span>
                ) : (
                  <span>
                    {totalMembers} {countUnit} across {groups.length} {groupUnit}
                  </span>
                )}
              </span>

              {crossLink && (
                <Link
                  href={crossLink.href}
                  prefetch={false}
                  className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-white px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:border-vyoma-blue/40 hover:bg-sky-mist"
                >
                  <span>{crossLink.label}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
            </div>
          </div>

          <div
            role="navigation"
            aria-label="Core team departments"
            className="dropdown-scroll mt-2.5 flex items-center gap-2 overflow-x-auto pb-1"
          >
            {groups.map((g, idx) => {
              const isActive = !normalizedQuery && activeGroupId === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleJump(g.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] ${
                    isActive
                      ? 'border-vyoma-blue bg-gradient-to-r from-vyoma-blue to-vyoma-blue-deep text-white shadow-sm'
                      : 'border-vyoma-blue/15 bg-sky-tint/80 text-charcoal hover:border-vyoma-blue/35 hover:bg-sky-mist hover:text-vyoma-blue-deep'
                  }`}
                >
                  <span className={`text-[10px] font-bold ${isActive ? 'text-sky-accent' : 'text-teal'}`}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span>{g.heading}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white text-vyoma-blue'
                    }`}
                  >
                    {g.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {normalizedQuery && matchCount === 0 && (
        <div className="bg-sky-tint px-6 py-12 text-center">
          <div className="mx-auto max-w-[480px] rounded-2xl border border-vyoma-blue/15 bg-white p-8 shadow-card">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sky-mist text-vyoma-blue">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-6 w-6">
                <path
                  d="M11 4a7 7 0 1 0 4.46 12.39l4.07 4.07a1 1 0 0 0 1.41-1.41l-4.07-4.07A7 7 0 0 0 11 4Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <h3 className="font-display text-xl font-semibold text-vyoma-blue-deep">{emptyHeading}</h3>
            <p className="mt-1.5 font-sans text-sm text-charcoal/75">
              Nothing matched &ldquo;{query.trim()}&rdquo;. {emptyHint}
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-vyoma-blue to-vyoma-blue-deep px-5 py-2 font-sans text-sm font-semibold text-white shadow-sm transition-transform hover:scale-[1.02]"
            >
              Show all {totalMembers} {itemUnit}
            </button>
          </div>
        </div>
      )}

      {activeMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="spotlight-member-name"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSpotlight();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-vyoma-blue-darker/55 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-[540px] overflow-hidden rounded-2xl border border-white/40 bg-white shadow-hover">
            <div aria-hidden="true" className="h-1.5 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />

            <button
              ref={modalCloseRef}
              type="button"
              onClick={closeSpotlight}
              aria-label="Close teammate profile"
              className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-vyoma-blue/15 bg-white/90 font-sans text-lg font-semibold text-charcoal shadow-sm transition-colors hover:bg-sky-mist hover:text-vyoma-blue-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
            >
              ×
            </button>

            <div className="bg-gradient-to-b from-sky-mist/80 via-sky-tint/50 to-white px-6 pb-4 pt-7 text-center sm:px-8">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-1 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{activeMember.dept}</span>
              </span>

              <div className="mx-auto mt-5 flex h-44 w-44 items-center justify-center overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-white p-2 shadow-card ring-4 ring-white">
                {activeMember.img ? (
                  <img
                    src={activeMember.img}
                    alt={activeMember.name}
                    className="h-full w-full rounded-xl object-contain"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-xl bg-sky-mist font-display text-4xl font-semibold text-vyoma-blue-deep">
                    {getInitials(activeMember.name)}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 pb-6 pt-2 text-center sm:px-8">
              <h3 id="spotlight-member-name" className="font-display text-2xl font-semibold text-vyoma-blue-deep">
                {activeMember.name}
              </h3>

              <div className="mt-2">
                <span className="inline-flex items-center rounded-full border border-vyoma-blue/15 bg-sky-tint px-3.5 py-1 font-sans text-xs font-semibold text-vyoma-blue">
                  {activeMember.role}
                </span>
              </div>

              {activeMember.bio ? (
                <blockquote className="mt-4 rounded-xl border border-vyoma-blue/12 bg-sky-tint/60 px-5 py-3.5 font-sans text-sm italic leading-relaxed text-charcoal">
                  &ldquo;{activeMember.bio}&rdquo;
                </blockquote>
              ) : (
                <p className="mt-4 font-sans text-sm text-charcoal/70">
                  Contributing within <span className="font-semibold text-vyoma-blue-deep">{activeMember.dept}</span> at {modalFallbackContext}.
                </p>
              )}

              <div className="mt-6 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  onClick={() =>
                    setSpotlightIndex((prev) =>
                      prev === null || allMembers.length === 0
                        ? 0
                        : (prev - 1 + allMembers.length) % allMembers.length,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-white px-4 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-mist"
                >
                  <span aria-hidden="true">←</span>
                  <span>Previous</span>
                </button>

                <span className="font-sans text-xs font-semibold text-charcoal/60">
                  {(spotlightIndex ?? 0) + 1} / {allMembers.length}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setSpotlightIndex((prev) =>
                      prev === null || allMembers.length === 0 ? 0 : (prev + 1) % allMembers.length,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-white px-4 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-mist"
                >
                  <span>Next</span>
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
