'use client';

import { useEffect, useState } from 'react';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { SmartImage } from '@/components/common/SmartImage';
import { extractYouTubeId } from '@/lib/youtube';
import { trackGalleryView } from '@/components/analytics/contentTracking.mjs';

// The album grid on /media/gallery plus its click-to-open lightbox modal.
// Kept as a single client component (rather than splitting the grid out as
// a server component) since the open/closed state has to live somewhere
// that can see both pieces.
//
// Backward-compatible during the Gallery migration transition: an album
// with no real `images` array (today's live pre-migration data — just
// {title, count}) renders exactly as it always has — placeholder cover,
// placeholder photo boxes, "Caption to come." — so the public page keeps
// working unchanged until the migration actually commits. An album WITH a
// real `images` array (post-migration) renders real photos and genuine
// captions instead; the old placeholder/"Caption to come." treatment is
// never shown for migrated data, only for not-yet-migrated data.
function albumPhotoCount(album) {
  return Array.isArray(album.images) ? album.images.length : album.count;
}

function classifyAlbum(title = '') {
  const t = String(title).toLowerCase();
  if (t.includes('guru') || t.includes('blessing')) return { tag: 'Sacred Blessings', group: 'heritage' };
  if (t.includes('award') || t.includes('recognition')) return { tag: 'Honours & Citations', group: 'heritage' };
  if (t.includes('dignitar') || t.includes('visit')) return { tag: 'Dignitary Visits', group: 'heritage' };
  if (t.includes('paper') || t.includes('lecture')) return { tag: 'Academic & Lectures', group: 'outreach' };
  if (t.includes('book') || t.includes('stall')) return { tag: 'Book Fairs & Stalls', group: 'outreach' };
  if (t.includes('csr')) return { tag: 'CSR Impact', group: 'outreach' };
  if (t.includes('medicine') || t.includes('sanskrit')) return { tag: 'IKS & Wellness', group: 'community' };
  return { tag: 'Vyoma Culture', group: 'community' };
}

