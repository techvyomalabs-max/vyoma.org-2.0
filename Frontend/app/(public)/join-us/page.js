import Link from 'next/link';
import { getJoinUsContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { ContactCta } from '@/components/sections/CtaButtons';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO } = await getJoinUsContent();
  const meta = pageMetadata({
    path: '/join-us',
    title: SEO?.title || 'Join Us',
    description:
      SEO?.description ||
      "Whether you give your time, your skills, your company's support, or your career, there is a place for you in Vyoma's work.",
  });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

export default async function JoinUsPage() {
  const { TRACKS: TRACKS_ALL } = await getJoinUsContent();
  const TRACKS = toActiveContentArray(TRACKS_ALL);

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Join Us"
        eyebrowSize="text-[16px]"
        title="Careers, internships, and volunteering — one mission."
        body="Whether you give your time, your skills, your company's support, or your career, there is a place for you in Vyoma's work. Choose the path that fits you."
        maxWidth="max-w-[720px]"
      />

      <section className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto grid max-w-[1240px] gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {TRACKS.map((t) => (
            <Link
              key={t.title}
              href={t.href}
              className="group flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-white p-6 text-left shadow-card transition-all duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover"
            >
              <div>
                <div className="mb-2 font-display text-xl font-semibold text-vyoma-blue-deep">{t.title}</div>
                <div className="font-sans text-[15px] leading-relaxed text-charcoal/80">{t.body}</div>
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3.5 font-sans text-sm font-semibold text-vyoma-blue">
                <span>Explore pathway</span>
                <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <CtaStrip badge="Careers, Internships & Volunteering" heading="Want to be part of this?">
        <ContactCta>Get in touch</ContactCta>
      </CtaStrip>
    </div>
  );
}
