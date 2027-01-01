import { getWhereIks } from '@/services/mediaService';
import { PageHero } from '@/components/sections/PageHero';
import { WhereIksExplorer } from '@/components/sections/media/WhereIksExplorer';
import { IksPageBlocks } from '@/components/sections/media/IksPageBlocks';
import { LegalDisclaimerBlock } from '@/components/sections/media/LegalDisclaimerBlock';
import { DEFAULT_WHERE_IKS_META, splitBlocksByPlacement } from '@/lib/iksPageBlocks.mjs';
import { pageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media/where-iks',
  title: 'Where Sanskrit?',
  description: 'O-MANTRI — a curated directory of Indian Knowledge Systems resources, organised into Universal, Domain Specific, and Auxiliary Tools series.',
});

export default async function WhereIksPage() {
  const { series, categories, categoryMeta, rows, meta, blocks } = await getWhereIks();
  const hero = meta || DEFAULT_WHERE_IKS_META;
  const { above, below } = splitBlocksByPlacement(blocks);

  return (
    <div className="font-sans">
      <PageHero
        eyebrow={hero.eyebrow || 'Impact'}
        eyebrowSize="text-[16px]"
        title={hero.title || DEFAULT_WHERE_IKS_META.title}
        body={hero.body?.length ? hero.body : DEFAULT_WHERE_IKS_META.body}
      >
        {hero.heroImage?.url && (
          <div className="mx-auto mt-6 max-w-[820px] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white p-2 shadow-card">
            <img
              src={hero.heroImage.url}
              alt={hero.heroImage.alt || hero.title}
              className="mx-auto max-h-[340px] w-full rounded-lg object-cover"
            />
          </div>
        )}
      </PageHero>

      <section className="bg-gradient-to-b from-sky-tint/40 via-white to-white px-4 py-8 sm:px-8 sm:py-10">
        <div className="mx-auto flex max-w-[1160px] flex-col gap-6">
          {/* Verbatim O-MANTRI Header, Overview, Note & Review Date */}
          <div className="overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-white shadow-[0_8px_28px_-10px_rgba(15,47,87,0.14)]">
            <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />
            <div className="bg-gradient-to-br from-sky-mist/45 via-white to-sky-tint/40 px-5 py-6 text-center sm:px-10 sm:py-7">
              <div className="mb-3 inline-flex max-w-full items-center justify-center gap-2 rounded-full border border-vyoma-blue/15 bg-white px-3.5 py-1 font-sans text-mini font-bold uppercase tracking-wider text-vyoma-blue-deep shadow-xs">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-gold" />
                <span>700+ Curated IKS Links · Links are Reviewed and Updated as of Q 1, 2026</span>
              </div>

              <h2 className="font-display text-xl font-bold leading-snug text-vyoma-blue-deep sm:text-[26px]">
                ‘O-MANTRI –{' '}
                <span className="underline decoration-amber-gold decoration-2 underline-offset-4">O</span>nline &amp; Offline{' '}
                <span className="underline decoration-amber-gold decoration-2 underline-offset-4">M</span>ining of ‘
                <span className="underline decoration-amber-gold decoration-2 underline-offset-4">A</span>ggregated{' '}
                <span className="underline decoration-amber-gold decoration-2 underline-offset-4">N</span>idhi’ for,{' '}
                <span className="underline decoration-amber-gold decoration-2 underline-offset-4">T</span>hematic{' '}
                <span className="underline decoration-amber-gold decoration-2 underline-offset-4">R</span>esearch in{' '}
                <span className="underline decoration-amber-gold decoration-2 underline-offset-4">I</span>ndian-Knowledge-Systems
              </h2>

              <p className="mx-auto mt-4 max-w-[860px] font-sans text-sm leading-relaxed text-charcoal/85 sm:text-[15px]">
                This is a humble attempt to compile all the IKS and Saṃskṛta related content links on the web at one place (in no particular order). This is a part of our kartavya-seva to help all the Saṃskṛta-Saṃskṛti-Saṃskāra knowledge enthusiasts. Please click on the respective tab below to view relevant details. O-MANTRI currently hosts 700+ links, and this collection continues to expand through contributions from people across the globe. If you come across any relevant resources or wish to suggest additions, modifications, or removal of existing links, we would be delighted to hear from you.
              </p>
              <p className="mt-2.5 font-sans text-sm font-medium text-charcoal/85">
                Please write to us at{' '}
                <a
                  href="mailto:support@vyomalabs.in"
                  className="inline-flex items-center rounded-full bg-white px-3 py-0.5 font-semibold text-vyoma-blue shadow-xs ring-1 ring-vyoma-blue/20 transition-colors hover:bg-vyoma-blue hover:!text-white"
                >
                  support@vyomalabs.in
                </a>
              </p>

              <p className="mx-auto mt-5 max-w-[840px] rounded-xl border border-amber-gold/35 border-l-4 border-l-amber-gold bg-amber-gold/10 px-4 py-3 text-left font-sans text-sm font-semibold leading-relaxed text-vyoma-blue-deep sm:text-center sm:border-l sm:border-l-amber-gold/35">
                Note – In each domain, users are requested to first refer to the A–Series repositories for the Bhāratīya broader context, and then use the B and C-Series sources for specific, subject-focused texts.
              </p>
            </div>
          </div>

          {above.length > 0 && <IksPageBlocks blocks={above} />}

          <WhereIksExplorer
            series={series}
            categories={categories}
            categoryMeta={categoryMeta}
            rows={rows}
          />

          {below.length > 0 && <IksPageBlocks blocks={below} />}

          <LegalDisclaimerBlock
            noteLines={[
              'Any organization/individual who wants to add or delete their page/blog/link, can communicate to us, which will be done accordingly.',
            ]}
            showEmail
            thirdPartyRetryNote="Some of the links provided on this website direct users to external institutions or third-party websites. If any link is temporarily unavailable or not functioning as expected, we kindly request users to retry after some time. For continued issues or technical assistance, users are advised to directly contact the respective institution or website owner concerned. We appreciate your understanding and cooperation."
          />
        </div>
      </section>
    </div>
  );
}
