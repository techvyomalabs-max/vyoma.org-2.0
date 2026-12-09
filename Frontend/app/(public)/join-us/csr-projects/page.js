import { getJoinUsContent } from '@/services/pageService';
import { Badge } from '@/components/common/Badge';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { ContactCta } from '@/components/sections/CtaButtons';
import { CSRProjectsBoard } from '@/components/sections/joinUs/CSRProjectsBoard';
import { pageMetadata } from '@/lib/seo';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/join-us/csr-projects',
  title: 'CSR Projects',
  description: "Partner with Vyoma on measurable CSR impact in Sanskrit education and India's knowledge systems.",
});

export default async function CsrProjectsPage() {
  const { CSR_PROJECTS } = await getJoinUsContent();

  return (
    <div className="font-sans">
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-6 py-12 text-center sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-sky-mist),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-[1240px]">
          <h1 className="mx-auto mb-3.5 font-display text-3xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep sm:text-h1">CSR Projects</h1>
          <p className="mx-auto mb-4 max-w-[700px] font-sans text-lg leading-relaxed text-charcoal/80">
            Partner with Vyoma on measurable CSR impact in Sanskrit education and India&apos;s knowledge systems.
          </p>
          <Badge tone="teal">CSR-registered with MCA · Registration No. CSR00025464</Badge>
        </div>
      </section>

      <section className="bg-white px-8 py-12 text-center">
        <p className="mx-auto max-w-[780px] font-sans text-lg leading-normal text-charcoal">
          Fourteen ways to partner — from a flagship infrastructure project to focused education and heritage initiatives. Each is open for full or matching-grant CSR support.
        </p>
      </section>

      <CSRProjectsBoard projects={CSR_PROJECTS} />

      <CtaStrip badge="CSR Partnership" heading="Have a specific mandate?">
        <ContactCta subject="CSR partnership">Talk to our CSR team</ContactCta>
      </CtaStrip>
    </div>
  );
}
