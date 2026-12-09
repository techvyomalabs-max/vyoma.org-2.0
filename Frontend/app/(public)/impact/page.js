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

function MetricSection({ id, eyebrow, title, subtitle, items, bg = 'bg-white', accent = 'blue' }) {
  return (
    <section id={id} style={id ? { scrollMarginTop: '125px' } : undefined} className={`${bg} px-6 py-10 sm:px-8`}>
      <div className="mx-auto max-w-[1240px]">
        <div className="mb-2 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
            <span>{eyebrow}</span>
          </span>
        </div>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">{title}</h2>
          {subtitle && <p className="font-sans text-sm text-charcoal/70">{subtitle}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {toActiveContentArray(items).map((m) => (
            <MetricCard key={m.label} value={m.value} label={m.label} accent={accent} />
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
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-6 py-6 text-center shadow-[inset_0_-1px_0_rgba(255,255,255,0.75)] sm:px-8 sm:py-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-sky-mist),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-[1240px]">
          <div className="mb-2 flex justify-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-white/85 px-3 py-0.5 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal shadow-sm backdrop-blur-sm">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-teal" />
              <span>Impact</span>
            </span>
          </div>
          <h1 className="mx-auto max-w-[760px] font-display text-2xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep sm:text-[34px]">
            Measurable impact, timeless roots.
          </h1>
          <div
            aria-hidden="true"
            className="mx-auto mt-2.5 h-0.5 w-12 rounded-full bg-gradient-to-r from-vyoma-blue/70 to-teal/70"
          />
          <p className="mx-auto mb-4 mt-2.5 max-w-[660px] font-sans text-sm leading-relaxed text-charcoal/80 sm:text-base">
            Open reporting on the people and hours we invest, what we build, and the lives transformed across Sanskrit and IKS.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <DonateCta variant="solid">Support this work</DonateCta>
            <a
              href="#impact-breakdown"
              className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-white/90 px-4 py-2 font-sans text-xs font-semibold text-vyoma-blue shadow-sm transition-colors hover:border-vyoma-blue/40 hover:bg-sky-mist sm:text-sm"
            >
              <span>Explore metrics</span>
              <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
      </section>

      <KpiDashboard input={INPUT} impact={IMPACT} />
      <MetricSection
        id="impact-breakdown"
        eyebrow="Impact"
        title="Reach at scale"
        subtitle="Learners, touch-prints, and global digital footprint"
        items={IMPACT}
        bg="bg-sky-mist"
        accent="blue"
      />
      <MetricSection
        eyebrow="Input"
        title="What we invest"
        subtitle="Dedicated scholars, staff hours, and community efforts"
        items={INPUT}
        bg="bg-white"
        accent="teal"
      />
      <MetricSection
        eyebrow="Output achieved"
        title="What we've built"
        subtitle="Courses, research publications, and open Sanskrit resources"
        items={OUTPUT}
        bg="bg-sky-mist"
        accent="gold"
      />

      <CtaStrip badge="For Corporates & CSR Partners" heading="See these numbers grow with your support">
        <ContactCta subject="CSR partnership">Get CSR details</ContactCta>
      </CtaStrip>
    </div>
  );
}
