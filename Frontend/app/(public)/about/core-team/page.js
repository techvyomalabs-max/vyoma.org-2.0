import Link from 'next/link';
import { getAboutContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { DonateCta, ContactCta } from '@/components/sections/CtaButtons';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';
import { CoreTeamDirectory } from './CoreTeamDirectory';

export const metadata = pageMetadata({
  path: '/about/core-team',
  title: 'Core Team',
  description: 'Behind every course, tool, and initiative is a dedicated team of teachers, technologists, and coordinators who bring Sanskrit to learners across the world.',
});

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export default async function CoreTeamPage() {
  const { CORE_TEAMS: CORE_TEAMS_ALL } = await getAboutContent();
  // toActiveContentArray() (lib/contentArrays.js) — same "a stored content
  // document may predate this field" guard as the Patrons page
  // (app/(public)/about/patrons/page.js): an absent or malformed CORE_TEAMS
  // degrades to an empty page instead of crashing with "Cannot read
  // properties of undefined (reading 'filter')".
  const CORE_TEAMS = toActiveContentArray(CORE_TEAMS_ALL);
  const groupsMeta = CORE_TEAMS.map((t, gi) => ({
    id: `dept-${gi}`,
    heading: t.heading,
    count: toActiveContentArray(t.people).length,
  }));
  const totalMembers = groupsMeta.reduce((sum, g) => sum + g.count, 0);

  return (
    <div className="font-sans" data-core-team-root="true">
      <PageHero
        compact
        eyebrow="Our people"
        eyebrowSize="text-[14px]"
        title="Core Team"
        body="Teachers, technologists, linguists, and coordinators bringing authentic Sanskrit learning to the world every day."
      >
        <div className="mx-auto mt-4 grid max-w-[920px] grid-cols-2 gap-2.5 text-left lg:grid-cols-4">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md">
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Contributors</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Staff &amp; Associates</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep">{totalMembers}</div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md">
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Departments</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Functional Wings</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep">{CORE_TEAMS.length}</div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md">
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Disciplines</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Scholars · AI · Seva</div>
            </div>
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-amber-gold" />
          </div>

          <Link
            href="/about/leadership"
            prefetch={false}
            className="group flex items-center justify-between gap-2 rounded-xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/90 to-white px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/35 hover:shadow-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-vyoma-blue">Governance</div>
              <div className="font-sans text-xs font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">Board &amp; Advisors</div>
            </div>
            <span aria-hidden="true" className="text-base font-bold text-vyoma-blue transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        </div>
      </PageHero>

      <CoreTeamDirectory groups={groupsMeta} totalMembers={totalMembers} />

      {CORE_TEAMS.map((t, gi) => (
        // `t.heading` alone isn't guaranteed unique -- the live CMS content
        // can (and currently does) contain more than one group sharing a
        // heading. Pairing it with its index keeps a stable, content-based
        // key while guaranteeing uniqueness regardless of upstream data.
        <section
          key={`${t.heading}-${gi}`}
          id={`dept-${gi}`}
          data-team-section={t.heading}
          style={{ scrollMarginTop: '190px' }}
          className={`px-8 py-12 ${gi % 2 === 0 ? 'bg-white' : 'bg-sky-mist'}`}
        >
          <div className="mx-auto max-w-[1100px]">
            <div className="mb-2.5 flex items-center justify-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>Wing {String(gi + 1).padStart(2, '0')}</span>
              </span>
              <span className="inline-flex items-center rounded-full border border-vyoma-blue/12 bg-white/80 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-vyoma-blue">
                {groupsMeta[gi].count} {groupsMeta[gi].count === 1 ? 'Specialist' : 'Specialists'}
              </span>
            </div>
            <h2 className="mb-8 text-center font-sans text-h2 font-bold text-vyoma-blue">{t.heading}</h2>
          </div>

          {/* BUG-05: was CSS Grid `auto-fit, minmax(200px,1fr)`, which let 5
              cards pack into one row on a wide desktop (1100px / 200px ≈
              5.5 columns) -- cramped, and CSS Grid left-aligns a trailing
              partial row rather than centering it. Flexbox (the same
              flex-wrap + justify-center pattern already used for the
              homepage Co-Sponsors section) fixes both at once: a fixed
              260px card width means at most 4 cards fit in the standard
              1100px content width (4*260 + 3*20px gaps = 1100px exactly),
              so a 5th member always wraps to a new row, a 9th always
              wraps to a third row, and so on, for any member count --
              never hardcoded. justify-center centers every row, including
              a trailing incomplete one, and every card is always exactly
              the same width. max-w-full lets a card shrink on a narrow
              mobile viewport instead of overflowing. */}
          <div className="mx-auto flex max-w-[1100px] flex-wrap justify-center gap-5">
            {toActiveContentArray(t.people).map((p, i) => (
              <div key={p.name} className="w-[260px] max-w-full text-center">
                <div
                  data-team-card="true"
                  data-member-name={p.name}
                  data-member-role={p.role}
                  data-member-bio={p.bio || ''}
                  data-member-dept={t.heading}
                  data-member-img={p.image?.url || ''}
                  tabIndex={0}
                  role="button"
                  aria-label={`View profile of ${p.name}, ${p.role}`}
                  className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white text-center shadow-card transition-all duration-300 ease-[var(--ease-standard)] hover:-translate-y-1.5 hover:border-vyoma-blue/35 hover:shadow-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                  <div
                    aria-hidden="true"
                    className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-85 transition-opacity group-hover:opacity-100"
                  />

                  <div className="bg-gradient-to-b from-sky-mist/65 via-sky-tint/35 to-white px-5 pb-3 pt-5">
                    <div className="mx-auto h-[170px] w-[170px] overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white p-1.5 shadow-sm ring-4 ring-white/90 transition-all duration-300 group-hover:scale-[1.03] group-hover:ring-sky-mist motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                      {/* IMG-01 (reopened): fit="flat" always -- the exact
                          photo at its real aspect ratio via object-contain
                          (never cropped, never stretched). Previously the
                          leftover-space fill alternated between white and
                          sky-mist to match this section's own alternating
                          background, but that meant Core Team and the
                          Leadership page (whose own photo cards are always
                          white, section background notwithstanding) used two
                          DIFFERENT backdrop treatments -- confirmed, via fresh
                          screenshots, to be the actual remaining
                          inconsistency, not a leftover per-group mismatch.
                          Always white here now matches Leadership's own
                          treatment exactly, giving both pages one single,
                          consistent photo-container treatment regardless of
                          which section/group a person is in. This is strictly
                          a CSS container fix: it cannot repaint a background
                          that is baked into a specific photo's own real pixels
                          (an outdoor backdrop, an office wall, a different
                          studio colour, etc.) -- those remain genuinely
                          different per-photo, and are listed as a manual
                          photo-editing dependency in this cycle's report where
                          a photo's own real background would otherwise still
                          look inconsistent against a plain white card. */}
                      <ImagePlaceholder
                        src={p.image?.url}
                        alt={p.image?.alt || p.name}
                        shape="rounded"
                        caption="Photo"
                        fit="flat"
                        backdropColor="#ffffff"
                      />
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col px-5 pb-4 pt-2">
                    <div className="font-display text-[18px] font-semibold leading-snug tracking-tight text-vyoma-blue-deep transition-colors group-hover:text-vyoma-blue">
                      {p.name}
                    </div>
                    <div className="mt-2">
                      <span className="inline-flex items-center justify-center rounded-full border border-vyoma-blue/15 bg-gradient-to-r from-sky-mist/75 to-sky-tint px-3 py-1 font-sans text-[12px] font-semibold leading-snug text-vyoma-blue">
                        {p.role}
                      </span>
                    </div>
                    {p.bio && (
                      <div className="mt-3 flex-1 border-t border-[var(--border-subtle)] pt-3 font-sans text-[13px] italic leading-relaxed text-charcoal/80">
                        {p.bio}
                      </div>
                    )}
                    <div className="mt-auto pt-3">
                      <div className="flex items-center justify-center gap-1 border-t border-[var(--border-subtle)]/70 pt-2.5 font-sans text-[11px] font-semibold tracking-wide text-vyoma-blue/75 transition-colors group-hover:text-vyoma-blue">
                        <span>Spotlight profile</span>
                        <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-0.5">
                          →
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      <CtaStrip
        badge="Support our mission"
        heading="Help keep Sanskrit alive for the next generation."
        subtext="Your support brings free, authentic Sanskrit learning to people who could never otherwise access it."
      >
        <DonateCta />
        <ContactCta subject="Institutional partnership">Partner with us</ContactCta>
      </CtaStrip>
    </div>
  );
}
