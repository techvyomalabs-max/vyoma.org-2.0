import Link from 'next/link';
import { getWhatSanskrit } from '@/services/mediaService';
import { PageHero } from '@/components/sections/PageHero';
import { WhatSanskritTabs } from '@/components/sections/media/WhatSanskritTabs';
import { IksPageBlocks } from '@/components/sections/media/IksPageBlocks';
import { ExpandableDiagram } from '@/components/common/ExpandableDiagram';
import { DEFAULT_WHAT_SANSKRIT_META, splitBlocksByPlacement } from '@/lib/iksPageBlocks.mjs';
import { pageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media/what-sanskrit',
  title: 'What Sanskrit?',
  description: 'Illustrative representation of the knowledge repository in Sanskrit, with introductory Vyoma courses grouped by traditional shastra.',
});

export default async function WhatSanskritPage() {
  const { categories, rows, meta, blocks } = await getWhatSanskrit();
  const hero = meta || DEFAULT_WHAT_SANSKRIT_META;
  const { above, below } = splitBlocksByPlacement(blocks);

  const heroSubtitle = hero.body?.[0] || DEFAULT_WHAT_SANSKRIT_META.body[0];
  const cardIntro = hero.body?.[1] || 'A few of the Vyoma courses & videos which introduce some of the topics from the above knowledge repository are listed below:';

  return (
    <div className="font-sans">
      <PageHero
        eyebrow={hero.eyebrow || 'Media'}
        eyebrowSize="text-[16px]"
        title={hero.title || DEFAULT_WHAT_SANSKRIT_META.title}
        body={heroSubtitle ? [heroSubtitle] : DEFAULT_WHAT_SANSKRIT_META.body.slice(0, 1)}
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

      <section className="bg-white px-4 py-8 sm:px-8 sm:py-12">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-10">
          <ExpandableDiagram
            src="/images/media/What-Sanskrit-Vyoma.png"
            alt="संस्कृतवाङ्मयविस्तारः — Illustrative representation of Knowledge repository in Sanskrit"
            maxWidthClass="max-w-[780px]"
          />

          {above.length > 0 && <IksPageBlocks blocks={above} />}

          <WhatSanskritTabs categories={categories} rows={rows} introText={cardIntro} />

          {below.length > 0 && <IksPageBlocks blocks={below} />}

          <div className="flex justify-center pt-2">
            <Link
              href="/media/resources"
              className="inline-flex items-center gap-2 rounded-full bg-vyoma-blue px-7 py-3 font-sans text-sm font-bold text-white shadow-card transition-all hover:-translate-y-0.5 hover:bg-vyoma-blue-deep hover:shadow-hover"
            >
              <span>Where Sanskrit?</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
