import Link from 'next/link';
import { getAboutContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CmsCtaStrip } from '@/components/sections/CmsCtaStrip';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { pageMetadata } from '@/lib/seo';
import { getCommunityStats } from '@/services/communityStatsService';
import { learnersPhrase } from '@/lib/liveCounts.mjs';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO } = await getAboutContent();
  const meta = pageMetadata({
    path: '/about',
    title: SEO?.title || 'About',
    description:
      SEO?.description ||
      "Founded in Bengaluru, Vyoma Linguistic Labs Foundation has grown into the organisation behind India's largest free Sanskrit e-learning ecosystem, serving over a lakh learners worldwide.",
  });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

export default async function AboutPage() {
  // Started first so it loads in parallel with the page content.
  const liveStatsPromise = getCommunityStats();
  const { EXPLORE_MORE_LINKS: LINKS_ALL, CTA_STRIPS } = await getAboutContent();
  const liveStats = await liveStatsPromise;
  const ABOUT_TO_PEOPLE = {
    '/about/leadership': '/people/leadership',
    '/about/core-team': '/people/core-team',
  };
  const EXPLORE_MORE_LINKS = (LINKS_ALL || [])
    .filter((l) => l.active !== false)
    .map((l) => ({ ...l, href: ABOUT_TO_PEOPLE[l.href] || l.href }));

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="About Vyoma"
        eyebrowSize="text-[16px]"
        title="A nonprofit dedicated to keeping Saṃskṛtam a living, learnable language."
      />

      <section className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto max-w-[820px]">
          <div className="mb-2 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">Foundation Overview</div>
          <h2 className="mb-4 font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">Who we are</h2>
          <p className="mb-4 font-sans text-[17px] leading-relaxed text-charcoal/85">
            Founded in Bengaluru, Vyoma Linguistic Labs Foundation has grown into the organisation behind India&apos;s
            largest free Sanskrit e-learning ecosystem, serving {learnersPhrase(liveStats.learners)} across the world. Our work spans
            structured online courses, digital libraries, language technology, research, and outreach, all built on
            the SSS framework: Saṃskṛtam (knowledge tradition), Saṃskṛtiḥ (culture and heritage), and Saṃskāraḥ
            (values and virtues).
          </p>
          <p className="font-sans text-[17px] leading-relaxed text-charcoal/85">
            What sets Vyoma apart is a rare combination: deep traditional scholarship, measurable digital-scale
            impact, and full financial transparency. From a young learner in a rural classroom to a researcher in a
            university, we make authentic Sanskrit accessible to anyone who wants it, at no cost wherever we can.
          </p>
        </div>
      </section>

      <section className="border-y border-[var(--border-subtle)] bg-sky-tint px-6 py-12 sm:px-8">
        <div className="mx-auto grid max-w-[1240px] items-center gap-10 sm:grid-cols-2 lg:gap-12">
          <div className="h-[290px] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white p-1.5 shadow-card">
            <ImagePlaceholder
              src="https://d212p1v4mp4t9l.cloudfront.net/media/1797334258232-07de2386e4f86895.png"
              alt="Vyoma's mission, vision, and goal"
              shape="rounded"
              caption="Drop a real photo of Vyoma's classes or scholars here"
            />
          </div>
          <div>
            <div className="mb-2 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">Purpose &amp; Mandate</div>
            <h2 className="mb-4 font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">Our mission</h2>
            <p className="mb-4 font-sans text-[17px] leading-relaxed text-charcoal/85">
              Vyoma Linguistic Labs Foundation builds free, scholarship-backed Sanskrit education and language
              technology at global scale — grounded in authentic tradition, delivered through modern digital
              infrastructure.
            </p>
            <p className="font-sans text-[17px] leading-relaxed text-charcoal/85">
              We report our impact with real, dated numbers and full financial transparency to every donor, CSR
              partner, and grant body we work with.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto max-w-[1240px]">
          <div className="mb-2 text-center font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">The 3S Framework</div>
          <h2 className="mb-3 text-center font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">Our vision</h2>
          <p className="mx-auto mb-10 max-w-[700px] text-center font-sans text-[17px] leading-relaxed text-charcoal/80">
            To transform every individual through &apos;3S&apos; consciousness: Saṃskṛtam (knowledge tradition),
            Saṃskṛtiḥ (wellness, culture, and heritage), and Saṃskāraḥ (values and virtues).
          </p>
          <div className="mb-12 grid gap-6 sm:grid-cols-3">
            {[
              { term: 'Saṃskṛtam', text: 'The knowledge tradition — a living language, not a relic, carried forward through rigorous scholarship.' },
              { term: 'Saṃskṛtiḥ', text: "Culture and heritage — India's intellectual and artistic inheritance, made accessible to anyone curious about it." },
              { term: 'Saṃskāraḥ', text: 'Values and virtues — the character-building dimension of traditional learning, relevant far beyond the classroom.' },
            ].map((p) => (
              <div key={p.term} className="rounded-xl border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-white p-6 shadow-card">
                <div className="mb-2 font-display text-xl font-semibold leading-tight text-vyoma-blue-deep">{p.term}</div>
                <div className="font-sans text-[15px] leading-relaxed text-charcoal/80">{p.text}</div>
              </div>
            ))}
          </div>
          <div className="mx-auto max-w-[520px] rounded-2xl border border-[var(--border-subtle)] bg-sky-tint px-8 py-8 text-center shadow-sm">
            <div className="mb-2 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">2032 Horizon</div>
            <div className="font-display text-5xl font-semibold leading-none tracking-tight text-vyoma-blue-deep tabular-nums sm:text-[56px]">
              1 Million
            </div>
            <div className="mt-2.5 font-sans text-base font-medium text-charcoal/80">people reached by 2032</div>
          </div>
        </div>
      </section>

      <section className="border-t border-[var(--border-subtle)] bg-sky-tint px-6 py-12 sm:px-8">
        <div className="mx-auto max-w-[1240px]">
          <h2 className="mb-8 text-center font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">
            Explore more
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {EXPLORE_MORE_LINKS.map((l) => (
              <Link
                key={l.label}
                href={l.href}
                prefetch={false}
                className="group flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-white p-6 shadow-card transition-all duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover"
              >
                <div>
                  <div className="mb-2 font-display text-lg font-semibold text-vyoma-blue-deep">{l.label}</div>
                  <div className="font-sans text-sm leading-relaxed text-charcoal/80">{l.text}</div>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 font-sans text-sm font-semibold text-vyoma-blue">
                  <span>Explore</span>
                  <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <CmsCtaStrip strips={CTA_STRIPS} type="pages/about" stripId="support" />
    </div>
  );
}
