import Image from 'next/image';
import { SmartImage } from './SmartImage';

// Replaces the source design system's <image-slot> (a design-tool-only custom
// element with no meaning in production). No real photography exists yet
// (see assets/README.md in the source) — every call site either passes a real
// `src` once media is supplied, or falls back to this neutral placeholder.
//
// `fit="contain"` (default) shows the whole photo via SmartImage's
// blurred-backdrop technique — the right behavior for a profile/content
// photo of unknown aspect ratio. `fit="cover"` keeps the original
// edge-to-edge crop and is reserved for full-bleed banner/decorative use
// (HeroCarousel only, by deliberate design choice, not an oversight).
// `fit="auto"` delegates to SmartImage's own per-photo runtime measurement
// (see its header comment) — cover only where provably safe for that
// photo/box pairing, contain+blur otherwise.
// `fit="flat"` delegates to SmartImage's solid-backdrop mode — for a photo
// already known to sit on a specific uniform background color (e.g.
// background-removed and recomposited onto a flat color), filling any
// leftover space with that exact color instead of a blurred copy.
// `shape="rounded-left"`: only the left corners are rounded — for a photo
// that sits flush against a straight divider/border on its right (e.g. an
// image-left/text-right card), so the divider meets a straight edge
// instead of leaving a small notch where a fully-rounded corner pulls away
// from it.
export function ImagePlaceholder({ src, alt = '', caption, shape = 'rounded', className = '', fit = 'contain', backdropColor, sizes = '(max-width: 1024px) 100vw, 50vw' }) {
  const radius =
    shape === 'circle' ? 'rounded-full' : shape === 'pill' ? 'rounded-pill' : shape === 'rounded-left' ? 'rounded-l-md' : 'rounded-md';

  if (src) {
    if (fit === 'cover') {
      return (
        <div className={`relative w-full h-full overflow-hidden ${radius} ${className}`}>
          <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" />
        </div>
      );
    }
    return (
      <div className={`h-full w-full overflow-hidden ${radius} ${className}`}>
        <SmartImage
          src={src}
          alt={alt}
          fit={fit === 'auto' || fit === 'flat' ? fit : 'contain'}
          {...(backdropColor ? { backdropColor } : {})}
        />
      </div>
    );
  }

  return (
    <div
      // Task 7D.12 (A11Y-01/A11Y-02): text-charcoal/50 measured 2.85:1
      // against bg-sky-mist (axe-core, WCAG AA requires 4.5:1) -- /70
      // clears it with margin.
      className={`w-full h-full flex flex-col items-center justify-center gap-1.5 bg-sky-mist text-charcoal/70 text-xs font-sans font-medium text-center px-3 ${radius} ${className}`}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-vyoma-blue/45"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <circle cx="8.5" cy="9.5" r="1.5" />
        <path d="m21 15-4.5-4.5a1.5 1.5 0 0 0-2.1 0L7 18" />
      </svg>
      <span>{caption || 'Image coming soon'}</span>
    </div>
  );
}
