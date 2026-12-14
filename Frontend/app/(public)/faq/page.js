import { getFaqContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { ContactCta } from '@/components/sections/CtaButtons';
import { FaqGroup } from '@/components/sections/faq/FaqGroup';
import { pageMetadata, faqPageJsonLd, jsonLdScriptProps } from '@/lib/seo';
import { toActiveContentArray } from '@/lib/contentArrays';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO } = await getFaqContent();
  const meta = pageMetadata({
    path: '/faq',
    // Matches this page's own real, already-rendered PageHero heading below
    // — not invented copy.
    title: SEO?.title || 'Frequently Asked Questions',
    description: SEO?.description || 'Answers to common questions about donating to Vyoma, tax benefits, partnerships, and learning Sanskrit.',
  });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

export default async function FaqPage() {
  const { FAQ_GROUPS: GROUPS_ALL } = await getFaqContent();
  const FAQ_GROUPS = toActiveContentArray(GROUPS_ALL);

  return (
    <div className="font-sans">
      <script type="application/ld+json" {...jsonLdScriptProps(faqPageJsonLd(FAQ_GROUPS))} />
      <PageHero
        eyebrow="Support"
        eyebrowSize="text-[16px]"
        title="Frequently Asked Questions"
        body="Answers to common questions about donating to Vyoma, tax benefits, partnerships, and learning Sanskrit."
        maxWidth="max-w-[760px]"
      />

      <section className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto max-w-[860px]">
          {FAQ_GROUPS.map((g) => (
            <FaqGroup key={g.group} group={g.group} items={g.items} />
          ))}
        </div>
      </section>

      <CtaStrip badge="Still have questions?" heading="We're happy to help.">
        <ContactCta>Contact us</ContactCta>
      </CtaStrip>
    </div>
  );
}
