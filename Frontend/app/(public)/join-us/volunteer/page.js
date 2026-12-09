import { getJoinUsContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { ContactCta } from '@/components/sections/CtaButtons';
import { Button } from '@/components/common/Button';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/join-us/volunteer',
  title: 'Volunteer',
  description: "Begin your seva journey. Vyoma's mission runs on people who give their time and skills, and Sanskrit knowledge is not required.",
});

export default async function VolunteerPage() {
  const { VOLUNTEER_CATEGORIES: CATEGORIES_ALL, VOLUNTEER_FEATURED: FEATURED_ALL, VOLUNTEER_APPLY_URL } = await getJoinUsContent();
  const VOLUNTEER_CATEGORIES = toActiveContentArray(CATEGORIES_ALL);
  const VOLUNTEER_FEATURED = toActiveContentArray(FEATURED_ALL);
  const totalWays = VOLUNTEER_CATEGORIES.reduce((sum, c) => sum + (Array.isArray(c.items) ? c.items.length : 0), 0);

  return (
    <div className="font-sans">
      <PageHero
        compact
        eyebrow="Join Us"
        eyebrowSize="text-[14px]"
        title="Volunteer"
        body="Begin your seva journey. Vyoma’s mission thrives on generous minds contributing time and craft — no prior Sanskrit needed."
        maxWidth="max-w-[720px]"
      >
        <div className="mx-auto mt-4 grid max-w-[920px] grid-cols-2 gap-2.5 text-left lg:grid-cols-4">
          <a
            href="#volunteer-areas"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Streams</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Seva Areas</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {VOLUNTEER_CATEGORIES.length}
            </div>
          </a>

          <a
            href="#volunteer-areas"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Opportunities</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Ways to Help</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {totalWays}
            </div>
          </a>

          <a
            href="#featured-volunteers"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Stories</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Spotlights</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {VOLUNTEER_FEATURED.length}
            </div>
          </a>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/90 to-white px-3.5 py-2.5 shadow-sm backdrop-blur-md">
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-vyoma-blue">Format</div>
              <div className="font-sans text-xs font-semibold text-vyoma-blue-deep">Remote · Office</div>
            </div>
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-amber-gold" />
          </div>
        </div>
      </PageHero>

      <section className="bg-sky-mist px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-[920px] rounded-2xl border border-vyoma-blue/15 bg-white/90 px-5 py-6 text-center shadow-card sm:px-8">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
            <span>Seva Call</span>
          </div>
          <p className="font-sans text-base font-semibold leading-relaxed text-vyoma-blue-deep sm:text-xl">
            To reach our vision, we need dedicated volunteers who can join hands with us and make a lasting difference in others&apos; lives.
          </p>
        </div>
      </section>

      <section id="volunteer-areas" style={{ scrollMarginTop: '125px' }} className="bg-white px-4 py-10 sm:px-8 sm:py-12">
        <div className="mx-auto max-w-[1100px]">
          <div className="mb-2 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Areas of Seva</span>
            </span>
          </div>
          <h2 className="mb-2.5 text-center font-sans text-h2 font-bold text-vyoma-blue">Where you can help</h2>
          <p className="mx-auto mb-8 max-w-[600px] text-center font-sans text-sm leading-relaxed text-charcoal/75 sm:text-base">
            Contribute across pedagogy, technology, editorial design, events, or outreach based on your schedule.
          </p>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {VOLUNTEER_CATEGORIES.map((c, idx) => (
              <div
                key={c.title}
                className="group flex flex-col overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-vyoma-blue/35 hover:shadow-hover"
              >
                <div
                  aria-hidden="true"
                  className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-85 transition-opacity group-hover:opacity-100"
                />
                <div className="flex flex-1 flex-col p-5 sm:p-6">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <h3 className="font-display text-xl font-semibold leading-snug text-vyoma-blue-deep group-hover:text-vyoma-blue">
                      {c.title}
                    </h3>
                    <span className="shrink-0 rounded-full border border-vyoma-blue/12 bg-sky-mist px-2.5 py-0.5 font-sans text-xs font-bold text-vyoma-blue">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>

                  <ul className="m-0 flex flex-1 flex-col gap-2.5 list-none p-0">
                    {(c.items || []).map((it) => (
                      <li key={it} className="flex items-start gap-2.5 font-sans text-[15px] leading-relaxed text-charcoal/85">
                        <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-5 border-t border-[var(--border-subtle)] pt-3 font-sans text-xs font-semibold text-vyoma-blue/80">
                    {(c.items || []).length} {(c.items || []).length === 1 ? 'way' : 'ways'} to contribute
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="featured-volunteers" style={{ scrollMarginTop: '125px' }} className="bg-sky-mist px-4 py-10 sm:px-8 sm:py-12">
        <div className="mx-auto max-w-[1100px]">
          <div className="mb-2 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Community Voices</span>
            </span>
          </div>
          <h2 className="mb-8 text-center font-sans text-h2 font-bold text-vyoma-blue">Featured volunteers</h2>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {VOLUNTEER_FEATURED.map((v) => (
              <div
                key={v.name}
                className="flex flex-col items-stretch overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-hover sm:flex-row"
              >
                <div className="h-[200px] w-full flex-shrink-0 border-b-[3px] border-b-amber-gold sm:h-auto sm:w-[140px] sm:border-b-0 sm:border-r-[3px] sm:border-r-amber-gold">
                  {v.name === 'Smt. Bhuvaneshwari Subramanian' && v.image?.url ? (
                    // Scoped fix, this photo only (not a change to the shared
                    // SmartImage/ImagePlaceholder components, and Radha Raju's
                    // card below is unaffected). Her source photo (1227x1280,
                    // nearly square) is narrower, relative to its own height,
                    // than this card's image box is tall — the standard
                    // contain+blur treatment (still used for every other
                    // photo) left a visible blurred strip at the bottom
                    // instead of filling it. Because this box is taller than
                    // 120 * (1280/1227) ≈ 125px (confirmed by that very
                    // strip having been at the BOTTOM, not split top+bottom,
                    // under the previous top-anchored contain attempt),
                    // object-fit: cover here fills the box by matching its
                    // height exactly — zero vertical crop, so her head and
                    // the full vertical framing of the photo stay completely
                    // intact. The only trade-off is a modest amount of
                    // background cropped off the left and right edges.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={v.image.url}
                      alt={v.image?.alt || v.name}
                      className="h-full w-full rounded-t-2xl object-cover sm:rounded-l-2xl sm:rounded-tr-none"
                    />
                  ) : (
                    <ImagePlaceholder src={v.image?.url} alt={v.image?.alt || v.name} shape="rounded-left" caption="Photo" />
                  )}
                </div>
                <div className="flex flex-1 flex-col justify-center p-5 text-center sm:p-6 sm:text-left">
                  <span className="mb-1.5 inline-flex self-center rounded-full border border-vyoma-blue/12 bg-sky-tint px-2.5 py-0.5 font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal sm:self-start">
                    Volunteer Spotlight
                  </span>
                  <div className="mb-2 font-display text-xl font-semibold text-vyoma-blue-deep">{v.name}</div>
                  <p className="m-0 font-sans text-[15px] leading-relaxed text-charcoal/85">{v.note}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white px-4 py-8 sm:px-8">
        <div className="mx-auto grid max-w-[1100px] grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-vyoma-blue/12 bg-sky-tint p-4 text-center shadow-sm">
            <div className="font-display text-lg font-semibold text-vyoma-blue-deep">No Sanskrit needed</div>
            <div className="mt-1 font-sans text-xs text-charcoal/75">Bring your craft, teaching, or tech skills</div>
          </div>
          <div className="rounded-2xl border border-vyoma-blue/12 bg-sky-tint p-4 text-center shadow-sm">
            <div className="font-display text-lg font-semibold text-vyoma-blue-deep">Students welcome</div>
            <div className="mt-1 font-sans text-xs text-charcoal/75">Ideal for youth &amp; working professionals alike</div>
          </div>
          <div className="rounded-2xl border border-vyoma-blue/12 bg-sky-tint p-4 text-center shadow-sm">
            <div className="font-display text-lg font-semibold text-vyoma-blue-deep">Flexible commitment</div>
            <div className="mt-1 font-sans text-xs text-charcoal/75">Join remotely or in-person at Bengaluru</div>
          </div>
        </div>
      </section>

      <CtaStrip badge="Volunteer" heading="Ready to begin?">
        {/* No native Volunteer application form exists yet (the real form
            requires a resume + photograph upload, blocked on S3 — same gate
            as Careers). VOLUNTEER_APPLY_URL, when set via the CMS, opens the
            real external application form directly; left blank, this falls
            back to the same contact-modal flow Careers uses in the
            equivalent case, not a new form. */}
        {VOLUNTEER_APPLY_URL ? (
          <Button variant="outline-inverse" size="lg" href={VOLUNTEER_APPLY_URL} target="_blank" rel="noopener noreferrer">
            Become a Volunteer
          </Button>
        ) : (
          <ContactCta subject="Volunteering">Become a Volunteer</ContactCta>
        )}
      </CtaStrip>
    </div>
  );
}
