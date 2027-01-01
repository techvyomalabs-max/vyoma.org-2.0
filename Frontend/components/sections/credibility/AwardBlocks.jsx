'use client';

import { useMemo, useState } from 'react';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { ZoomableImageModal } from '@/components/common/ZoomableImageModal';
import { toActiveContentArray } from '@/lib/contentArrays';

function extractYearLabel(title = '') {
  const m = String(title).match(/\((\d{4}(?:\s*[-–]\s*\d{2,4})?)\)\s*$/);
  return m ? m[1].replace('-', '–') : null;
}

function classifyRecognition(title = '', body = '') {
  const text = `${title} ${body}`.toLowerCase();
  if (text.includes('university') || text.includes('universities')) return 'Academic & University';
  if (text.includes('e-learning') || text.includes('technology')) return 'EdTech Innovation';
  if (text.includes('rotary') || text.includes('sevak')) return 'Civic Leadership';
  if (text.includes('sringeri') || text.includes('sabha') || text.includes('teacher')) return 'Guru & Teaching';
  return 'Cultural Heritage';
}

function yearGroupKey(yearLabel) {
  if (!yearLabel) return 'all';
  const startYear = Number(yearLabel.slice(0, 4));
  if (startYear >= 2024) return '2024+';
  if (startYear >= 2020) return '2020-2023';
  return 'earlier';
}

function LaurelTrophyIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

