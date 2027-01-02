import Link from 'next/link';
import { getDonateContent } from '@/services/pageService';
import { getDonationSchemes } from '@/services/donationService';
import { getPublicSettings } from '@/services/settingsService';
import { Button } from '@/components/common/Button';
import { QuickDonate } from '@/components/sections/donate/QuickDonate';
import { SchemesGrid } from '@/components/sections/donate/SchemesGrid';
import { pageMetadata } from '@/lib/seo';
import { bankAccountRows } from '@/lib/bankDetailsFormat.mjs';

// Task 7S.1: the scheme grid below comes from getDonationSchemes() (active
// schemes only) — without this, the page would be statically cached at
// build time and keep showing a since-deactivated scheme as bookable, or
// omit a newly-activated one, until the next rebuild. force-dynamic makes
// every request reflect live backend state.
export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  // Metadata must never crash the page over a transient backend hiccup —
  // fall back to sensible defaults, same as every other failure path on
  // this route.
  let SEO;
  try {
    ({ SEO } = await getDonateContent());
  } catch {
    SEO = null;
  }
  // 'Donate' matches the real, already-used route label (navConfig.js's
  // DONATE_LINK) — not invented copy.
  const meta = pageMetadata({ path: '/donate', title: SEO?.title || 'Donate', description: SEO?.description || 'Your gift keeps Sanskrit education free and open to all across India.' });
  if (SEO?.ogImage?.url) meta.openGraph = { images: [{ url: SEO.ogImage.url }] };
  return meta;
}

