import { getImpactContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { DonateCta, ContactCta } from '@/components/sections/CtaButtons';
import { MetricCard } from '@/components/sections/impact/MetricCard';
import { KpiDashboard } from '@/components/sections/impact/KpiDashboard';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO } = await getImpactContent();
  const meta = pageMetadata({
    path: '/impact',
    title: SEO?.title || 'Impact',
    description:
      SEO?.description ||
      "Every number here represents a step in making Sanskrit and India's knowledge systems accessible to all — reported openly, with full financial transparency.",
  });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

function MetricSection({ eyebrow, title, items }) {
  return (
    <section className="bg-white px-8 py-12">
      <div className="mx-auto max-w-[1100px]">
        <div className="mb-2.5 font-sans text-[13px] font-bold uppercase tracking-eyebrow text-charcoal">{eyebrow}</div>
        <h2 className="mb-6 font-sans text-h2 font-bold text-vyoma-blue">{title}</h2>
        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
          {toActiveContentArray(items).map((m) => (
            <MetricCard key={m.label} value={m.value} label={m.label} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default async function ImpactPage() {
  const { IMPACT, INPUT, OUTPUT } = await getImpactContent();

  return (
    <div className="font-sans">
      {/* UI-07A: custom hero (not the shared PageHero -- this one embeds a
          DonateCta button, which PageHero doesn't support), brought in
          line with the same approved Sky Mist/Vyoma Blue/Charcoal
          combination as PageHero.jsx and the homepage. DonateCta's own
          shared default (`outline-inverse`, white-on-dark) is designed
          for a dark background -- explicitly overridden to `outline`
          (Vyoma Blue outline/text) here only, since this is now a light
          background; every other DonateCta call site (e.g. CtaStrip,
          still bg-vyoma-blue) is untouched and keeps the shared default. */}
      <section className="bg-sky-mist px-8 py-12 text-center">
        <div className="mb-3 font-sans text-[16px] font-bold uppercase tracking-eyebrow text-teal">
          Impact
        </div>
        <h1 className="mx-auto mb-3 max-w-[720px] font-sans text-h1 font-bold leading-tight text-vyoma-blue">
          Measurable impact, timeless roots.
        </h1>
        <p className="mx-auto mb-6 max-w-[640px] font-sans text-lg leading-normal text-charcoal">
          Every number here represents a step in making Sanskrit and India&apos;s knowledge systems accessible to
          all. We report our work openly, the people and hours we invest, what we produce, and the lives changed,
          so donors and partners can see exactly what their support builds.
        </p>
        <DonateCta variant="outline">Support this work</DonateCta>
      </section>

      <KpiDashboard input={INPUT} impact={IMPACT} />
      <MetricSection eyebrow="Impact" title="Reach at scale" items={IMPACT} />
      <MetricSection eyebrow="Input" title="What we invest" items={INPUT} />
      <MetricSection eyebrow="Output achieved" title="What we've built" items={OUTPUT} />

      <CtaStrip badge="For Corporates & CSR Partners" heading="See these numbers grow with your support">
        <ContactCta subject="CSR partnership">Get CSR details</ContactCta>
      </CtaStrip>
    </div>
  );
}
