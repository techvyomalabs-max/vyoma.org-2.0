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
    <section className="bg-white px-6 py-12 sm:px-8">
      <div className="mx-auto max-w-[1240px]">
        <div className="mb-2 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">{eyebrow}</div>
        <h2 className="mb-6 font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">{title}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-6 py-12 text-center sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-sky-mist),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-[1240px]">
          <div className="mb-3 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">
            Impact
          </div>
          <h1 className="mx-auto mb-3 max-w-[760px] font-display text-3xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep sm:text-h1">
            Measurable impact, timeless roots.
          </h1>
          <p className="mx-auto mb-6 max-w-[660px] font-sans text-lg leading-relaxed text-charcoal/80">
            Every number here represents a step in making Sanskrit and India&apos;s knowledge systems accessible to
            all. We report our work openly, the people and hours we invest, what we produce, and the lives changed,
            so donors and partners can see exactly what their support builds.
          </p>
          <DonateCta variant="solid">Support this work</DonateCta>
        </div>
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
