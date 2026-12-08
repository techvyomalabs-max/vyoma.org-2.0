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
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-2 shadow-hover">
              <div className="relative aspect-[2/1] w-full overflow-hidden rounded-xl bg-sky-mist">
                {slides.map((s, i) => (
                  <div
                    key={i}
                    className="absolute inset-0 transition-opacity duration-[0.6s]"
                    style={{ opacity: i === idx ? 1 : 0, pointerEvents: i === idx ? 'auto' : 'none' }}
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
                ))}
                <button
                  onClick={() => setIdx((i) => (i - 1 + n) % n)}
                  aria-label="Previous photo"
                  className="absolute bottom-3 left-3 z-[2] flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/45 text-base text-white transition-colors duration-[var(--duration-fast)] hover:bg-black/65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
                <button
                  onClick={() => setIdx((i) => (i + 1) % n)}
                  aria-label="Next photo"
                  className="absolute bottom-3 right-3 z-[2] flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/45 text-base text-white transition-colors duration-[var(--duration-fast)] hover:bg-black/65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 px-2.5 pb-1 pt-2.5">
                <div className="min-w-0 truncate font-sans text-xs font-medium text-charcoal/70">
                  {slide.image?.alt || slide.heading}
                </div>
                <span className="shrink-0 font-sans text-[11px] font-semibold tracking-wide text-charcoal/55 tabular-nums">
                  0{currentIdx + 1} / 0{n}
                </span>
              </div>
            </div>
            <div className="mt-3.5 flex items-center justify-center gap-2.5">
              <button
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-vyoma-blue/10 p-0 text-[10px] text-vyoma-blue transition-colors duration-[var(--duration-fast)] hover:bg-vyoma-blue/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
              >
                {paused ? '▶' : '❙❙'}
              </button>
              {slides.map((_, i) => (
                <button
                  key={i}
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
    </section>
  );
}
