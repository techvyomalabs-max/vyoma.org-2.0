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
  const slide = slides[idx % n];

  return (
    <section className="bg-sky-mist px-8 py-12">
      <div className="mx-auto flex max-w-[1100px] flex-wrap items-center gap-8 sm:gap-12">
        {/* RESP-02 — root cause: both columns below carried a flat
            min-w-[280px] (and the CTA buttons whitespace-nowrap) with no
            mobile-specific relief, so on a narrow phone (360-440px wide,
            minus this section's own px-8 gutters) the two columns' combined
            minimum content width, and a long CTA label's unbroken single
            line, could each exceed the viewport and push the page into
            horizontal scroll -- which is what read as "clipped" headings
            and descriptions (part of them sat past the right edge of the
            screen). w-full + min-w-0 at the base size removes that floor
            entirely below the sm breakpoint (640px), letting each column
            take exactly the viewport's own available width and wrap
            naturally; sm:min-w-[280px] restores the exact original
            side-by-side behavior unchanged from sm and up (tablet/desktop
            untouched). */}
        <div className="flex h-[480px] w-full min-w-0 flex-1 basis-[320px] flex-col sm:min-w-[280px]">
          <div className="flex flex-1 flex-col justify-center">
            <h1 key={idx} className="mb-2.5 break-words font-sans text-h1 font-semibold leading-tight text-vyoma-blue">
              {slide.heading}
            </h1>
            <p className="max-w-[480px] break-words font-sans text-xl text-charcoal">
              {slide.body}
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {slide.cta?.label && (
              <Button
                href={slide.cta.href}
                target={slide.cta.external ? '_blank' : undefined}
                rel={slide.cta.external ? 'noopener noreferrer' : undefined}
                variant="solid"
                size="lg"
                className="max-w-full whitespace-normal px-3.5 sm:whitespace-nowrap"
              >
                {slide.cta.label}
              </Button>
            )}
            {/* UI-10A: the approved donation gold treatment -- same
                openDonate() action as every DonateCta/CtaStrip "Donate"
                button, now matching them visually too. */}
            <Button
              variant="donation"
              size="lg"
              className="max-w-full whitespace-normal px-3.5 sm:whitespace-nowrap"
              onClick={openDonate}
            >
              Support Vyoma
            </Button>
          </div>
        </div>
        <div className="w-full min-w-0 flex-[2_1_480px] sm:min-w-[280px]">
          <div onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}>
            <div className="relative aspect-[2/1] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] shadow-card">
              {slides.map((s, i) => (
                <div
                  key={i}
                  className="absolute inset-0 transition-opacity duration-[0.6s]"
                  style={{ opacity: i === idx ? 1 : 0, pointerEvents: i === idx ? 'auto' : 'none' }}
                >
                  {/* fit="cover": this is a full-bleed hero banner, not a
                      content photo — an immersive edge-to-edge crop is the
                      intended design here, so it deliberately keeps the
                      original crop behavior rather than the new
                      show-the-whole-photo treatment used elsewhere. */}
                  <ImagePlaceholder
                    src={s.image?.url}
                    alt={s.image?.alt || s.heading}
                    caption={`Hero photo ${i + 1}`}
                    shape="rect"
                    fit="cover"
                  />
                </div>
              ))}
              <button
                onClick={() => setIdx((i) => (i - 1 + n) % n)}
                aria-label="Previous photo"
                className="absolute bottom-2.5 left-3 z-[2] flex h-[32px] w-[32px] cursor-pointer items-center justify-center rounded-full bg-black/35 text-base text-white backdrop-blur-sm transition-colors duration-[var(--duration-fast)] hover:bg-black/55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                ‹
              </button>
              <button
                onClick={() => setIdx((i) => (i + 1) % n)}
                aria-label="Next photo"
                className="absolute bottom-2.5 right-3 z-[2] flex h-[32px] w-[32px] cursor-pointer items-center justify-center rounded-full bg-black/35 text-base text-white backdrop-blur-sm transition-colors duration-[var(--duration-fast)] hover:bg-black/55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                ›
              </button>
            </div>
            <div className="mt-3.5 flex items-center justify-center gap-2.5">
              <button
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
                className="flex h-[24px] w-[24px] cursor-pointer items-center justify-center rounded-full bg-vyoma-blue/15 p-0 text-[10px] text-vyoma-blue transition-colors duration-[var(--duration-fast)] hover:bg-vyoma-blue/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
              >
                {paused ? '▶' : '❙❙'}
              </button>
              {slides.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setIdx(i)}
                  aria-label={`Show photo ${i + 1}`}
                  className={`h-2.5 cursor-pointer rounded-full p-0 transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
                    i === idx ? 'w-6' : 'w-2.5 hover:bg-vyoma-blue/55'
                  } ${i === idx ? 'bg-vyoma-blue' : 'bg-vyoma-blue/30'}`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
