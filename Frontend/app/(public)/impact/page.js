import { getImpactContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CmsCtaStrip } from '@/components/sections/CmsCtaStrip';
import { DonateCta } from '@/components/sections/CtaButtons';
import { MetricCard } from '@/components/sections/impact/MetricCard';
import { KpiDashboard } from '@/components/sections/impact/KpiDashboard';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';
import { resolveSectionSubtitle } from '@/lib/impactSectionSubtitles.mjs';
import { formatImpactMetricItems, splitInputAndEvents } from '@/lib/impactMetricsFormat.mjs';
import { resolveImpactPageText, resolveSectionHeading } from '@/lib/impactPageText.mjs';
import { getCommunityStats } from '@/services/communityStatsService';
import { withLiveCourseCount } from '@/lib/liveCounts.mjs';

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

// The anchor the explore-metrics button scrolls to (fixed; only its label is
// editable). It is on the Reach at scale section, as on the live page.
const BREAKDOWN_ANCHOR = 'impact-breakdown';

function MetricSection({ id, eyebrow, title, subtitle, items, bg = 'bg-white', accent = 'blue' }) {
  return (
    <section id={id} style={id ? { scrollMarginTop: '125px' } : undefined} className={`${bg} px-6 py-10 sm:px-8`}>
      <div className="mx-auto max-w-[1240px]">
        {eyebrow && (
          <div className="mb-2 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-0.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal shadow-sm">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>{eyebrow}</span>
            </span>
          </div>
        )}
        {(title || subtitle) && (
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            {title && <h2 className="font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">{title}</h2>}
            {subtitle && <p className="font-sans text-sm text-charcoal/70">{subtitle}</p>}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {toActiveContentArray(items).map((m) => (
            <MetricCard key={m.label} value={m.value} label={m.label} accent={accent} />
          ))}
        </div>
      </div>
    </section>
  );
}

// Order, colours and data source of the metric sections (fixed in code).
// EVENTS (Events / Talks) is split out of INPUT by lib/impactMetricsFormat.mjs
// unless a separate EVENTS list is stored.
const METRIC_SECTIONS = [
  { key: 'IMPACT', bg: 'bg-sky-mist', accent: 'blue' },
  { key: 'INPUT', bg: 'bg-white', accent: 'teal' },
  { key: 'EVENTS', bg: 'bg-sky-mist', accent: 'blue' },
  { key: 'OUTPUT', bg: 'bg-sky-mist', accent: 'gold' },
];

export default async function ImpactPage() {
  // Started first so it loads in parallel with the page content.
  const liveStatsPromise = getCommunityStats();
  const { IMPACT, INPUT, OUTPUT, EVENTS, IMPACT_OVERVIEW, SECTION_SUBTITLES, IMPACT_PAGE_TEXT, SECTION_HEADINGS, CTA_STRIPS } = await getImpactContent();
  const liveStats = await liveStatsPromise;
  const text = resolveImpactPageText(IMPACT_PAGE_TEXT);
  const formattedImpact = formatImpactMetricItems(toActiveContentArray(IMPACT));
  const { input: formattedInput, events: splitEvents } = splitInputAndEvents(toActiveContentArray(INPUT));
  const formattedEvents = Array.isArray(EVENTS) && EVENTS.length > 0
    ? formatImpactMetricItems(toActiveContentArray(EVENTS))
    : splitEvents;
  // "Courses" shows Sanskrit From Home's live total when available.
  const formattedOutput = withLiveCourseCount(formatImpactMetricItems(toActiveContentArray(OUTPUT)), liveStats.courses);
  const items = { IMPACT: formattedImpact, INPUT: formattedInput, EVENTS: formattedEvents, OUTPUT: formattedOutput };
  // As on the live page: Events / Talks only when it has metrics; the other
  // sections are always rendered.
  const sections = METRIC_SECTIONS.filter((s) => s.key !== 'EVENTS' || formattedEvents.length > 0);
  // Events / Talks has no subtitle (as on the live page).
  const subtitles = {
    IMPACT: resolveSectionSubtitle(SECTION_SUBTITLES, 'IMPACT'),
    INPUT: resolveSectionSubtitle(SECTION_SUBTITLES, 'INPUT'),
    OUTPUT: resolveSectionSubtitle(SECTION_SUBTITLES, 'OUTPUT'),
  };
  const showsEvents = sections.some((s) => s.key === 'EVENTS');
  const showExplore = Boolean(text.exploreLabel);
  const showButtons = Boolean(text.donateLabel) || showExplore;

  return (
    <div className="font-sans">
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-6 py-6 text-center shadow-[inset_0_-1px_0_rgba(255,255,255,0.75)] sm:px-8 sm:py-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-sky-mist),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-[680px] overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white/95 px-6 py-5 shadow-card sm:px-8 sm:py-6">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold"
          />
          {text.eyebrow && (
            <div className="mb-2 flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-sky-tint/80 px-3 py-0.5 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal shadow-xs">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{text.eyebrow}</span>
              </span>
            </div>
          )}
          {text.heading && (
            <h1 className="mx-auto max-w-[620px] font-display text-2xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep sm:text-[32px]">
              {text.heading}
            </h1>
          )}
          <div
            aria-hidden="true"
            className="mx-auto mt-2.5 h-0.5 w-12 rounded-full bg-gradient-to-r from-vyoma-blue/70 to-teal/70"
          />
          {text.intro && (
            <p className={`mx-auto mt-2.5 max-w-[660px] font-sans text-sm leading-relaxed text-charcoal/80 sm:text-[15px] ${showButtons ? 'mb-4' : ''}`}>{text.intro}</p>
          )}
          {showButtons && (
            <div className={`flex flex-wrap items-center justify-center gap-3 ${text.intro ? '' : 'mt-4'}`}>
              {text.donateLabel && <DonateCta variant="solid">{text.donateLabel}</DonateCta>}
              {showExplore && (
                <a
                  href={`#${BREAKDOWN_ANCHOR}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-sky-tint/60 px-4 py-2 font-sans text-xs font-semibold text-vyoma-blue shadow-xs transition-colors hover:border-vyoma-blue/40 hover:bg-sky-mist sm:text-sm"
                >
                  <span>{text.exploreLabel}</span>
                  <span aria-hidden="true">↓</span>
                </a>
              )}
            </div>
          )}
        </div>
      </section>

      <KpiDashboard input={INPUT} impact={IMPACT} overview={IMPACT_OVERVIEW} />
      {sections.map((s) => {
        const heading = resolveSectionHeading(SECTION_HEADINGS, s.key);
        return (
          <MetricSection
            key={s.key}
            id={s.key === 'IMPACT' ? BREAKDOWN_ANCHOR : undefined}
            eyebrow={heading.eyebrow}
            title={heading.title}
            subtitle={subtitles[s.key]}
            items={items[s.key]}
            bg={s.key === 'OUTPUT' && showsEvents ? 'bg-white' : s.bg}
            accent={s.accent}
          />
        );
      })}

      <CmsCtaStrip strips={CTA_STRIPS} type="pages/impact" stripId="csr" />
    </div>
  );
}
