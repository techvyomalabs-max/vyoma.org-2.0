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