// Handles uploaded CMS award photos cleanly (single or dual-photo carousel).
// When an award entry does not have photos uploaded yet, renders a crafted
//Vyoma honour crest emblem instead of a blank placeholder box.
function AwardMediaHeader({ images, title, yearLabel, kindLabel }) {
  const [index, setIndex] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const photos = images.filter((img) => img && img.url);

  if (photos.length === 0) {
    return (
      <div className="relative flex h-[156px] w-full flex-col justify-between overflow-hidden rounded-xl border border-vyoma-blue/20 bg-gradient-to-br from-vyoma-blue-deep via-vyoma-blue-darker to-vyoma-blue-deep p-4 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-amber-gold/20 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 left-6 h-24 w-24 rounded-full bg-sky-accent/15 blur-2xl"
        />

        <div className="relative flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 font-sans text-mini font-semibold tracking-wide text-sky-mist backdrop-blur-sm">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
            <span>{kindLabel}</span>
          </span>
          {yearLabel && (
            <span className="rounded-full border border-amber-gold/50 bg-amber-gold px-2.5 py-0.5 font-sans text-mini font-bold text-donation-ink shadow-sm tabular-nums">
              {yearLabel}
            </span>
          )}
        </div>

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-gold/45 bg-white/10 text-amber-gold shadow-sm">
            <LaurelTrophyIcon />
          </div>
          <div className="min-w-0">
            <div className="font-sans text-[10.5px] font-bold uppercase tracking-eyebrow text-amber-gold">
              Official Citation
            </div>
            <div className="truncate font-display text-sm font-medium text-white/95">
              Saṃskṛta-Saṃskṛti-Saṃskāra
            </div>
          </div>
        </div>
      </div>
    );
  }

  const go = (delta) => setIndex((i) => (i + delta + photos.length) % photos.length);

  return (
    <>
      <div className="group/photo relative h-[200px] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-sky-mist">
        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          aria-label={`Open and zoom award photo: ${photos[index]?.alt || title}`}
          className="block h-full w-full cursor-zoom-in transition-transform duration-500 ease-out group-hover/photo:scale-105 motion-reduce:transition-none motion-reduce:group-hover/photo:scale-100"
        >
          <ImagePlaceholder src={photos[index]?.url} alt={photos[index]?.alt || title} shape="rect" caption="Photo" />
        </button>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-14 bg-gradient-to-t from-vyoma-blue-darker/40 via-vyoma-blue-darker/10 to-transparent"
      />
      <span className="absolute left-2.5 top-2.5 z-20 rounded-full bg-vyoma-blue-deep/90 px-2.5 py-0.5 font-sans text-mini font-bold text-white shadow-sm ring-1 ring-white/25 backdrop-blur-sm">
        {kindLabel}
      </span>
      {yearLabel && (
        <span className="absolute right-2.5 top-2.5 z-20 rounded-full bg-amber-gold px-2.5 py-0.5 font-sans text-mini font-bold text-donation-ink shadow-sm tabular-nums">
          {yearLabel}
        </span>
      )}

      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Previous photo"
            className="absolute left-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 font-sans text-base font-bold text-vyoma-blue-deep shadow-md transition-colors hover:bg-white"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Next photo"
            className="absolute right-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 font-sans text-base font-bold text-vyoma-blue-deep shadow-md transition-colors hover:bg-white"
          >
            ›
          </button>
          <div className="absolute bottom-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-vyoma-blue-darker/75 px-2.5 py-1 backdrop-blur-sm">
            {photos.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show photo ${i + 1}`}
                className={`h-1.5 rounded-full transition-all ${i === index ? 'w-4 bg-amber-gold' : 'w-1.5 bg-white/70'}`}
              />
            ))}
          </div>
        </>
      )}
      </div>

      <ZoomableImageModal
        open={zoomOpen}
        src={photos[index]?.url}
        alt={photos[index]?.alt || title}
        caption={title}
        counterLabel={photos.length > 1 ? `${index + 1} / ${photos.length}` : ''}
        onPrev={photos.length > 1 ? () => go(-1) : null}
        onNext={photos.length > 1 ? () => go(1) : null}
        onClose={() => setZoomOpen(false)}
      />
    </>
  );
}

const ERA_FILTERS = [
  { key: 'all', label: 'All Honours' },
  { key: '2024+', label: '2024 – 2025' },
  { key: '2020-2023', label: '2020 – 2023' },
  { key: 'earlier', label: '2016 – 2019' },
];

export function AwardBlocks({ items }) {
  const active = useMemo(() => toActiveContentArray(items), [items]);
  const [era, setEra] = useState('all');

  const enriched = useMemo(
    () =>
      active.map((item) => {
        const yearLabel = extractYearLabel(item.title);
        const kindLabel = classifyRecognition(item.title, item.body);
        const eraKey = yearGroupKey(yearLabel);
        return { item, yearLabel, kindLabel, eraKey };
      }),
    [active]
  );

  const visible = useMemo(
    () => (era === 'all' ? enriched : enriched.filter((entry) => entry.eraKey === era)),
    [enriched, era]
  );

  return (
    <section className="bg-sky-tint px-4 py-10 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-[1160px]">
        {/* Frosted stats + interactive era filter bar */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-vyoma-blue/12 bg-white/95 px-5 py-4 shadow-[0_8px_28px_-12px_rgba(0,51,136,0.12)] backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-mist px-3 py-1 font-sans text-xs font-bold text-vyoma-blue-deep">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>{active.length} Verified Honours</span>
            </span>
            <span className="inline-flex items-center rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-1 font-sans text-xs font-semibold text-teal">
              Universities · Civic Clubs · Cultural Sabhās
            </span>
          </div>

          <nav aria-label="Filter awards by period" className="flex flex-wrap items-center gap-1.5">
            {ERA_FILTERS.map((f) => {
              const isSelected = era === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setEra(f.key)}
                  aria-pressed={isSelected}
                  className={`cursor-pointer rounded-full border px-3.5 py-1.5 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
                    isSelected
                      ? 'border-vyoma-blue-deep bg-gradient-to-r from-vyoma-blue-deep to-vyoma-blue text-white shadow-sm'
                      : 'border-[var(--border-subtle)] bg-white text-charcoal hover:border-vyoma-blue/45 hover:bg-sky-tint hover:text-vyoma-blue-deep'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* 3-Column Prestigious Honours Grid */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map(({ item, yearLabel, kindLabel }) => (
            <div key={item.title} className="group h-full">
              <article
                className="flex h-full flex-col overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-[0_8px_28px_-10px_rgba(0,51,136,0.12)] transition-[transform,box-shadow,border-color] duration-300 ease-[var(--ease-standard)] group-hover:-translate-y-1.5 group-hover:border-vyoma-blue/40 group-hover:shadow-[0_20px_44px_-12px_rgba(0,51,136,0.2)] motion-reduce:transition-none motion-reduce:group-hover:translate-y-0"
              >
                <div className="p-2.5 pb-0">
                  <AwardMediaHeader
                    images={[item.image, item.image2]}
                    title={item.title}
                    yearLabel={yearLabel}
                    kindLabel={kindLabel}
                  />
                  <div
                    aria-hidden="true"
                    className="mt-2.5 h-[3px] w-full rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-85 transition-opacity duration-300 group-hover:opacity-100"
                  />
                </div>

                <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
                  <h2 className="font-display text-[18px] font-semibold leading-[1.32] text-vyoma-blue-deep transition-colors duration-[var(--duration-fast)] group-hover:text-vyoma-blue">
                    {item.title}
                  </h2>
                  <p className="mt-2.5 flex-1 font-sans text-[14.5px] leading-[1.6] text-charcoal/85">
                    {item.body}
                  </p>
                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                    <span className="inline-flex items-center gap-1.5 font-sans text-[11.5px] font-semibold text-teal">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                      <span>Honour Roll</span>
                    </span>
                    {yearLabel && (
                      <span className="font-sans text-xs font-bold text-vyoma-blue/80 tabular-nums">
                        {yearLabel}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