function AlbumCameraIcon() {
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
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

const FILTER_TABS = [
  { key: 'all', label: 'All Albums' },
  { key: 'heritage', label: 'Blessings, Awards & Visits' },
  { key: 'outreach', label: 'Lectures, Fairs & CSR' },
  { key: 'community', label: 'Culture & IKS' },
];

export function GalleryLightbox({ albums = [], videos = [] }) {
  const [openAlbum, setOpenAlbum] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');

  // Accessibility fix (Task 7D.11, confirmed via real browser testing):
  // this modal had no way to dismiss it from the keyboard at all besides
  // tabbing to the × button -- Escape is the standard, expected way to
  // close any modal/dialog.
  useEffect(() => {
    if (!openAlbum) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpenAlbum(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openAlbum]);

  const filteredAlbums =
    activeFilter === 'all'
      ? albums
      : activeFilter === 'videos'
        ? []
        : albums.filter((album) => classifyAlbum(album.title).group === activeFilter);
  const visibleVideos = activeFilter === 'all' || activeFilter === 'videos' ? videos : [];

  return (
    <>
      <div className="mb-8 flex flex-col gap-4 rounded-2xl border border-vyoma-blue/15 bg-white p-4 shadow-[0_8px_24px_-12px_rgba(0,51,136,0.12)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-3 py-1 font-sans text-xs font-bold text-vyoma-blue-deep">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue" />
            <span>
              {filteredAlbums.length} {filteredAlbums.length === 1 ? 'Album' : 'Albums'}
            </span>
          </span>
          {visibleVideos.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-3 py-1 font-sans text-xs font-semibold text-teal">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>
                {visibleVideos.length} {visibleVideos.length === 1 ? 'Video' : 'Videos'}
              </span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={activeFilter === tab.key}
              onClick={() => setActiveFilter(tab.key)}
              className={`cursor-pointer rounded-pill px-3.5 py-1.5 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] ${
                activeFilter === tab.key
                  ? 'bg-vyoma-blue text-white shadow-sm'
                  : 'border border-vyoma-blue/15 bg-sky-tint/70 text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-sky-mist'
              }`}
            >
              {tab.label}
            </button>
          ))}
          {videos.length > 0 && (
            <button
              type="button"
              aria-pressed={activeFilter === 'videos'}
              onClick={() => setActiveFilter('videos')}
              className={`cursor-pointer rounded-pill px-3.5 py-1.5 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] ${
                activeFilter === 'videos'
                  ? 'bg-vyoma-blue text-white shadow-sm'
                  : 'border border-vyoma-blue/15 bg-sky-tint/70 text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-sky-mist'
              }`}
            >
              Videos
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {filteredAlbums.map((album) => {
          const images = Array.isArray(album.images) ? album.images : null;
          const count = albumPhotoCount(album);
          const { tag } = classifyAlbum(album.title);
          return (
            <button
              key={album.title}
              type="button"
              onClick={() => {
                setOpenAlbum(album);
                trackGalleryView(album);
              }}
              className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-white text-left shadow-[0_10px_30px_-14px_rgba(0,51,136,0.16)] transition-all duration-300 ease-[var(--ease-standard)] hover:-translate-y-1.5 hover:border-vyoma-blue/40 hover:shadow-[0_22px_46px_-14px_rgba(0,51,136,0.24)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              {images?.length ? (
                <div className="relative aspect-[4/3] w-full overflow-hidden border-b-[3px] border-b-amber-gold bg-white">
                  {/* GAL-02: fit="flat" shows the authentic photo via
                      object-contain (never cropped/stretched), filling any
                      leftover space with this card's own real white
                      background instead of the previous default fit
                      ("contain")'s blurred/darkened copy of the photo --
                      the actual source of the reported grey/blurred side
                      and top/bottom extensions. */}
                  <SmartImage src={images[0].url} alt={images[0].alt || album.title} fit="flat" backdropColor="#ffffff" />
                  <span className="absolute left-3 top-3 z-10 rounded-full bg-vyoma-blue-deep/90 px-2.5 py-0.5 font-sans text-[11px] font-bold text-white shadow-sm ring-1 ring-white/25 backdrop-blur-sm">
                    {tag}
                  </span>
                  {count ? (
                    <span className="absolute right-3 top-3 z-10 rounded-full bg-amber-gold px-2.5 py-0.5 font-sans text-[11px] font-bold text-donation-ink shadow-sm tabular-nums">
                      {count} photos
                    </span>
                  ) : null}
                </div>
              ) : (
                <div className="relative flex aspect-[4/3] w-full flex-col justify-between overflow-hidden border-b-[3px] border-b-amber-gold bg-gradient-to-br from-vyoma-blue-deep via-vyoma-blue-darker to-vyoma-blue-deep p-5 text-white">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-amber-gold/20 blur-2xl"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-10 left-4 h-28 w-28 rounded-full bg-sky-accent/15 blur-2xl"
                  />

                  <div className="relative flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 font-sans text-[11px] font-semibold tracking-wide text-sky-mist backdrop-blur-sm">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                      <span>{tag}</span>
                    </span>
                    <span className="rounded-full border border-amber-gold/50 bg-amber-gold px-2.5 py-0.5 font-sans text-[11px] font-bold text-donation-ink shadow-sm tabular-nums">
                      {count ? `${count} Photos` : 'Curated Set'}
                    </span>
                  </div>

                  <div className="relative flex items-center gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-gold/45 bg-white/10 text-amber-gold shadow-sm transition-transform duration-300 group-hover:scale-105">
                      <AlbumCameraIcon />
                    </div>
                    <div className="min-w-0">
                      <div className="font-sans text-[10.5px] font-bold uppercase tracking-eyebrow text-amber-gold">
                        Photo Album
                      </div>
                      <div className="truncate font-display text-sm font-medium text-white/95">
                        Vyoma Visual Chronicle
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div
                    aria-hidden="true"
                    className="mb-3 h-[3px] w-12 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-80 transition-all duration-300 group-hover:w-24 group-hover:opacity-100"
                  />
                  <div className="font-display text-[19px] font-semibold leading-snug text-vyoma-blue-deep transition-colors duration-200 group-hover:text-vyoma-blue">
                    {album.title}
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                  <span className="font-sans text-xs font-bold text-teal">
                    {count ? `${count} photos` : 'View album'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-sans text-xs font-bold text-vyoma-blue transition-transform duration-200 group-hover:translate-x-0.5">
                    <span>Open album</span>
                    <span aria-hidden="true">→</span>
                  </span>
                </div>
              </div>
            </button>
          );
        })}

        {visibleVideos.map((video) => {
          const videoId = extractYouTubeId(video.url);
          const thumbnail = videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null;
          return (
            <a
              key={video.title}
              href={video.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex h-full flex-col overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-white text-left shadow-[0_10px_30px_-14px_rgba(0,51,136,0.16)] transition-all duration-300 ease-[var(--ease-standard)] hover:-translate-y-1.5 hover:border-vyoma-blue/40 hover:shadow-[0_22px_46px_-14px_rgba(0,51,136,0.24)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden border-b-[3px] border-b-amber-gold bg-sky-mist">
                {thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbnail} alt={video.title} className="h-full w-full object-cover" />
                ) : (
                  <ImagePlaceholder shape="rect" caption="Video" />
                )}
                <span className="absolute left-3 top-3 z-10 rounded-full bg-vyoma-blue-deep/90 px-2.5 py-0.5 font-sans text-[11px] font-bold text-white shadow-sm ring-1 ring-white/25 backdrop-blur-sm">
                  Video Highlight
                </span>
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-xl text-vyoma-blue shadow-md transition-transform duration-300 group-hover:scale-110">
                    ▶
                  </span>
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div
                    aria-hidden="true"
                    className="mb-3 h-[3px] w-12 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-80 transition-all duration-300 group-hover:w-24 group-hover:opacity-100"
                  />
                  <div className="font-display text-[19px] font-semibold leading-snug text-vyoma-blue-deep transition-colors duration-200 group-hover:text-vyoma-blue">
                    {video.title}
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                  <span className="font-sans text-xs font-bold text-teal">Watch video</span>
                  <span className="inline-flex items-center gap-1 font-sans text-xs font-bold text-vyoma-blue">
                    <span>YouTube</span>
                    <span aria-hidden="true">↗</span>
                  </span>
                </div>
              </div>
            </a>
          );
        })}
      </div>

      {openAlbum && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpenAlbum(null);
          }}
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[rgba(11,20,32,0.92)] p-6 backdrop-blur-md sm:p-8"
        >
          <div className="mx-auto flex w-full max-w-[1160px] items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 px-5 py-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-sans text-[10.5px] font-bold uppercase tracking-eyebrow text-amber-gold">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{classifyAlbum(openAlbum.title).tag}</span>
              </div>
              <div className="mt-1.5 font-display text-2xl font-semibold text-white">{openAlbum.title}</div>
              <div className="mt-0.5 font-sans text-sm text-[var(--text-inverse-muted)]">
                {albumPhotoCount(openAlbum) || 6} photos
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenAlbum(null)}
              aria-label="Close"
              className="flex h-10 w-10 flex-shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border-inverse-strong)] text-2xl text-white transition-colors hover:bg-white/15"
            >
              ×
            </button>
          </div>

          <div className="mx-auto mt-6 grid w-full max-w-[1160px] grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {Array.isArray(openAlbum.images) ? (
              openAlbum.images.map((img, i) => (
                <div key={img.attachmentId ?? i} className="rounded-xl border border-white/10 bg-white/5 p-2">
                  <div className="aspect-[4/3] overflow-hidden rounded-lg">
                    {/* GAL-02: same fit="flat" fix as the album cover above,
                        matching THIS modal's own real background colour
                        (#0b1420, the same value the modal's own
                        bg-[rgba(11,20,32,0.92)] is built from) instead of a
                        white card backdrop, which would be a jarring
                        mismatch against this dark lightbox. */}
                    <SmartImage src={img.url} alt={img.alt || openAlbum.title} fit="flat" backdropColor="#0b1420" />
                  </div>
                  {img.caption && (
                    <div className="mt-2 px-1 font-sans text-xs text-[var(--text-inverse-muted)]">{img.caption}</div>
                  )}
                </div>
              ))
            ) : (
              Array.from({ length: openAlbum.count || 6 }).map((_, i) => (
                <div key={i} className="rounded-xl border border-white/10 bg-white/5 p-2">
                  <div className="aspect-[4/3] overflow-hidden rounded-lg">
                    <ImagePlaceholder shape="rect" caption="Photo" />
                  </div>
                  <div className="mt-2 px-1 font-sans text-xs text-[var(--text-inverse-muted)]">Caption to come.</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}
