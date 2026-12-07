import { getAboutContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { DonateCta, ContactCta } from '@/components/sections/CtaButtons';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { pageMetadata } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';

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

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Our people"
        eyebrowSize="text-[16px]"
        title="Core Team"
        body="Behind every course, tool, and initiative is a dedicated team of teachers, technologists, and coordinators. These are the people who bring Sanskrit to learners across the world, day after day."
      />

      {CORE_TEAMS.map((t, gi) => (
        // `t.heading` alone isn't guaranteed unique -- the live CMS content
        // can (and currently does) contain more than one group sharing a
        // heading. Pairing it with its index keeps a stable, content-based
        // key while guaranteeing uniqueness regardless of upstream data.
        <section key={`${t.heading}-${gi}`} className={`px-8 py-12 ${gi % 2 === 0 ? 'bg-white' : 'bg-sky-mist'}`}>
          <h2 className="mb-8 text-center font-sans text-h2 font-bold text-vyoma-blue">{t.heading}</h2>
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
                <div className="mx-auto mb-2.5 h-[170px] w-[170px]">
                  {/* IMG-01: fit="flat" always -- the exact photo at its
                      real aspect ratio via object-contain (never cropped,
                      never stretched), with any leftover space filled by
                      THIS group's own real section background (white or
                      sky-mist, matching the same gi%2 alternation the
                      section itself already uses) instead of the previous
                      fit="auto" fallback's blurred/darkened copy of the
                      photo.
                      Manual-retest follow-up: an already-background-removed
                      photo was previously left at backdropColor=undefined
                      to fall through to SmartImage's own #F1F5F9 default,
                      reasoned (at the time) to match "the pipeline's own
                      compositing colour". That default doesn't actually
                      match this page's own sky-mist token (compare
                      globals.css's --color-sky-mist, #E6EEF5, against the
                      pipeline's BG_COLOR, #F1F5F9) -- and on an
                      even-indexed (white) group it was a stark, unrelated
                      grey square with no connection at all to this
                      section's own white background, which is the actual
                      defect a prior review round's "zero CSS mismatch"
                      conclusion missed (that analysis never traced the
                      pipeline's own flatten-to-opaque-canvas step -- see
                      Backend/src/modules/photoProcessing/
                      backgroundRemoval.service.js's BG_COLOR). Always
                      matching THIS group's real section colour removes
                      that avoidable mismatch; it cannot repaint the grey
                      baked directly into a processed photo's own pixels
                      around the subject -- that requires either
                      re-processing with true alpha transparency preserved
                      (background removal stays disabled -- see env.js's
                      BACKGROUND_REMOVAL_ENABLED) or a manual edit of that
                      specific photo -- see this cycle's report for which
                      images that affects. */}
                  <ImagePlaceholder
                    src={p.image?.url}
                    alt={p.image?.alt || p.name}
                    shape="rounded"
                    caption="Photo"
                    fit="flat"
                    backdropColor={gi % 2 === 0 ? '#ffffff' : 'var(--color-sky-mist)'}
                  />
                </div>
                <div className="font-sans text-base font-bold text-vyoma-blue">{p.name}</div>
                <div className="font-sans text-sm text-charcoal">{p.role}</div>
                {p.bio && <div className="mt-1 font-sans text-[13px] italic text-charcoal/75">{p.bio}</div>}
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
