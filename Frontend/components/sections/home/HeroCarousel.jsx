'use client';

import { useEffect, useState } from 'react';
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
  const { openDonate } = useModal();
  const n = slides.length;

  useEffect(() => {
    if (paused || hovering || n === 0) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % n), 7000);
    return () => clearInterval(t);
  }, [paused, hovering, n]);

  if (n === 0) return null;
  const currentIdx = idx % n;
  const slide = slides[currentIdx];

  return (
    <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-6 py-12 sm:px-8 lg:py-16">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--color-sky-mist),transparent_65%)]"
      />
      <div className="relative mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-10 lg:grid-cols-[1.02fr_1.18fr] lg:gap-12">
        <div className="min-w-0">
          <div className="mb-3 inline-flex items-center gap-2 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-teal" />
            <span>Saṃskṛta · Saṃskṛti · Saṃskāra</span>
          </div>
          <h1
            key={idx}
            className="break-words font-display text-3xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep sm:text-4xl lg:text-[46px]"
          >
            {slide.heading}
          </h1>
          <p className="mt-4 max-w-[540px] break-words font-sans text-lg leading-relaxed text-charcoal/80">
            {slide.body}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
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
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--border-subtle)] pt-5 font-sans text-xs font-medium text-charcoal/75">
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
          <div onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}>
            <div className="group relative rounded-2xl border border-white/80 bg-white/80 p-2 shadow-hover ring-1 ring-vyoma-blue/10 backdrop-blur-md">
              <div className="relative aspect-[2/1] w-full overflow-hidden rounded-xl bg-sky-mist">
                {slides.map((s, i) => {
                  const isActive = i === currentIdx;
                  return (
                    <div
                      key={i}
                      className="absolute inset-0 transition-all duration-700 ease-out motion-reduce:transition-none"
                      style={{
                        opacity: isActive ? 1 : 0,
                        transform: isActive ? 'scale(1)' : 'scale(1.03)',
                        pointerEvents: isActive ? 'auto' : 'none',
                      }}
                    >
                      <ImagePlaceholder
                        src={s.image?.url}
                        alt={s.image?.alt || s.heading}
                        caption={`Hero photo ${i + 1}`}
                        shape="rect"
                        fit="cover"
                        sizes="(max-width: 1024px) 100vw, 660px"
                      />
                    </div>
                  );
                })}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-28 bg-gradient-to-t from-vyoma-blue-darker/80 via-vyoma-blue-darker/25 to-transparent"
                />
                <button
                  type="button"
                  onClick={() => setIdx((i) => (i - 1 + n) % n)}
                  aria-label="Previous photo"
                  className="absolute left-3 top-1/2 z-[2] flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/45 text-base text-white shadow-card backdrop-blur-md transition-all duration-[var(--duration-fast)] hover:scale-105 hover:border-white/45 hover:bg-vyoma-blue/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:opacity-85 md:group-hover:opacity-100"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => setIdx((i) => (i + 1) % n)}
                  aria-label="Next photo"
                  className="absolute right-3 top-1/2 z-[2] flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/45 text-base text-white shadow-card backdrop-blur-md transition-all duration-[var(--duration-fast)] hover:scale-105 hover:border-white/45 hover:bg-vyoma-blue/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:opacity-85 md:group-hover:opacity-100"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
                <div className="absolute inset-x-3 bottom-3 z-[2] flex items-center justify-between gap-3 rounded-xl border border-white/20 bg-vyoma-blue-darker/55 px-3.5 py-2 text-white shadow-card backdrop-blur-md">
                  <div className="flex min-w-0 items-center gap-2">
                    <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-accent" />
                    <span className="min-w-0 truncate font-sans text-xs font-medium text-white/95">
                      {slide.image?.alt || slide.heading}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full border border-white/20 bg-white/15 px-2.5 py-0.5 font-sans text-[11px] font-semibold tracking-wider text-white tabular-nums">
                    {String(currentIdx + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}
                  </span>
                </div>
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 z-[3] h-0.5 bg-white/20">
                  {!paused && !hovering && (
                    <div
                      key={currentIdx}
                      className="hero-slide-progress-bar h-full w-full bg-sky-accent"
                    />
                  )}
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-center">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-[var(--border-subtle)] bg-white/85 px-3.5 py-1.5 shadow-sm backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-vyoma-blue/10 p-0 text-[10px] text-vyoma-blue transition-colors duration-[var(--duration-fast)] hover:bg-vyoma-blue/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
                >
                  {paused ? '▶' : '❙❙'}
                </button>
                {slides.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setIdx(i)}
                    aria-label={`Show photo ${i + 1}`}
                    className={`h-2 cursor-pointer rounded-full p-0 transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
                      i === idx ? 'w-5 bg-vyoma-blue' : 'w-2 bg-vyoma-blue/30 hover:bg-vyoma-blue/55'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
