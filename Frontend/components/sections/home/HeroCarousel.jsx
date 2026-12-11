'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { useModal } from '@/components/layout/ModalProvider';

// Phase B: slide count is now data-driven (was hardcoded `const N = 5`,
// which silently ignored any slide added/removed/reordered/hidden via the
// admin CMS). `slides` is expected pre-filtered to `active` items by the
// caller (Home page.js), same as every other section.
export function HeroCarousel({ slides }) {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  const touchStartXRef = useRef(null);
  const { openDonate } = useModal();
  const n = slides.length;

  const goPrev = useCallback(() => {
    setIdx((i) => (i - 1 + n) % n);
  }, [n]);

  const goNext = useCallback(() => {
    setIdx((i) => (i + 1) % n);
  }, [n]);

  useEffect(() => {
    if (paused || hovering || n === 0) return;
    if (n === 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % n), 7000);
    return () => clearInterval(t);
  }, [paused, hovering, n]);

  if (n === 0) return null;
  const currentIdx = idx % n;
  const slide = slides[currentIdx];

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches?.[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX === null || endX === null || n <= 1) return;
    const delta = endX - startX;
    if (Math.abs(delta) < 40) return;
    if (delta > 0) goPrev();
    else goNext();
  };

  return (
    <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-4 py-10 sm:px-8 sm:py-12 lg:py-14">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--color-sky-mist),transparent_65%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 rounded-full bg-gradient-to-tr from-sky-mist/90 to-transparent blur-3xl"
      />

      <div className="relative mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-9 lg:grid-cols-[1fr_1.2fr] lg:gap-12">
        <div className="min-w-0">
          <div className="mb-3.5 inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-white/85 px-3.5 py-1 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal shadow-sm backdrop-blur-sm">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
            <span>Saṃskṛta · Saṃskṛti · Saṃskāra</span>
          </div>

          <h1
            key={currentIdx}
            className="break-words font-display text-3xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep transition-opacity duration-500 sm:text-4xl lg:text-[46px]"
          >
            {slide.heading}
          </h1>

          <div
            aria-hidden="true"
            className="mt-4 h-1 w-14 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold"
          />

          <p className="mt-4 max-w-[540px] break-words font-sans text-base leading-relaxed text-charcoal/80 sm:text-lg">
            {slide.body}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            {slide.cta?.label && (
              <Button
                href={slide.cta.href}
                target={slide.cta.external ? '_blank' : undefined}
                rel={slide.cta.external ? 'noopener noreferrer' : undefined}
                variant="solid"
                size="lg"
                className="max-w-full whitespace-normal sm:whitespace-nowrap"
              >
                {slide.cta.label}
              </Button>
            )}
            <Button
              variant="donation"
              size="lg"
              className="max-w-full whitespace-normal sm:whitespace-nowrap"
              onClick={openDonate}
            >
              Support Vyoma
            </Button>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border-subtle)] pt-4 font-sans text-xs font-medium text-charcoal/75">
            <span className="inline-flex items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-teal" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
              80G Tax Exempt (India)
            </span>
            <span aria-hidden="true" className="text-charcoal/25">•</span>
            <span>FCRA Approved</span>
            <span aria-hidden="true" className="text-charcoal/25">•</span>
            <span>100% Free Global Access</span>
          </div>
        </div>

        <div className="min-w-0">
          <div
            onMouseEnter={() => setHovering(true)}
            onMouseLeave={() => setHovering(false)}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') goPrev();
              else if (e.key === 'ArrowRight') goNext();
            }}
            className="relative"
          >
            {/* Ambient halo behind showcase */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-3 rounded-[30px] bg-gradient-to-tr from-vyoma-blue/20 via-sky-accent/25 to-amber-gold/20 opacity-80 blur-2xl"
            />
            {/* Layered card silhouette for physical depth on desktop */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-1 hidden translate-x-2 -translate-y-2 rotate-1 rounded-3xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/90 to-white/60 shadow-sm md:block"
            />

            {/* Main Liquid-Glass Showcase Frame */}
            <div className="group relative rounded-3xl border border-white/95 bg-white/85 p-2 shadow-[0_24px_60px_-15px_rgba(0,51,136,0.22),0_4px_16px_rgba(0,113,190,0.08)] ring-1 ring-vyoma-blue/12 backdrop-blur-xl sm:p-2.5">
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-sky-mist sm:aspect-[2/1]">
                {slides.map((s, i) => {
                  const isActive = i === currentIdx;
                  return (
                    <div
                      key={i}
                      className="absolute inset-0 transition-all duration-700 ease-out motion-reduce:transition-none"
                      style={{
                        opacity: isActive ? 1 : 0,
                        transform: isActive ? 'scale(1)' : 'scale(1.04)',
                        pointerEvents: isActive ? 'auto' : 'none',
                      }}
                    >
                      <ImagePlaceholder
                        src={s.image?.url}
                        alt={s.image?.alt || s.heading}
                        caption={`Hero photo ${i + 1}`}
                        shape="rect"
                        fit="cover"
                        sizes="(max-width: 1024px) 100vw, 680px"
                      />
                    </div>
                  );
                })}

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-32 bg-gradient-to-t from-vyoma-blue-darker/85 via-vyoma-blue-darker/30 to-transparent"
                />

                {n > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={goPrev}
                      aria-label="Previous photo"
                      className="absolute left-3 top-1/2 z-[2] flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/30 bg-black/45 text-base text-white shadow-card backdrop-blur-md transition-all duration-[var(--duration-fast)] hover:scale-110 hover:border-sky-accent hover:bg-vyoma-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-10 sm:w-10 md:opacity-85 md:group-hover:opacity-100"
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m15 18-6-6 6-6" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      aria-label="Next photo"
                      className="absolute right-3 top-1/2 z-[2] flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/30 bg-black/45 text-base text-white shadow-card backdrop-blur-md transition-all duration-[var(--duration-fast)] hover:scale-110 hover:border-sky-accent hover:bg-vyoma-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-10 sm:w-10 md:opacity-85 md:group-hover:opacity-100"
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                    </button>
                  </>
                )}

                {/* Floating Liquid-Glass HUD Caption Bar */}
                <div className="absolute inset-x-2.5 bottom-2.5 z-[2] overflow-hidden rounded-2xl border border-white/25 bg-vyoma-blue-darker/60 px-3.5 py-2 text-white shadow-card backdrop-blur-xl sm:inset-x-3 sm:bottom-3 sm:px-4 sm:py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-gold shadow-[0_0_8px_rgba(224,153,0,0.8)]" />
                      <span className="min-w-0 truncate font-sans text-xs font-medium text-white/95 sm:text-[13px]">
                        {slide.image?.alt || slide.heading}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 font-sans text-[11px] font-bold tracking-wider text-white tabular-nums">
                      {String(currentIdx + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}
                    </span>
                  </div>
                </div>

                {/* Crisp hairline progress ribbon */}
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 z-[3] h-[3px] bg-white/20">
                  {!paused && !hovering && (
                    <div
                      key={currentIdx}
                      className="hero-slide-progress-bar h-full w-full bg-gradient-to-r from-sky-accent via-white to-amber-gold"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Trendy Segmented Frosted Dock */}
            <div className="mt-4 flex items-center justify-center">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3.5 py-1.5 shadow-card ring-1 ring-white backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-vyoma-blue/10 p-0 text-[10px] text-vyoma-blue transition-all duration-[var(--duration-fast)] hover:bg-vyoma-blue hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
                >
                  {paused ? (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M8 5.14v14l11-7-11-7z" />
                    </svg>
                  ) : (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                  )}
                </button>

                <div className="h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

                <div className="flex items-center gap-1.5">
                  {slides.map((s, i) => {
                    const active = i === currentIdx;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setIdx(i)}
                        aria-label={`Show photo ${i + 1}`}
                        title={s.heading}
                        aria-current={active ? 'true' : undefined}
                        className={`relative h-2 cursor-pointer overflow-hidden rounded-full transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
                          i === idx ? 'w-5 bg-vyoma-blue' : 'w-2 bg-vyoma-blue/30 hover:bg-vyoma-blue/55'
                        }`}
                      >
                        {active && (
                          <span
                            className={`block h-full w-full rounded-full bg-gradient-to-r from-vyoma-blue to-teal ${
                              !paused && !hovering ? 'hero-slide-progress-bar' : ''
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
