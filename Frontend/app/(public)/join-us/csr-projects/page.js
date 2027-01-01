import { getJoinUsContent } from '@/services/pageService';
import { Badge } from '@/components/common/Badge';
import { CmsCtaStrip } from '@/components/sections/CmsCtaStrip';
import { CSRProjectsBoard } from '@/components/sections/joinUs/CSRProjectsBoard';
import { pageMetadata } from '@/lib/seo';
import { resolveCsrFlagship, resolveCsrText } from '@/lib/joinUsPageText.mjs';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/join-us/csr-projects',
  title: 'CSR Projects',
  description: "Vyoma CSR Projects (MCA Registration No. CSR00025464) supporting Sanskrit education and Indian Knowledge Systems.",
});

export default async function CsrProjectsPage() {
  const { CSR_PROJECTS, CSR_TEXT, CSR_FLAGSHIP, CTA_STRIPS } = await getJoinUsContent();
  const text = resolveCsrText(CSR_TEXT);
  const flagship = resolveCsrFlagship(CSR_FLAGSHIP);
  const showMandates = Boolean(text.mandatesBadge || text.mandatesText);

  return (
    <div className="font-sans">
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-4 py-4 text-center sm:px-6 sm:py-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-sky-mist),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-[740px]">
          <h1 className="mx-auto mb-1.5 font-display text-xl font-semibold leading-[1.15] tracking-tight text-vyoma-blue-deep sm:text-[26px]">{text.pageTitle}</h1>
          {text.intro && (
            <p className="mx-auto mb-2.5 max-w-[540px] font-sans text-xs leading-snug text-charcoal/80 sm:text-caption">
              {text.intro}
            </p>
          )}
          {text.registrationBadge && <Badge tone="teal">{text.registrationBadge}</Badge>}
        </div>
      </section>

      {showMandates && (
      <section className="border-b border-[var(--border-subtle)] bg-white px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-3 rounded-xl border border-vyoma-blue/15 border-l-4 border-l-amber-gold bg-sky-tint/55 px-4 py-2.5 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
            {text.mandatesBadge && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-2.5 py-0.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{text.mandatesBadge}</span>
              </span>
            )}
            {text.mandatesText && (
              <p className="m-0 font-sans text-xs font-medium leading-snug text-vyoma-blue-deep sm:text-[14px]">
                {text.mandatesText}
              </p>
            )}
          </div>
        </div>
      </section>
      )}

      <CSRProjectsBoard projects={CSR_PROJECTS} flagship={flagship} text={text} />

      <CmsCtaStrip strips={CTA_STRIPS} type="pages/join-us" stripId="csrProjects" />
    </div>
  );
}
