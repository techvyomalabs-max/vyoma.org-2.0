import { Badge } from '@/components/common/Badge';

// The "badge + heading (+ optional subtext) on the left, action buttons on
// the right, blue band" CTA pattern closes almost every page in the source
// design system (AboutCTA, OurWorkCTA, CredibilityCTA, MediaCTA, CSRStrip,
// and the ad-hoc CTA blocks inside Roadmap/CoreTeam/OurPatrons/CurrentWork).
// BUG-01A: further compact-spacing pass. py-9 -> py-4 (the instructed
// target); the remaining internal vertical contributors are also trimmed
// where it doesn't hurt readability -- grid gap-6 -> gap-4, badge/heading
// gap mt-3.5 -> mt-2, heading/subtext gap mt-2.5 -> mt-1.5, and the
// heading (short, bold, single/double short line -- the same convention
// already used for every other heading sitewide, e.g. HeroCarousel.jsx's
// h1) now uses the existing `leading-tight` token instead of the
// inherited body leading-normal (1.6), which was the single largest
// remaining contributor to this block's height. The shared Badge
// component (its own established "inverse" tone, used everywhere else a
// badge appears) and the subtext paragraph are both left exactly as they
// were -- the subtext can run to two lines, and tightening body-text
// line-height hurts readability for comparatively little height gained.
export function CtaStrip({ badge, heading, subtext, children }) {
  return (
    <section className="grid grid-cols-1 items-center gap-4 bg-vyoma-blue px-8 py-4 sm:grid-cols-[1fr_auto]">
      <div>
        {badge && <Badge tone="inverse">{badge}</Badge>}
        <h3 className={`font-sans text-[26px] font-bold leading-tight text-white ${badge ? 'mt-2' : ''}`}>{heading}</h3>
        {subtext && <p className="mt-1.5 max-w-[480px] font-sans text-[17px] text-[var(--text-inverse-muted)]">{subtext}</p>}
      </div>
      <div className="flex flex-wrap gap-3">{children}</div>
    </section>
  );
}
