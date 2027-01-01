import { getOurWorkContent } from '@/services/pageService';
import { PageHero } from '@/components/sections/PageHero';
import { SchoolsGrid } from '@/components/sections/ourWork/SchoolsGrid';
import { CmsCtaStrip } from '@/components/sections/CmsCtaStrip';
import { pageMetadata } from '@/lib/seo';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO } = await getOurWorkContent();
  const meta = pageMetadata({
    path: '/our-work',
    title: SEO?.title || 'Our Work',
    description:
      SEO?.description ||
      "From phonetics to applied AI, from children's value education to advanced research — the Seven Schools of Vyoma, backed by scholarship and built to reach millions.",
  });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

export default async function OurWorkPage() {
  const { SCHOOLS, CTA_STRIPS } = await getOurWorkContent();

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Our Work"
        eyebrowSize="text-[16px]"
        pill="व्योम-वाग्विज्ञान-विद्यापीठम् · 7 Schools of Vyoma"
        title="The Seven Schools of Vyoma"
        body="From linguistics to technology, from Bāla Gurukulam to classical śāstras and IKS, each School advances one facet of व्योम-वाग्विज्ञान-विद्यापीठम्."
        maxWidth="max-w-[760px]"
      />
      <SchoolsGrid schools={SCHOOLS} />
      <CmsCtaStrip strips={CTA_STRIPS} type="pages/our-work" stripId="schools" />
    </div>
  );
}
