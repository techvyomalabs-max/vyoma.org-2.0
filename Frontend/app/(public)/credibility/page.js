import Link from 'next/link';
import { getCredibilityContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { ContactCta } from '@/components/sections/CtaButtons';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';
import { isHiddenCredibilityPath } from '@/lib/navConfig';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO } = await getCredibilityContent();
  const meta = pageMetadata({
    path: '/credibility',
    title: SEO?.title || 'Credibility',
    description:
      SEO?.description ||
      'Vyoma opens its record to the people who fund and partner with it — reports, registrations, and recognition, all in one place.',
  });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

export default async function CredibilityPage() {
  const { CREDIBILITY_SECTIONS: SECTIONS_ALL } = await getCredibilityContent();
  // Tiles for withdrawn sub-pages (e.g. the Audit Reports tile the migration
  // appended to the stored grid) are skipped here; the stored data is kept.
  const CREDIBILITY_SECTIONS = toActiveContentArray(SECTIONS_ALL).filter((s) => !isHiddenCredibilityPath(s.href));

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Credibility"
        eyebrowSize="text-[16px]"
        title="Transparency you can verify."
        body="Vyoma opens its record to the people who fund and partner with it, our reports, registrations, and recognition, all in one place. Look as closely as you like; that's the point."
      />

      <section className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto grid max-w-[1240px] gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {CREDIBILITY_SECTIONS.map((s) => (
            <div
              key={s.title}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-white p-6 shadow-card transition-all duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover"
            >
              <div>
                <div className="mb-2 font-display text-xl font-semibold text-vyoma-blue-deep">{s.title}</div>
                <p className="mb-5 font-sans text-[15px] leading-relaxed text-charcoal/80">{s.body}</p>
              </div>
              <Link
                href={s.href}
                className="inline-flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3.5 font-sans text-sm font-semibold text-vyoma-blue transition-colors hover:text-vyoma-blue-deep"
              >
                <span>{s.cta}</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          ))}
        </div>
      </section>

      <CtaStrip
        heading="Evaluating Vyoma as a partner?"
        subtext="Our team can walk you through our governance, reports, and registrations, or share anything you need for due diligence."
      >
        <ContactCta>Contact our team</ContactCta>
      </CtaStrip>
    </div>
  );
}
