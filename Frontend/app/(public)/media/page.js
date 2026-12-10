import Link from 'next/link';
import { getMediaContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { MediaCta } from '@/components/sections/media/MediaCta';
import { pageMetadata } from '@/lib/seo';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media',
  title: 'Media',
  description: "How Vyoma's work is seen, shared, and remembered — our writing, our press coverage, and moments from the field.",
});

export default async function MediaPage() {
  const { MEDIA_SECTIONS } = await getMediaContent();

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Media"
        eyebrowSize="text-[16px]"
        title="Stories, coverage, and updates."
        body="How Vyoma's work is seen, shared, and remembered, our writing, our press coverage, and moments from the field."
      />

      <section className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto grid max-w-[1240px] gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {MEDIA_SECTIONS.map((s) => (
            <Link
              key={s.title}
              href={s.href}
              className="group flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] border-t-[3px] border-t-vyoma-blue bg-white p-6 shadow-card transition-all duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover"
            >
              <div>
                <div className="font-display text-xl font-semibold text-vyoma-blue-deep">{s.title}</div>
                <p className="mt-2 font-sans text-[15px] leading-relaxed text-charcoal/80">{s.body}</p>
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3.5 font-sans text-sm font-semibold text-vyoma-blue">
                <span>View {s.title}</span>
                <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <MediaCta />
    </div>
  );
}
