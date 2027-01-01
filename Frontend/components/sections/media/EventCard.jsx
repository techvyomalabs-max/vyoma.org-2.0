'use client';

import { useState } from 'react';
import { ExpandableText } from '@/components/common/ExpandableText';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { SmartImage } from '@/components/common/SmartImage';
import { ZoomableImageModal } from '@/components/common/ZoomableImageModal';
import { decodeHtmlEntities, formatEventParagraphs } from '@/lib/textFormat.mjs';

// `imageUrl`/`link` are optional — absent is safe and intentional (e.g. a
// migrated legacy event whose original link is now dead): the placeholder
// photo and no "More Details" action are shown respectively, never a dead
// "#" link. Clicking a real photo opens ZoomableImageModal (with prev/next
// navigation across all photos if an event carries multiple images).
export function EventCard({ event }) {
  const [zoomIndex, setZoomIndex] = useState(null);
  const title = decodeHtmlEntities(event.title);
  const noteParagraphs = formatEventParagraphs(event.note);
  const allImages = Array.isArray(event.images) && event.images.length
    ? event.images.map((url, idx) => ({
        url,
        caption: title,
        subtitle: event.images.length > 1 ? `Photo ${idx + 1} of ${event.images.length}${event.date ? ` · ${event.date}` : ''}` : event.date || '',
      }))
    : event.imageUrl
      ? [{ url: event.imageUrl, caption: title, subtitle: event.date || '' }]
      : [];

  return (
    <>
      <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white shadow-card transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)] hover:-translate-y-1 hover:border-vyoma-blue hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0">
        <div className="relative h-[196px] shrink-0 overflow-hidden border-b-[3px] border-b-amber-gold bg-sky-mist">
          {event.imageUrl ? (
            <button
              type="button"
              onClick={() => setZoomIndex(0)}
              aria-label={`Zoom image for ${title}`}
              className="group/img relative block h-full w-full cursor-zoom-in text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue"
            >
              <div className="h-full w-full transition-transform duration-300 group-hover/img:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/img:scale-100">
                <SmartImage src={event.imageUrl} alt={title} />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-12 bg-gradient-to-t from-vyoma-blue-darker/35 to-transparent"
              />
              {allImages.length > 1 && (
                <span className="absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1 rounded-full bg-vyoma-blue-deep/90 px-2.5 py-0.5 font-sans text-mini font-bold text-white shadow-sm ring-1 ring-white/20">
                  +{allImages.length - 1} photos
                </span>
              )}
            </button>
          ) : (
            <ImagePlaceholder shape="rect" caption="Photo" />
          )}
        </div>

        <div className="flex flex-1 flex-col p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {event.type ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-sky-tint px-2.5 py-1 font-sans text-mini font-bold uppercase tracking-wide text-teal ring-1 ring-vyoma-blue/10">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{event.type}</span>
              </span>
            ) : (
              <span />
            )}
            {event.date && (
              <span className="inline-flex shrink-0 items-center gap-1.5 font-sans text-caption font-medium text-charcoal/70">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-vyoma-blue/70">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>{event.date}</span>
              </span>
            )}
          </div>

          <h3 className="mt-3 font-display text-[17.5px] font-semibold leading-snug text-vyoma-blue-deep">
            {title}
          </h3>

          <div className="mt-2.5 flex-1">
            {noteParagraphs.length > 0 && (
              <ExpandableText
                paragraphs={noteParagraphs}
                maxChars={155}
                className="font-sans text-[14.5px] leading-[1.6] text-charcoal/85"
              />
            )}
          </div>

          {(allImages.length > 0 || event.link) && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 border-t border-[var(--border-subtle)] pt-0.5">
              {allImages.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setZoomIndex(0)}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 font-sans text-xs font-semibold text-vyoma-blue/80 transition-colors hover:text-vyoma-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue"
                >
                  <span>{allImages.length > 1 ? `View ${allImages.length} photos` : 'View photo'}</span>
                  <span aria-hidden="true">↗</span>
                </button>
              ) : (
                <span />
              )}
              {event.link && (
                <a href={event.link} target="_blank" rel="noopener noreferrer" className="link-underline mt-3 inline-block font-sans text-[15px] font-bold text-vyoma-blue">
                  More Details →
                </a>
              )}
            </div>
          )}
        </div>
      </article>

      {zoomIndex !== null && allImages[zoomIndex]?.url && (
        <ZoomableImageModal
          open
          src={allImages[zoomIndex].url}
          alt={allImages[zoomIndex].caption || title}
          caption={allImages[zoomIndex].subtitle ? `${allImages[zoomIndex].caption} (${allImages[zoomIndex].subtitle})` : allImages[zoomIndex].caption}
          counterLabel={allImages.length > 1 ? `${zoomIndex + 1} / ${allImages.length}` : ''}
          onPrev={allImages.length > 1 ? () => setZoomIndex((idx) => (idx - 1 + allImages.length) % allImages.length) : null}
          onNext={allImages.length > 1 ? () => setZoomIndex((idx) => (idx + 1) % allImages.length) : null}
          onClose={() => setZoomIndex(null)}
        />
      )}
    </>
  );
}
