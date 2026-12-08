import Link from 'next/link';
import { getHomeContent } from '@/services/pageService';
import { StatCard } from '@/components/common/StatCard';
import { TopicPill } from '@/components/common/TopicPill';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { HeroCarousel } from '@/components/sections/home/HeroCarousel';
import { DonateCta, ContactCta } from '@/components/sections/CtaButtons';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';

const active = (items) => toActiveContentArray(items);

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO } = await getHomeContent();
  const meta = pageMetadata({ path: '/', title: SEO?.title || undefined, description: SEO?.description || undefined });
  if (SEO?.ogImage?.url) {
    meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  }
  return meta;
}

export default async function HomePage() {
  const { HERO_SLIDES, STATS, TOPICS, COMPLIANCE_STRIP, HOME_ACTIVITIES, HOME_TESTIMONIALS, CSR, SPONSORS } =
    await getHomeContent();

  return (
    <div className="font-sans">
      <HeroCarousel slides={active(HERO_SLIDES)} />

      <section className="bg-sky-mist px-8 pb-12 pt-10">
        <div className="mx-auto grid max-w-[1100px] grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {active(STATS).map((s) => (
            <StatCard key={s.label} value={s.value} label={s.label} />
          ))}
        </div>
        <div className="mt-5 text-center font-sans text-base text-charcoal">
          For more metrics, please visit our{' '}
          <Link href="/impact" className="text-vyoma-blue underline">
            Impact page
          </Link>
          .
        </div>
      </section>

      <section className="flex flex-wrap justify-center gap-3 bg-sky-mist px-8 py-7">
        {active(TOPICS).map((t) => (
          <TopicPill key={t.label}>{t.label}</TopicPill>
        ))}
      </section>

      <section className="bg-vyoma-blue px-8 py-6">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-center gap-5 font-sans text-lg text-white">
          {COMPLIANCE_STRIP.items.map((item, i) => (
            <span key={item}>
              {item}
              {i < COMPLIANCE_STRIP.items.length - 1 && <span className="ml-5 opacity-50">·</span>}
            </span>
          ))}
          <Link
            href="/credibility/compliances-registrations"
            className="inline-flex items-center justify-center rounded-md border-[1.5px] border-white px-4 py-1.5 font-sans text-xs font-semibold text-white transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-white hover:text-vyoma-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {COMPLIANCE_STRIP.ctaLabel}
          </Link>
        </div>
      </section>

      <section className="bg-white px-8 py-12">
        <div className="mx-auto max-w-[1100px]">
          <h2 className="mb-3 text-center font-sans text-h2 font-bold text-vyoma-blue">Vyoma&apos;s Activities</h2>
          <p className="mx-auto mb-9 max-w-[760px] text-center font-sans text-[17px] leading-normal text-charcoal">
            Comprehensively answering four questions about Saṃskṛta, Saṃskṛti and Saṃskāra (SSS).
          </p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {active(HOME_ACTIVITIES).map((a) => (
              <ActivityCard key={a.title} a={a} />
            ))}
          </div>
        </div>
      </section>

      <section className="bg-sky-mist px-8 py-12">
        <div className="mx-auto max-w-[1100px]">
          <h2 className="mb-8 text-center font-sans text-h2 font-bold text-vyoma-blue">What People Are Saying</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {active(HOME_TESTIMONIALS).map((t) => (
              <div
                key={t.name}
                className="flex flex-col rounded-lg border border-white/15 bg-vyoma-blue p-6 shadow-card transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)] hover:-translate-y-1 hover:shadow-inverse-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <div className="mb-4 h-[140px] w-[140px] overflow-hidden rounded-xl ring-2 ring-white/25">
                  <ImagePlaceholder src={t.image?.url} alt={t.image?.alt || t.name} shape="rect" caption="Photo" />
                </div>
                <div className="mb-5 flex-1 font-sans text-base italic leading-normal text-white">&ldquo;{t.quote}&rdquo;</div>
                <div className="border-t border-white/15 pt-3">
                  <div className="font-sans font-bold text-[15px] text-white">{t.name}</div>
                  <div className="font-sans text-sm text-[var(--text-inverse-muted)]">{t.role}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Button href="/media/testimonials" variant="solid">
              Read more testimonials
            </Button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 items-center gap-6 bg-vyoma-blue px-8 py-9 sm:grid-cols-[1fr_auto]">
        <div>
          <Badge tone="inverse">{CSR.badge}</Badge>
          <h3 className="mt-3.5 font-sans text-[26px] font-bold text-white">{CSR.heading}</h3>
        </div>
        <ContactCta subject={CSR.ctaSubject}>{CSR.ctaLabel}</ContactCta>
      </section>

      <section className="bg-white px-8 py-7">
        <div className="mx-auto flex max-w-[1100px] flex-col items-center gap-2.5">
          <div className="font-sans text-[13px] font-bold uppercase tracking-[0.4px] text-charcoal">Co-Sponsors</div>
          <div className="flex w-full flex-wrap items-center justify-center gap-5">
            {active(SPONSORS).map((s) => (
              <SponsorLogo key={s.name} s={s} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function SponsorLogo({ s }) {
  const box = (
    <div
      title={s.name}
      className="flex items-center justify-center rounded-md border border-black/[0.08] p-1 shadow-sm transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:-translate-y-0.5 hover:shadow-card motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      style={{ width: s.width, height: s.height, background: s.bg }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={s.logo?.url} alt={s.logo?.alt || s.name} className="max-h-full max-w-full object-contain" />
    </div>
  );
  return s.website ? (
    <a
      href={s.website}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
    >
      {box}
    </a>
  ) : (
    box
  );
}

function ActivityCard({ a }) {
  const word = a.title.split(' ')[0];
  const inner = (
    <div className="group relative isolate flex min-h-[210px] flex-col justify-end gap-4 overflow-hidden rounded-2xl border border-white/15 bg-vyoma-blue p-6 shadow-card transition-all duration-300 hover:-translate-y-1.5 hover:shadow-inverse-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      {a.icon?.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={a.icon.url}
          alt=""
          aria-hidden
          className="pointer-events-none absolute -right-4 -top-4 -z-10 h-24 w-24 object-contain opacity-20"
        />
      ) : (
        <span
          aria-hidden
          className="pointer-events-none absolute -right-1.5 -top-8 -z-10 select-none font-sans text-[150px] font-extrabold leading-none text-white opacity-[0.07]"
        >
          {word[0]}
        </span>
      )}
      <h3 className="m-0 font-sans text-2xl font-bold text-white">{a.title}</h3>
      {a.description && <p className="m-0 font-sans text-sm leading-normal text-white/90">{a.description}</p>}
      <span className="inline-flex items-center gap-2 font-sans text-[15px] font-semibold text-white">
        {a.link.label} <span className="transition-transform duration-[var(--duration-fast)] group-hover:translate-x-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0">→</span>
      </span>
    </div>
  );
  const linkClass =
    'block rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue';
  return a.link.external ? (
    <a href={a.link.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {inner}
    </a>
  ) : (
    <Link href={a.link.href} className={linkClass}>
      {inner}
    </Link>
  );
}
