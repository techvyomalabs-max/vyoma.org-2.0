import { getOurWorkContent } from '@/services/pageService';
import { getPublicSettings } from '@/services/settingsService';
import { PageHero } from '@/components/sections/PageHero';
import { SchoolsGrid } from '@/components/sections/ourWork/SchoolsGrid';
import { CurrentWorkStage } from '@/components/sections/ourWork/CurrentWorkStage';
import { CmsCtaStrip } from '@/components/sections/CmsCtaStrip';
import { pageMetadata } from '@/lib/seo';

// PENDING ROUTE: not in the LLD route table (Phase 1 conflict). Preserved per
// instruction until final route approval; see lib/navConfig.js.
// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/our-work/all',
  title: 'Our Work — Seven Schools & Current Work',
  description: "The Seven Schools of Vyoma alongside everything Vyoma runs today — platforms and programmes carrying Sanskrit into classrooms, homes, and communities.",
});

export default async function OurWorkAllPage() {
  const [{ SCHOOLS, CW_PLATFORMS, CW_PROGRAMMES, CTA_STRIPS }, settings] = await Promise.all([getOurWorkContent(), getPublicSettings()]);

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
      <CurrentWorkStage platforms={CW_PLATFORMS} programmes={CW_PROGRAMMES} socialLinks={settings.socialLinks} headingLevel="h2" />
      <CmsCtaStrip strips={CTA_STRIPS} type="pages/our-work" stripId="support" />
    </div>
  );
}
