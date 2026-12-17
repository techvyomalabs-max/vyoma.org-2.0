import { getNewsletterIssues } from '@/services/mediaService';
import { PageHero } from '@/components/sections/PageHero';
import { SmartImage } from '@/components/common/SmartImage';
import { Button } from '@/components/common/Button';
import { MediaCta } from '@/components/sections/media/MediaCta';
import { NewsletterArchiveClient } from '@/components/sections/media/NewsletterArchiveClient';
import { NewsletterSubscribeForm } from '@/components/sections/media/NewsletterSubscribeForm';
import { pageMetadata } from '@/lib/seo';
import { isPdfUrl, downloadUrlFor } from '@/lib/documentLinks';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media/newsletter',
  title: 'Newsletter',
  description: "Our journey in Vyoma's own words — milestones, programmes, and moments, issue by issue since 2011.",
});

export default async function NewsletterPage() {
  const { latest = {}, archive = [], special = [] } = await getNewsletterIssues();
  const regularIssuesCount = archive.reduce((sum, g) => sum + (g.issues?.length || 0), 0);

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Media"
        eyebrowSize="text-[16px]"
        title="Newsletter"
        body="Our journey in Vyoma's own words, milestones, programmes, and moments, issue by issue since 2011."
      />

      <section className="relative overflow-hidden bg-sky-tint px-4 py-12 sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--color-sky-mist),transparent_65%)]"
        />
        <div className="relative mx-auto max-w-[1160px]">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>Current Edition</span>
              </div>
              <h2 className="font-display text-h2 font-semibold text-vyoma-blue-deep">Latest Issue</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-xs font-bold text-vyoma-blue-deep shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue" />
                <span>{regularIssuesCount} Archive Issues (2011–2025)</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-xs font-semibold text-teal shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{special.length} Special Editions</span>
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-white p-1.5 shadow-[0_14px_40px_-14px_rgba(0,51,136,0.18)] ring-1 ring-vyoma-blue/15">
            <div
              className={`overflow-hidden rounded-md border border-[var(--border-subtle)] ${latest.cover?.url ? 'grid' : ''}`}
              style={latest.cover?.url ? { gridTemplateColumns: 'minmax(240px,340px) 1fr' } : undefined}
            >
              {latest.cover?.url && (
                // Matches IssueRow.jsx's own convention for the archive list: a
                // real verified cover image renders here; when an issue has
                // none (every issue to date except Vol. 1, Dec 2011), this
                // whole cell — including the generic placeholder box — is
                // omitted entirely, never a fabricated cover.
                <div className="border-r-[3px] border-r-amber-gold">
                  <SmartImage src={latest.cover.url} alt={latest.title} />
                </div>
              )}
              <div className="relative bg-white p-6 sm:p-9">
                <div
                  aria-hidden="true"
                  className="mb-5 h-[3px] w-20 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-1 font-sans text-xs font-bold uppercase tracking-wide text-vyoma-blue-deep">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                    <span>{latest.label}</span>
                  </div>
                  <span className="rounded-full bg-amber-gold/20 px-3 py-1 font-sans text-[11px] font-bold uppercase tracking-wide text-vyoma-blue-deep">
                    Featured Release
                  </span>
                </div>

                <h3 className="mt-4 font-display text-[28px] font-semibold leading-[1.2] text-vyoma-blue-deep sm:text-[34px]">
                  {latest.title}
                </h3>
                <p className="mt-3 max-w-[68ch] font-sans text-[15.5px] leading-[1.7] text-charcoal/85">
                  {latest.summary}
                </p>

                {latest.url ? (
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Button variant="solid" href={latest.url} target="_blank" rel="noopener noreferrer">
                      Read online
                    </Button>
                    {isPdfUrl(latest.url) && (
                      // A plain <a>, not <Button href=...> — Button's href goes
                      // through next/link, which does client-side route
                      // interception; that breaks a real file download (this
                      // path isn't a page route; next/link's intercept hits a
                      // dead end instead of letting the browser handle the
                      // Content-Disposition response). Same reasoning already
                      // applied in DocBlocks.jsx's Download link.
                      <a
                        href={downloadUrlFor(latest.url)}
                        className="font-sans text-[15px] font-bold text-vyoma-blue underline-offset-2 hover:underline"
                      >
                        Download PDF
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                    <span className="font-sans text-xs font-semibold uppercase tracking-wide text-teal">
                      Vyoma Bi-Annual Chronicle · Issue Highlights
                    </span>
                    <a
                      href="#archive"
                      className="inline-flex items-center gap-1.5 rounded-pill border border-vyoma-blue/20 bg-sky-tint px-4 py-1.5 font-sans text-xs font-bold text-vyoma-blue-deep transition-colors hover:border-vyoma-blue hover:bg-sky-mist"
                    >
                      <span>Browse past issues</span>
                      <span aria-hidden="true">↓</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white px-4 py-12 sm:px-8">
        <div className="mx-auto max-w-[1160px]">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-vyoma-blue-deep via-vyoma-blue-darker to-vyoma-blue-deep p-7 text-white shadow-[0_18px_46px_-16px_rgba(0,30,86,0.45)] sm:p-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-amber-gold/15 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-16 left-8 h-40 w-40 rounded-full bg-sky-accent/15 blur-2xl"
            />

            <div className="relative grid grid-cols-1 items-center gap-7 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-amber-gold backdrop-blur-sm">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                  <span>Stay Connected</span>
                </div>
                <h2 className="mt-3 font-display text-h2 font-semibold text-white">
                  Get the next issue in your inbox
                </h2>
                <p className="mt-2 max-w-[46ch] font-sans text-[14.5px] leading-[1.65] text-white/85">
                  Receive stories of Sanskrit scholarship, community camps, new digital initiatives, and milestone announcements directly from Vyoma.
                </p>
              </div>
              <div className="lg:col-span-6">
                <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm sm:p-5">
                  <NewsletterSubscribeForm variant="banner" />
                  <p className="mt-2.5 font-sans text-xs text-white/75">
                    Occasional updates · No spam · Unsubscribe anytime
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="archive" className="bg-sky-mist px-4 py-12 sm:px-8">
        <div className="mx-auto max-w-[1160px]">
          <div className="mb-8 text-center">
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>2011 – 2025 Chronicle</span>
            </div>
            <h2 className="font-display text-h2 font-semibold text-vyoma-blue-deep">Browse the Archive</h2>
            <p className="mx-auto mt-1.5 max-w-[540px] font-sans text-sm text-charcoal/80">
              Explore every milestone issue by year, including our commemorative 7-year and 10-year special editions.
            </p>
          </div>
          <NewsletterArchiveClient archive={archive} special={special} />
        </div>
      </section>

      <MediaCta />
    </div>
  );
}
