import Link from 'next/link';
import { getAboutContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { DonateCta, ContactCta } from '@/components/sections/CtaButtons';
import { OurStoryTimeline } from '@/components/sections/about/OurStoryTimeline';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/about/our-story',
  title: 'Our Story',
  description: "Vyoma began in 2010 with a single Sanskrit self-learning product. This is the story of how it grew into India's largest free Sanskrit e-learning ecosystem, year by year.",
});

export default async function OurStoryPage() {
  const { TIMELINE_FULL } = await getAboutContent();
  const TIMELINE = toActiveContentArray(TIMELINE_FULL);
  const datedCount = TIMELINE.filter((t) => /\d{4}/.test(String(t.year || ''))).length;
  const upcomingCount = TIMELINE.filter((t) => String(t.year || '').trim() === '[TBC]').length;

  return (
    <div className="font-sans">
      <PageHero
        compact
        eyebrow="About Vyoma"
        eyebrowSize="text-[14px]"
        title="Our story"
        body="From a single Sanskrit self-learning product in 2010 to India’s largest free Sanskrit e-learning ecosystem — year by year."
      >
        <div className="mx-auto mt-4 grid max-w-[920px] grid-cols-2 gap-2.5 text-left lg:grid-cols-4">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md">
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Founded</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">First Launch</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep">2010</div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md">
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Milestones</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Delivered</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep">{datedCount}</div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-gold/35 bg-white/90 px-3.5 py-2.5 shadow-sm backdrop-blur-md">
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-amber-gold">Highlight</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Digital OTT</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep">2025</div>
          </div>

          <Link
            href="/about/roadmap"
            prefetch={false}
            className="group flex items-center justify-between gap-2 rounded-xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/90 to-white px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/35 hover:shadow-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-vyoma-blue">
                {upcomingCount > 0 ? `${upcomingCount} Upcoming` : '2032 Vision'}
              </div>
              <div className="font-sans text-xs font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">Roadmap</div>
            </div>
            <span aria-hidden="true" className="text-base font-bold text-vyoma-blue transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        </div>
      </PageHero>

      <OurStoryTimeline items={TIMELINE} />

      <CtaStrip
        badge="Support our mission"
        heading="Help keep Sanskrit alive for the next generation."
        subtext="Your support brings free, authentic Sanskrit learning to people who could never otherwise access it."
      >
        <DonateCta />
        <ContactCta subject="Institutional partnership">Partner with us</ContactCta>
      </CtaStrip>
    </div>
  );
}
