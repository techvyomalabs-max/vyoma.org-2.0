import { getAboutContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { DonateCta, ContactCta } from '@/components/sections/CtaButtons';
import { Badge } from '@/components/common/Badge';
import { PatronTierTable } from '@/components/sections/about/PatronTierTable';
import { PatronTestimonialGrid } from '@/components/sections/about/PatronTestimonialGrid';
import { pageMetadata } from '@/lib/seo';
import { toContentArray, toActiveContentArray } from '@/lib/contentArrays';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/about/patrons',
  title: 'Our Patrons',
  description: "Vyoma's patrons, donors, and well-wishers help keep authentic Sanskrit learning free and accessible to all.",
});

export default async function OurPatronsPage() {
  const {
    PATRON_CATEGORIES: CATEGORIES_ALL,
    GOLDEN_WALL: GOLDEN_WALL_ALL,
    PATRON_TESTIMONIAL_GALLERY: GALLERY_ALL,
    PATRON_MATCHING_PARTNERS: PARTNERS_ALL,
  } = await getAboutContent();
  // Categories an admin created/renamed/reordered and published show up
  // here automatically — no hardcoded tier list. toActiveContentArray()/
  // toContentArray() (lib/contentArrays.js) degrade a missing/malformed
  // field to an empty section instead of crashing the page.
  const PATRON_CATEGORIES = toActiveContentArray(CATEGORIES_ALL);
  const GOLDEN_WALL = toContentArray(GOLDEN_WALL_ALL);
  const PATRON_TESTIMONIAL_GALLERY = toActiveContentArray(GALLERY_ALL);
  const PATRON_MATCHING_PARTNERS = toActiveContentArray(PARTNERS_ALL);

  const totalPatrons = PATRON_CATEGORIES.reduce(
    (sum, c) => sum + (c.rows || []).filter((r) => r.active !== false).length,
    0,
  );

  return (
    <div className="font-sans">
      <PageHero
        compact
        eyebrow="Our supporters"
        eyebrowSize="text-[14px]"
        title="Our Patrons"
        body="Generous patrons, families, and partners keeping authentic Sanskrit learning free and accessible worldwide."
      >
        <div className="mx-auto mt-4 grid max-w-[920px] grid-cols-2 gap-2.5 text-left lg:grid-cols-4">
          <a
            href="#patron-directory"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Patrons</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Honour Roll</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {totalPatrons.toLocaleString()}
            </div>
          </a>

          <a
            href="#patron-tiers"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Circles</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Patron Tiers</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {PATRON_CATEGORIES.length}
            </div>
          </a>

          <a
            href="#golden-wall"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Golden Wall</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Paripālakāḥ</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {GOLDEN_WALL.length}
            </div>
          </a>

          <a
            href="#matching-partners"
            className="group flex items-center justify-between gap-2 rounded-xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/90 to-white px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/35 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-vyoma-blue">Matching</div>
              <div className="font-sans text-xs font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">Partners</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {PATRON_MATCHING_PARTNERS.length}
            </div>
          </a>
        </div>
      </PageHero>

      <section id="patron-tiers" style={{ scrollMarginTop: '125px' }} className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto max-w-[1100px]">
          <div className="mb-2 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Circles of Support</span>
            </span>
          </div>
          <h2 className="mb-3 text-center font-sans text-h2 font-bold text-vyoma-blue">Patron tiers</h2>
          <p className="mx-auto mb-9 max-w-[620px] text-center font-sans text-base leading-relaxed text-charcoal/75">
            Each Sanskrit circle recognises a vital pillar of generosity sustaining free Sanskrit learning and research.
          </p>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {PATRON_CATEGORIES.map((c, idx) => {
              const rowCount = (c.rows || []).filter((r) => r.active !== false).length;
              return (
                <div
                  key={c.sanskrit}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-vyoma-blue/35 hover:shadow-hover"
                >
                  <div
                    aria-hidden="true"
                    className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-amber-gold to-teal opacity-85 transition-opacity group-hover:opacity-100"
                  />
                  <div className="flex flex-1 flex-col p-6">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep group-hover:text-vyoma-blue">
                          {c.sanskrit}
                        </div>
                        {c.meaning && (
                          <span className="mt-1 inline-flex items-center rounded-full border border-vyoma-blue/15 bg-sky-tint px-2.5 py-0.5 font-sans text-xs font-semibold uppercase tracking-wide text-teal">
                            {c.meaning}
                          </span>
                        )}
                      </div>
                      <span className="rounded-full border border-vyoma-blue/12 bg-sky-mist px-2.5 py-1 font-sans text-xs font-bold text-vyoma-blue">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>

                    <p className="mt-3.5 flex-1 font-sans text-[15px] leading-relaxed text-charcoal/85">{c.note}</p>

                    <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                      <span className="font-sans text-xs font-semibold text-vyoma-blue-deep">
                        {rowCount.toLocaleString()} {rowCount === 1 ? 'Patron' : 'Patrons'}
                      </span>
                      <a
                        href="#patron-directory"
                        className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-vyoma-blue hover:text-vyoma-blue-deep"
                      >
                        <span>View list</span>
                        <span aria-hidden="true">→</span>
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-sky-mist px-6 py-12 sm:px-8">
        <PatronTierTable categories={PATRON_CATEGORIES} />
      </section>

      <section id="golden-wall" style={{ scrollMarginTop: '125px' }} className="bg-white px-6 py-12 text-center sm:px-8">
        <div className="mx-auto max-w-[1100px]">
          <Badge tone="amber">Golden Wall</Badge>
          <h2 className="my-3 font-sans text-h2 font-bold text-vyoma-blue">Paripālakāḥ, All-round Supporters</h2>
          <p className="mx-auto mb-8 max-w-[640px] font-sans text-base leading-relaxed text-charcoal/80">
            A featured honour band recognising our most steadfast supporters across every pillar of Vyoma.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {GOLDEN_WALL.map((p, i) => (
              <div
                key={i}
                className="flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-2xl border border-amber-gold/30 border-t-[3px] border-t-amber-gold bg-gradient-to-b from-sky-mist/25 to-white px-5 py-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-hover"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-gold/15 font-sans text-[11px] font-bold text-charcoal">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="font-sans text-[15px] font-semibold leading-snug text-vyoma-blue-deep">{p}</div>
              </div>
            ))}
          </div>

          <div className="mx-auto mt-7 max-w-[540px] overflow-hidden rounded-2xl border border-vyoma-blue/20 bg-gradient-to-b from-sky-tint to-white shadow-card">
            <div aria-hidden="true" className="h-1.5 w-full bg-gradient-to-r from-vyoma-blue via-amber-gold to-teal" />
            <div className="px-6 py-5">
              <div className="font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">Eternal Foundations</div>
              <div className="mt-1 font-display text-xl font-semibold text-vyoma-blue-deep">
                Our Parents, Gurus and Ācāryas
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="matching-partners" style={{ scrollMarginTop: '125px' }} className="bg-sky-mist px-6 py-12 text-center sm:px-8">
        <div className="mx-auto max-w-[1100px]">
          <div className="mb-2 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Corporate Giving</span>
            </span>
          </div>
          <h2 className="mb-3 font-sans text-h2 font-bold text-vyoma-blue">Our Matching Patrons</h2>
          <p className="mx-auto mb-8 max-w-[640px] font-sans text-base leading-relaxed text-charcoal/80">
            Companies whose employee matching-gift programmes multiply our supporters&apos; generosity.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {PATRON_MATCHING_PARTNERS.map((p) => (
              <div
                key={p.name}
                title={p.name}
                className="flex h-[84px] w-[176px] items-center justify-center rounded-2xl border border-vyoma-blue/12 bg-white p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.logo.url} alt={p.name} className="max-h-full max-w-full object-contain" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto max-w-[1100px]">
          <div className="mb-2 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Voices of Gratitude</span>
            </span>
          </div>
          <h2 className="mb-2.5 text-center font-sans text-h2 font-bold text-vyoma-blue">What our Patrons have to say…</h2>
          <p className="mx-auto mb-8 max-w-[540px] text-center font-sans text-sm text-charcoal/70">
            Click any card below to expand and browse full patron reflections.
          </p>
          <PatronTestimonialGrid items={PATRON_TESTIMONIAL_GALLERY} />
        </div>
      </section>

      <CtaStrip heading="Join our circle of patrons." subtext="Your support keeps Sanskrit free and accessible for the next generation.">
        <DonateCta />
        <ContactCta subject="Institutional partnership">Partner with us</ContactCta>
      </CtaStrip>
    </div>
  );
}