// DON-06: parses the `?amount=` query param (written by QuickDonate's
// "Donate Now"/"Choose a scheme to donate" handler below) into a positive
// integer, or null for anything missing/malformed -- never trusts it as
// anything but a plain display/prefill hint (the actual charge amount is
// always re-validated server-side at order-creation time, same as before).
function parseAmountParam(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

export default async function DonatePage({ searchParams }) {
  const sp = await searchParams;
  const initialAmount = parseAmountParam(sp?.amount);
  // A transient backend/API failure here (e.g. the brief window right
  // after a dev-server restart) previously crashed this entire page with
  // an unhandled "Unable to reach the server" exception — including when
  // reached via the Foreign/NRI "View Bank Transfer Details" redirect from
  // a scheme page. Catching it and rendering a clear, honest fallback
  // instead (never a fake success, never silently empty content) matches
  // the same build-time resilience pattern already used by this route's
  // sibling, generateStaticParams in [schemeSlug]/page.js.
  let content;
  let fetchFailed = false;
  try {
    // Phase D: schemes now come from DonationSchemeModel (the same source
    // checkout validates against), not the Content model — see
    // donations.controller.js's listDonationSchemes.
    const [donateContent, schemes, settings] = await Promise.all([getDonateContent(), getDonationSchemes(), getPublicSettings()]);
    content = { donateContent, schemes, settings };
  } catch (err) {
    console.error('[donate] failed to load donate page data:', err.message);
    fetchFailed = true;
  }

  if (fetchFailed) {
    return (
      <div className="flex flex-col items-center gap-4 bg-white px-8 py-20 text-center font-sans">
        <h1 className="font-sans text-h2 font-bold text-vyoma-blue">Donate page temporarily unavailable</h1>
        <p className="max-w-[480px] font-sans text-[15px] text-charcoal">
          We couldn&apos;t reach our server just now — this is usually temporary. Please refresh this page in a
          moment, or contact our team if you&apos;d like help completing your donation another way.
        </p>
      </div>
    );
  }

  const { HERO, OTHER_WAYS, BANK_TRANSFER, COMPLIANCE_STRIP, CLOSING_TAGLINE } = content.donateContent;
  const { schemes, settings } = content;
  const bank = settings.donationBankDetails || {};
  const heroHref = HERO.ctaHref || '#schemes';
  const heroIsExternal = /^https?:\/\//i.test(heroHref);

  return (
    <div className="font-sans">
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-6 py-7 text-center sm:px-8 sm:py-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-sky-mist),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-[780px]">
          <div className="mb-2 inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-full border border-vyoma-blue/15 bg-white/80 px-3.5 py-0.5 shadow-xs backdrop-blur-sm">
            <span className="font-sans text-sm font-medium text-vyoma-blue-deep sm:text-[15px]">{HERO.verse}</span>
            {HERO.citation && (
              <>
                <span aria-hidden="true" className="text-vyoma-blue/25">·</span>
                <span className="font-sans text-mini font-semibold uppercase tracking-eyebrow text-teal">{HERO.citation}</span>
              </>
            )}
          </div>
          <h1 className="mx-auto max-w-[820px] font-display text-2xl font-semibold leading-tight tracking-tight text-vyoma-blue-deep sm:text-[28px] lg:text-[30px]">
            {HERO.title}
          </h1>
          {HERO.body && (
            <p className="mx-auto mt-2 max-w-[580px] font-sans text-[15px] leading-relaxed text-charcoal/80 sm:text-base">
              {HERO.body}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="donation"
              size="lg"
              href={heroHref}
              target={heroIsExternal ? '_blank' : undefined}
              rel={heroIsExternal ? 'noopener noreferrer' : undefined}
            >
              {HERO.ctaLabel}
            </Button>
          </div>
        </div>
      </section>

      <SchemesGrid schemes={schemes} amount={initialAmount} />
      <QuickDonate initialAmount={initialAmount} />

      <section className="border-t border-[var(--border-subtle)] bg-sky-tint/45 px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="mx-auto max-w-[1200px]">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-white px-3 py-0.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal shadow-xs">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-teal" />
                <span>Stewardship Options</span>
              </div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">
                Other ways to give
              </h2>
            </div>
            <p className="max-w-[440px] font-sans text-sm leading-relaxed text-charcoal/75">
              Prefer recurring support, CSR partnerships, or direct wire transfer? Choose the option that fits best.
            </p>
          </div>

          <div className="mb-8 grid gap-6 md:grid-cols-2">
            <div className="group flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] border-t-[3px] border-t-vyoma-blue bg-white p-6 shadow-card transition-all duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0">
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="rounded-full border border-vyoma-blue/15 bg-sky-tint px-2.5 py-0.5 font-sans text-mini font-semibold uppercase tracking-wider text-vyoma-blue">
                    Recurring Giving
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-tint text-vyoma-blue-deep">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                      <path d="M21 3v5h-5" />
                    </svg>
                  </span>
                </div>
                <div className="mb-2 font-display text-xl font-semibold text-vyoma-blue-deep">{OTHER_WAYS.subscriptionHeading}</div>
                <p className="mb-5 font-sans text-[15px] leading-relaxed text-charcoal/80">{OTHER_WAYS.subscriptionBody}</p>
              </div>
              <div>
                {OTHER_WAYS.subscriptionCtaHref ? (
                  <Button variant="outline" href={OTHER_WAYS.subscriptionCtaHref} target="_blank" rel="noopener noreferrer">
                    {OTHER_WAYS.subscriptionCtaLabel}
                  </Button>
                ) : (
                  <Button variant="outline" disabled>
                    {OTHER_WAYS.subscriptionCtaLabel}
                  </Button>
                )}
              </div>
            </div>

            <div className="group flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-white p-6 shadow-card transition-all duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0">
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="rounded-full border border-amber-gold/30 bg-amber-gold/10 px-2.5 py-0.5 font-sans text-mini font-semibold uppercase tracking-wider text-charcoal">
                    Institutional &amp; Endowment
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-tint text-vyoma-blue-deep">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 21h18M5 21V7l7-4 7 4v14" />
                      <path d="M9 21v-6h6v6" />
                    </svg>
                  </span>
                </div>
                <div className="mb-2 font-display text-xl font-semibold text-vyoma-blue-deep">{OTHER_WAYS.csrHeading}</div>
                <p className="mb-5 font-sans text-[15px] leading-relaxed text-charcoal/80">{OTHER_WAYS.csrBody}</p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Button variant="outline" href="/join-us/csr-projects">CSR Projects</Button>
                <Button variant="outline" href="/join-us/corpus-fund">Corpus Fund</Button>
              </div>
            </div>
          </div>

          <div id="bank-transfer" className="rounded-2xl border-2 border-vyoma-blue/25 bg-white p-4 shadow-card ring-1 ring-vyoma-blue/5 sm:p-6 lg:p-8">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <div className="font-display text-xl font-semibold text-vyoma-blue-deep">{BANK_TRANSFER.heading}</div>
                <p className="mt-0.5 font-sans text-xs text-charcoal/70">
                  Direct domestic &amp; international wire transfer details
                </p>
              </div>
              <span className="rounded-full border border-vyoma-blue/20 bg-sky-tint px-3 py-1 font-sans text-mini font-semibold uppercase tracking-wider text-vyoma-blue-deep">
                NEFT · RTGS · IMPS · SWIFT
              </span>
            </div>

            <div className="mb-5 grid gap-5 sm:grid-cols-2">
              <div className="min-w-0 rounded-xl border border-vyoma-blue/25 border-l-4 border-l-vyoma-blue bg-sky-tint/40 p-4 shadow-xs transition-colors hover:border-vyoma-blue/45 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-sans text-sm font-bold text-vyoma-blue-deep">
                    Indian account{bank.indiaBankName ? ` — ${bank.indiaBankName}` : ''}
                  </div>
                  <span className="shrink-0 rounded-full border border-vyoma-blue/20 bg-white px-2.5 py-0.5 font-sans text-mini font-semibold text-vyoma-blue">
                    80G Eligible
                  </span>
                </div>
                <dl className="space-y-1.5 font-sans text-sm text-charcoal/85">
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-b border-vyoma-blue/10 pb-1">
                    <dt className="text-charcoal/65">Account name</dt>
                    <dd className="break-words text-right font-medium text-vyoma-blue-deep">{bank.indiaAccountName || 'Provided on request'}</dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-b border-vyoma-blue/10 pb-1">
                    <dt className="text-charcoal/65">Bank</dt>
                    <dd className="break-words text-right font-medium text-vyoma-blue-deep">{bank.indiaBankName || 'Provided on request'}</dd>
                  </div>
                  {bankAccountRows(bank, 'india').map((row, idx, rows) => (
                    <div key={row.label} className={`flex flex-wrap justify-between gap-x-3 gap-y-1${idx < rows.length - 1 ? ' border-b border-vyoma-blue/10 pb-1' : ''}`}>
                      <dt className="text-charcoal/65">{row.label}</dt>
                      <dd className={`break-words text-right font-medium ${row.value ? 'text-vyoma-blue-deep' : 'text-charcoal/85'}`}>{row.value || 'Provided on request'}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="min-w-0 rounded-xl border border-teal/25 border-l-4 border-l-teal bg-sky-tint/40 p-4 shadow-xs transition-colors hover:border-teal/45 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-sans text-sm font-bold text-vyoma-blue-deep">
                    FCRA account{bank.fcraBankName ? ` — ${bank.fcraBankName}` : ''}
                  </div>
                  <span className="shrink-0 rounded-full border border-teal/25 bg-white px-2.5 py-0.5 font-sans text-mini font-semibold text-teal">
                    Foreign / NRI
                  </span>
                </div>
                <dl className="space-y-1.5 font-sans text-sm text-charcoal/85">
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-b border-teal/10 pb-1">
                    <dt className="text-charcoal/65">Account name</dt>
                    <dd className="break-words text-right font-medium text-vyoma-blue-deep">{bank.fcraAccountName || 'Provided on request'}</dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-b border-teal/10 pb-1">
                    <dt className="text-charcoal/65">Bank</dt>
                    <dd className="break-words text-right font-medium text-vyoma-blue-deep">{bank.fcraBankName || 'Provided on request'}</dd>
                  </div>
                  {bankAccountRows(bank, 'fcra').map((row, idx, rows) => (
                    <div key={row.label} className={`flex flex-wrap justify-between gap-x-3 gap-y-1${idx < rows.length - 1 ? ' border-b border-teal/10 pb-1' : ''}`}>
                      <dt className="text-charcoal/65">{row.label}</dt>
                      <dd className={`break-words text-right font-medium ${row.value ? 'text-vyoma-blue-deep' : 'text-charcoal/85'}`}>{row.value || 'Provided on request'}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-sky-tint/60 px-4 py-3 font-sans text-sm text-charcoal/85">
              {BANK_TRANSFER.foreignNote}
              {settings.financeContactEmail && (
                <>
                  {' '}
                  <a href={`mailto:${settings.financeContactEmail}`} className="font-semibold text-vyoma-blue underline-offset-2 hover:underline">
                    {settings.financeContactEmail}
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-vyoma-blue-deep px-6 py-6 sm:px-8">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-center gap-x-5 gap-y-2.5 text-center font-sans text-sm text-white sm:text-base">
          {COMPLIANCE_STRIP.items.map((item, i) => (
            <span key={item}>
              {item}
              {i < COMPLIANCE_STRIP.items.length - 1 && <span className="ml-5 hidden opacity-45 sm:inline">·</span>}
            </span>
          ))}
          <Link
            href="/credibility/compliances-registrations"
            className="inline-flex items-center justify-center rounded-lg border border-white/60 px-4 py-1.5 font-sans text-xs font-semibold text-white transition-colors hover:bg-white hover:text-vyoma-blue-deep"
          >
            {COMPLIANCE_STRIP.ctaLabel}
          </Link>
        </div>
      </section>

      <section className="bg-white px-6 py-10 text-center sm:px-8">
        <div className="font-display text-xl font-semibold text-vyoma-blue-deep sm:text-2xl">{CLOSING_TAGLINE}</div>
      </section>
    </div>
  );
}
