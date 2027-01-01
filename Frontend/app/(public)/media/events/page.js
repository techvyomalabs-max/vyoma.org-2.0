import Link from 'next/link';
import { getEvents } from '@/services/mediaService';
import { PageHero } from '@/components/sections/PageHero';
import { MediaCta } from '@/components/sections/media/MediaCta';
import { EventCard } from '@/components/sections/media/EventCard';
import { EventsPastClient } from '@/components/sections/media/EventsPastClient';
import { pageMetadata } from '@/lib/seo';

// EVENT_CATEGORIES is static filter-chip config, not fetched content —
// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media/events',
  title: 'Events',
  description: "Where Vyoma's work meets people — talks, workshops, visits, and gatherings through the year.",
});

export default async function EventsPage() {
  const { upcoming, past, categories } = await getEvents();

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Media"
        eyebrowSize="text-[16px]"
        title="Events"
        body="Where Vyoma's work meets people, talks, workshops, visits, and gatherings through the year."
      />

      <section className={upcoming.length === 0 ? 'border-b border-[var(--border-subtle)] bg-white px-4 py-5 sm:px-8 sm:py-6' : 'border-b border-[var(--border-subtle)] bg-white px-4 py-8 sm:px-8 sm:py-10'}>
        <div className="mx-auto max-w-[1140px]">
          {upcoming.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-vyoma-blue/15 bg-gradient-to-r from-sky-mist/65 via-sky-tint to-white px-5 py-3.5 shadow-xs">
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-vyoma-blue ring-1 ring-vyoma-blue/12 shadow-xs"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal ring-1 ring-vyoma-blue/10">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                      <span>Upcoming Events</span>
                    </span>
                    <h2 className="font-display text-base font-semibold text-vyoma-blue-deep sm:text-lg">
                      No scheduled events right now
                    </h2>
                  </div>
                  <p className="mt-0.5 font-sans text-xs text-charcoal/75 sm:text-caption">
                    Check back soon for new talks, workshops, and Sanskrit gatherings — or get notified by email.
                  </p>
                </div>
              </div>
              <Link
                href="/media/newsletter"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-vyoma-blue px-4 py-2 font-sans text-xs font-semibold text-white shadow-xs transition-colors hover:bg-vyoma-blue-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
              >
                <span>Subscribe to newsletter</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-3 py-1 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                    <span>Schedule</span>
                  </span>
                  <h2 className="mt-2 font-display text-h2 font-semibold text-vyoma-blue-deep">Upcoming Events</h2>
                </div>
                <span className="inline-flex items-center rounded-full border border-vyoma-blue/12 bg-sky-mist/60 px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue-deep">
                  {upcoming.length} {upcoming.length === 1 ? 'event' : 'events'}
                </span>
              </div>
              <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {upcoming.map((e, idx) => (
                  <EventCard key={`${e.title}-${e.date}-${idx}`} event={e} />
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="bg-sky-mist/70 px-4 py-8 sm:px-8 sm:py-10">
        <div className="mx-auto max-w-[1140px]">
          <div className="mb-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal shadow-xs ring-1 ring-vyoma-blue/10">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Archive</span>
            </span>
            <h2 className="mt-2 font-display text-h2 font-semibold text-vyoma-blue-deep">Past Events</h2>
          </div>
          <EventsPastClient events={past} categories={categories} />
        </div>
      </section>

      <MediaCta />
    </div>
  );
}
