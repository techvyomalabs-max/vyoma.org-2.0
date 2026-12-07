import { getAboutContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { DonateCta, ContactCta } from '@/components/sections/CtaButtons';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { pageMetadata } from '@/lib/seo';
import { isProcessedPhoto } from '@/lib/processedPhoto';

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

function PeopleGroup({ heading, people, bg }) {
  return (
    <section className={`px-8 py-12 ${bg}`}>
      <h2 className="mb-9 text-center font-sans text-h2 font-bold text-vyoma-blue">{heading}</h2>
      <div className="mx-auto grid max-w-[1100px] gap-6" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
        {people.filter((p) => p.active !== false).map((p) => (
          <div key={p.name} className="rounded-md border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-white px-[22px] py-6 text-center">
            <div className="mx-auto mb-4 h-[170px] w-[170px]">
              {/* IMG-01: every photo here now uses fit="flat" -- the exact
                  photo at its real aspect ratio via object-contain (never
                  cropped, never stretched), with any leftover space filled
                  by the card's own real white background instead of the
                  previous fit="auto" fallback's blurred/darkened copy of
                  the photo (the actual source of the reported unwanted
                  grey/blurred side fill). This also removes the former
                  Sudhir Patavardhan/Dr. Balaji Srinivasan special case,
                  which existed only to trade that same blur for a
                  bottom-anchored crop -- no longer needed once nothing is
                  ever cropped to begin with. isProcessedPhoto() still
                  matters for an already-background-removed transparent
                  PNG, whose own real backdrop is the pipeline's own
                  compositing colour (SmartImage's existing default) rather
                  than this card's white. */}
              <ImagePlaceholder
                src={p.image?.url}
                alt={p.image?.alt || p.name}
                shape="rounded"
                caption="Photo"
                fit="flat"
                backdropColor={isProcessedPhoto(p.image?.url) ? undefined : '#ffffff'}
              />
            </div>
            <div className="mb-1 font-sans text-[17px] font-bold text-vyoma-blue">{p.name}</div>
            <div className={`font-sans text-sm font-bold uppercase tracking-[0.4px] text-charcoal ${p.bio ? 'mb-2.5' : ''}`}>
              {p.role}
            </div>
            {p.bio && <div className="font-sans text-[15px] leading-normal text-charcoal">{p.bio}</div>}
          </div>
        ))}
      </div>
    </section>
  );
}

export default async function LeadershipPage() {
  const { BOARD, ADVISORS, COMMITTEE } = await getAboutContent();

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Our leadership"
        eyebrowSize="text-[16px]"
        title="The people guiding Vyoma"
        body={[
          'Vyoma is led by a team of scholars, technologists, and institution-builders, guided by an experienced advisory board.',
          'Vyoma is guided by scholars, technologists, and institution-builders who bring together deep traditional knowledge and modern expertise. Together, our management board and advisory council shape the vision, integrity, and direction of everything we do.',
        ]}
      />
      <PeopleGroup heading="Company Management Board" people={BOARD} bg="bg-white" />
      <PeopleGroup heading="Advisory Board" people={ADVISORS} bg="bg-sky-mist" />
      <PeopleGroup heading="Executive Working Committee" people={COMMITTEE} bg="bg-white" />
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
