import { getTermsContent } from '@/services/pageService';
import { LegalPageLayout } from '@/components/sections/legal/LegalPageLayout';
import { pageMetadata } from '@/lib/seo';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { SEO, TITLE } = await getTermsContent();
  const meta = pageMetadata({
    path: '/terms',
    title: SEO?.title || TITLE,
    description: SEO?.description || undefined,
  });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

export default async function TermsPage() {
  const { TITLE, EFFECTIVE_DATE, BODY } = await getTermsContent();

  return <LegalPageLayout title={TITLE} effectiveDate={EFFECTIVE_DATE} body={BODY} />;
}
