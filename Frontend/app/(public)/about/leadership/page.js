import Link from 'next/link';
import { getAboutContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { DonateCta, ContactCta } from '@/components/sections/CtaButtons';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';
import { CoreTeamDirectory } from '../core-team/CoreTeamDirectory';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/about/leadership',
  title: 'Leadership',
  description: 'Vyoma is led by a team of scholars, technologists, and institution-builders, guided by an experienced advisory board.',
});

function PeopleGroup({ id, index, eyebrow, heading, subtitle, people, bg }) {
  const activePeople = toActiveContentArray(people);

  return (
    <section
      id={id}
      data-team-section={heading}
      style={{ scrollMarginTop: '190px' }}
      className={`px-6 py-12 sm:px-8 ${bg}`}
    >
      <div className="mx-auto max-w-[1100px]">
        <div className="mb-2.5 flex items-center justify-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
            <span>{eyebrow || `Council ${String(index + 1).padStart(2, '0')}`}</span>
          </span>
          <span className="inline-flex items-center rounded-full border border-vyoma-blue/12 bg-white/85 px-2.5 py-0.5 font-sans text-[11px] font-semibold text-vyoma-blue">
            {activePeople.length} {activePeople.length === 1 ? 'Member' : 'Members'}
          </span>
        </div>

        <h2 className="text-center font-sans text-h2 font-bold text-vyoma-blue">{heading}</h2>
        {subtitle && (
          <p className="mx-auto mt-2.5 max-w-[660px] text-center font-sans text-base leading-relaxed text-charcoal/75">
            {subtitle}
          </p>
        )}

        <div className="mx-auto mt-9 flex max-w-[1100px] flex-wrap justify-center gap-6">
          {activePeople.map((p) => (
            <div key={p.name} className="w-[320px] max-w-full text-center">
              <div
                data-team-card="true"
                data-member-name={p.name}
                data-member-role={p.role}
                data-member-bio={p.bio || ''}
                data-member-dept={heading}
                data-member-img={p.image?.url || ''}
                tabIndex={0}
                role="button"
                aria-label={`View executive profile of ${p.name}, ${p.role}`}
                className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white text-center shadow-card transition-all duration-300 ease-[var(--ease-standard)] hover:-translate-y-1.5 hover:border-vyoma-blue/35 hover:shadow-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full bg-gradient-to-r from-vyoma-blue via-amber-gold to-teal opacity-90 transition-opacity group-hover:opacity-100"
                />

                <div className="bg-gradient-to-b from-sky-mist/65 via-sky-tint/35 to-white px-6 pb-3.5 pt-6">
                  <div className="mx-auto h-[170px] w-[170px] overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white p-1.5 shadow-sm ring-4 ring-white/95 transition-all duration-300 group-hover:scale-[1.03] group-hover:ring-sky-mist motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                    {/* IMG-01: every photo here uses fit="flat" -- the exact
                        photo at its real aspect ratio via object-contain (never
                        cropped, never stretched), with any leftover space filled
                        by the card's own real white background instead of the
                        previous fit="auto" fallback's blurred/darkened copy of
                        the photo. This also removes the former Sudhir
                        Patavardhan/Dr. Balaji Srinivasan special case, which
                        existed only to trade that same blur for a
                        bottom-anchored crop -- no longer needed once nothing is
                        ever cropped to begin with.
                        Manual-retest follow-up: an already-background-removed
                        photo was previously left at backdropColor=undefined
                        specifically so it would fall through to SmartImage's own
                        default (#F1F5F9) -- reasoned, at the time, to match "the
                        pipeline's own compositing colour". That reasoning solved
                        the wrong problem: the pipeline's removal step bakes the
                        subject onto an OPAQUE #F1F5F9 canvas (see
                        Backend/src/modules/photoProcessing/
                        backgroundRemoval.service.js's BG_COLOR, flattened in
                        processImageBuffer) rather than preserving true alpha
                        transparency, so the visible grey comes from the photo's
                        own pixels, not from this component's CSS leftover-margin
                        fill -- leaving that margin at its own mismatched default
                        only ever added a second, avoidable mismatch on TOP of
                        that (every pre-existing processed photo on this always-
                        white-card group showed a grey box with no relation at
                        all to this card's actual white background). Always
                        matching the card's real colour here removes that
                        avoidable second mismatch; a photo whose own baked matte
                        doesn't match white would still need re-processing with
                        true transparency preserved (background removal stays
                        disabled -- see env.js's BACKGROUND_REMOVAL_ENABLED) or a
                        manual edit -- see this cycle's report for which specific
                        images that affects. */}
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

                <div className="flex flex-1 flex-col px-6 pb-5 pt-2">
                  <div className="font-display text-[20px] font-semibold leading-snug tracking-tight text-vyoma-blue-deep transition-colors group-hover:text-vyoma-blue">
                    {p.name}
                  </div>
                  <div className="mt-2">
                    <span className="inline-flex items-center justify-center rounded-full border border-vyoma-blue/15 bg-gradient-to-r from-sky-mist/75 to-sky-tint px-3.5 py-1 font-sans text-xs font-semibold uppercase tracking-[0.04em] text-vyoma-blue">
                      {p.role}
                    </span>
                  </div>
                  {p.bio && (
                    <div className="mt-3.5 flex-1 border-t border-[var(--border-subtle)] pt-3.5 font-sans text-[14px] leading-relaxed text-charcoal/85">
                      {p.bio}
                    </div>
                  )}
                  <div className="mt-auto pt-3.5">
                    <div className="flex items-center justify-center gap-1.5 border-t border-[var(--border-subtle)]/70 pt-2.5 font-sans text-[11px] font-semibold tracking-wide text-vyoma-blue/75 transition-colors group-hover:text-vyoma-blue">
                      <span>Executive profile</span>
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
      </div>
    </section>
  );
}

export default async function LeadershipPage() {
  const { BOARD, ADVISORS, COMMITTEE } = await getAboutContent();
  const boardMembers = toActiveContentArray(BOARD);
  const advisorMembers = toActiveContentArray(ADVISORS);
  const committeeMembers = toActiveContentArray(COMMITTEE);

  const councils = [
    {
      id: 'council-0',
      eyebrow: 'Council 01',
      heading: 'Company Management Board',
      subtitle: 'Executive leaders guiding Vyoma’s strategic direction, academic depth, technology platforms, and institutional excellence.',
      people: boardMembers,
      bg: 'bg-white',
    },
    {
      id: 'council-1',
      eyebrow: 'Council 02',
      heading: 'Advisory Board',
      subtitle: 'Eminent academicians and industry pioneers lending wisdom, governance perspective, and global institutional guidance.',
      people: advisorMembers,
      bg: 'bg-sky-mist',
    },
    {
      id: 'council-2',
      eyebrow: 'Council 03',
      heading: 'Executive Working Committee',
      subtitle: 'Dedicated stewards advancing organizational development, fundraising partnerships, CSR outreach, and digital reach.',
      people: committeeMembers,
      bg: 'bg-white',
    },
  ];

  const groupsMeta = councils.map((c) => ({
    id: c.id,
    heading: c.heading,
    count: c.people.length,
  }));
  const totalLeaders = groupsMeta.reduce((sum, g) => sum + g.count, 0);

  return (
    <div className="font-sans" data-core-team-root="true">
      <PageHero
        compact
        eyebrow="Our leadership"
        eyebrowSize="text-[14px]"
        title="The people guiding Vyoma"
        body="Scholars, technologists, and institution-builders shaping Vyoma’s vision, governance, and global mission."
      >
        <div className="mx-auto mt-4 grid max-w-[920px] grid-cols-2 gap-2.5 text-left lg:grid-cols-4">
          <a
            href="#council-0"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Board</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Management</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {boardMembers.length}
            </div>
          </a>

          <a
            href="#council-1"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Advisors</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Advisory Council</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {advisorMembers.length}
            </div>
          </a>

          <a
            href="#council-2"
            className="group flex items-center justify-between gap-2 rounded-xl border border-white/85 bg-white/80 px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/30 hover:shadow-card"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-teal">Committee</div>
              <div className="font-sans text-xs font-semibold text-charcoal/80">Working Group</div>
            </div>
            <div className="font-display text-2xl font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">
              {committeeMembers.length}
            </div>
          </a>

          <Link
            href="/about/core-team"
            prefetch={false}
            className="group flex items-center justify-between gap-2 rounded-xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/90 to-white px-3.5 py-2.5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/35 hover:shadow-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
          >
            <div>
              <div className="font-sans text-[10px] font-bold uppercase tracking-eyebrow text-vyoma-blue">Directory</div>
              <div className="font-sans text-xs font-semibold text-vyoma-blue-deep group-hover:text-vyoma-blue">Core Team</div>
            </div>
            <span aria-hidden="true" className="text-base font-bold text-vyoma-blue transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        </div>
      </PageHero>

      <CoreTeamDirectory
        groups={groupsMeta}
        totalMembers={totalLeaders}
        countUnit="Leaders"
        groupUnit="Councils"
        itemUnit="leaders"
        crossLink={{ href: '/about/core-team', label: 'Explore Core Team' }}
        searchPlaceholder="Find by name, council, or executive role..."
        emptyHeading="No matching leaders found"
        emptyHint="Try searching by a role like CEO, Advisor, Strategy, or clear the filter."
      />

      {councils.map((council, idx) => (
        <PeopleGroup
          key={council.id}
          id={council.id}
          index={idx}
          eyebrow={council.eyebrow}
          heading={council.heading}
          subtitle={council.subtitle}
          people={council.people}
          bg={council.bg}
        />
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
