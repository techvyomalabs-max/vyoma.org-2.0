import Link from 'next/link';
import { getResources } from '@/services/mediaService';
import { PageHero } from '@/components/sections/PageHero';
import { ResourcesTable } from '@/components/sections/media/ResourcesTable';
import { ExpandableDiagram } from '@/components/common/ExpandableDiagram';
import { LegalDisclaimerBlock } from '@/components/sections/media/LegalDisclaimerBlock';
import { pageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media/resources',
  title: 'Where Sanskrit?',
  description: 'A curated compilation of Sanskrit-related websites, digital libraries, dictionaries, OCR/typing tools, and e-learning platforms.',
});

export default async function MediaResourcesPage() {
  const { categories, rows } = await getResources();

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Media"
        eyebrowSize="text-[16px]"
        title="Where Sanskrit?"
        body="A curated compilation of Sanskrit repositories, video learning, dictionaries, computational tools, and eLearning links."
      />

      <section className="bg-white px-4 py-8 sm:px-8 sm:py-12">
        <div className="mx-auto flex max-w-[1160px] flex-col gap-10">
          {/* Exact 2-column Where-Sanskrit mindmap diagram + intro paragraph */}
          <div className="grid grid-cols-1 items-center gap-6 rounded-2xl border border-vyoma-blue/15 border-t-4 border-t-vyoma-blue bg-gradient-to-br from-sky-mist/55 via-white to-sky-tint/45 p-5 shadow-card sm:p-8 lg:grid-cols-[440px_1fr]">
            <ExpandableDiagram
              src="/images/media/Where-Sanskrit.jpg"
              alt="Where Sanskrit — mindmap covering Repositories, Video Based Learning, Magazines & Journals, Blogs, Dictionaries, Computational Tools, Typing/OCR/Fonts, and eLearning"
              maxWidthClass="max-w-[440px]"
            />
            <div className="space-y-3 font-sans text-base leading-relaxed text-charcoal/90 sm:text-lg">
              <div className="inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-[11px] font-bold uppercase tracking-wider text-vyoma-blue-deep shadow-xs">
                <span className="h-2 w-2 rounded-full bg-amber-gold" />
                <span>Kartavya-Seva · Curated Web Directory</span>
              </div>
              <p>
                This is a humble attempt to compile all the Sanskrit related content links on the web at one place (in no particular order). This is a part of our kartavya-seva to help all the <strong>Saṃskṛta-Saṃskṛti-Saṃskāra</strong> knowledge enthusiasts. Please click on the respective tab below to view relevant details.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5 shadow-hover sm:p-8">
            <ResourcesTable categories={categories} rows={rows} />
          </div>

          <LegalDisclaimerBlock
            noteLines={[
              'Any organization or individual who wants their page or blog or link to be added, can please write / email us. We usually update the details once in a quarter.',
              'Any organization who wants their link to be deleted can also send us an email and we would update once a quarter.',
            ]}
            showEmail
          />

          <div className="flex justify-center pt-2">
            <Link
              href="/media/what-sanskrit"
              className="inline-flex items-center gap-2 rounded-full bg-vyoma-blue px-7 py-3 font-sans text-sm font-bold text-white shadow-card transition-all hover:-translate-y-0.5 hover:bg-vyoma-blue-deep hover:shadow-hover"
            >
              <span>What Sanskrit?</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
