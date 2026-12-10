'use client';

import { useCallback, useEffect, useState } from 'react';
import { SmartImage } from '@/components/common/SmartImage';

export function PatronTestimonialGrid({ items = [] }) {
  const validItems = items.filter((item) => item?.image?.url);
  const [activeIndex, setActiveIndex] = useState(null);

  const close = useCallback(() => setActiveIndex(null), []);

  useEffect(() => {
    if (activeIndex === null || validItems.length === 0) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setActiveIndex((prev) => (prev === null ? 0 : (prev + 1) % validItems.length));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActiveIndex((prev) => (prev === null ? 0 : (prev - 1 + validItems.length) % validItems.length));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeIndex, validItems.length, close]);

  if (validItems.length === 0) return null;
  const activeItem = activeIndex !== null ? validItems[activeIndex] : null;

  return (
    <>
      <div className="mx-auto grid max-w-[1100px] grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {validItems.map((item, idx) => (
          <button
            key={item.image.url}
            type="button"
            onClick={() => setActiveIndex(idx)}
            aria-label={`View patron testimonial ${idx + 1} of ${validItems.length}`}
            className="group relative aspect-[4/3] cursor-pointer overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white p-1.5 text-left shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-vyoma-blue/35 hover:shadow-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
          >
            <div className="h-full w-full overflow-hidden rounded-xl">
              <SmartImage src={item.image.url} alt={item.image.alt || `Patron testimonial ${idx + 1}`} />
            </div>
            <span className="pointer-events-none absolute bottom-3 right-3 rounded-full border border-vyoma-blue/15 bg-white/90 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-vyoma-blue-deep opacity-0 shadow-sm backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100">
              Expand ↗
            </span>
          </button>
        ))}
      </div>

      {activeItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Patron testimonial preview"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-vyoma-blue-darker/65 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-[780px] overflow-hidden rounded-2xl border border-white/40 bg-white shadow-hover">
            <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />
            <button
              type="button"
              onClick={close}
              aria-label="Close testimonial preview"
              className="absolute right-3.5 top-3.5 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-vyoma-blue/15 bg-white/95 font-sans text-lg font-semibold text-charcoal shadow-sm transition-colors hover:bg-sky-mist hover:text-vyoma-blue-deep"
            >
              ×
            </button>

            <div className="bg-sky-tint/60 p-4 sm:p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeItem.image.url}
                alt={activeItem.image.alt || `Patron testimonial ${(activeIndex ?? 0) + 1}`}
                className="mx-auto max-h-[70vh] w-auto rounded-xl bg-white object-contain shadow-sm"
              />
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-5 py-3">
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => (prev === null ? 0 : (prev - 1 + validItems.length) % validItems.length))}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-white px-4 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist"
              >
                <span aria-hidden="true">←</span>
                <span>Previous</span>
              </button>
              <span className="font-sans text-xs font-semibold text-charcoal/65">
                {(activeIndex ?? 0) + 1} / {validItems.length}
              </span>
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => (prev === null ? 0 : (prev + 1) % validItems.length))}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-white px-4 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist"
              >
                <span>Next</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
