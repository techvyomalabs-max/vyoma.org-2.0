import Link from 'next/link';
import { getDonateContent } from '@/services/pageService';
import { getDonationSchemes } from '@/services/donationService';
import { getPublicSettings } from '@/services/settingsService';
import { Button } from '@/components/common/Button';
import { QuickDonate } from '@/components/sections/donate/QuickDonate';
import { SchemesGrid } from '@/components/sections/donate/SchemesGrid';
import { pageMetadata } from '@/lib/seo';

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

  return (
    <div className="font-sans">
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-6 py-12 text-center sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-sky-mist),transparent_70%)]"
        />
        <div className="relative mx-auto max-w-[1240px]">
          <div className="mb-2 font-sans text-xl font-medium text-charcoal/85">{HERO.verse}</div>
          <h1 className="mx-auto max-w-[780px] font-display text-3xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep sm:text-h1">
            {HERO.title}
          </h1>
          <div className="mt-2.5 font-sans text-sm italic text-charcoal/75">{HERO.citation}</div>
          <p className="mx-auto mt-4 max-w-[640px] font-sans text-lg leading-relaxed text-charcoal/80">
            {HERO.body}
          </p>
          <div className="mt-6">
            <Button variant="donation" size="lg" href="#schemes">
              {HERO.ctaLabel}
            </Button>
          </div>
        </div>
      </section>

      <QuickDonate initialAmount={initialAmount} />
      <SchemesGrid schemes={schemes} amount={initialAmount} />

      <section className="bg-white px-6 py-12 sm:px-8">
        <div className="mx-auto max-w-[1240px]">
          <div className="mb-2 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">Stewardship Options</div>
          <h2 className="mb-6 font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">Other ways to give</h2>
          <div className="mb-8 grid gap-6 md:grid-cols-2">
            <div className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-white p-6 shadow-card">
              <div>
                <div className="mb-2 font-display text-lg font-semibold text-vyoma-blue-deep">{OTHER_WAYS.subscriptionHeading}</div>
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
            <div className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-white p-6 shadow-card">
              <div>
                <div className="mb-2 font-display text-lg font-semibold text-vyoma-blue-deep">{OTHER_WAYS.csrHeading}</div>
                <p className="mb-5 font-sans text-[15px] leading-relaxed text-charcoal/80">{OTHER_WAYS.csrBody}</p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Button variant="outline" href="/join-us/csr-projects">CSR Projects</Button>
                <Button variant="outline" href="/join-us/corpus-fund">Corpus Fund</Button>
              </div>
            </div>
          </div>
          <div id="bank-transfer" className="rounded-2xl border border-[var(--border-subtle)] bg-sky-tint p-6 shadow-sm sm:p-8">
            <div className="mb-4 font-display text-xl font-semibold text-vyoma-blue-deep">{BANK_TRANSFER.heading}</div>
            <div className="mb-5 grid gap-5 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-5">
                <div className="mb-1.5 font-sans text-sm font-bold text-vyoma-blue-deep">Indian account{bank.indiaBankName ? ` — ${bank.indiaBankName}` : ''}</div>
                <div className="font-sans text-sm leading-relaxed text-charcoal/85">
                  Account name: {bank.indiaAccountName || 'Provided on request'}
                  <br />
                  Bank: {bank.indiaBankName || 'Provided on request'}
                  <br />
                  Branch &amp; IFSC: provided on request
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-5">
                <div className="mb-1.5 font-sans text-sm font-bold text-vyoma-blue-deep">FCRA account{bank.fcraBankName ? ` — ${bank.fcraBankName}` : ''}</div>
                <div className="font-sans text-sm leading-relaxed text-charcoal/85">
                  Account name: {bank.fcraAccountName || 'Provided on request'}
                  <br />
                  Bank: {bank.fcraBankName || 'Provided on request'}
                  <br />
                  Branch &amp; SWIFT: provided on request
                </div>
              </div>
            </div>
            <p className="font-sans text-sm text-charcoal/80">
              {BANK_TRANSFER.foreignNote}
              {settings.financeContactEmail && (
                <>
                  {' '}
                  <a href={`mailto:${settings.financeContactEmail}`} className="font-semibold text-vyoma-blue underline-offset-2 hover:underline">
                    {settings.financeContactEmail}
                  </a>
                </>
              )}
            </p>
          </div>
        </div>
      </section>

      <section className="bg-vyoma-blue-deep px-6 py-6 sm:px-8">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-center gap-5 font-sans text-base text-white">
          {COMPLIANCE_STRIP.items.map((item, i) => (
            <span key={item}>
              {item}
              {i < COMPLIANCE_STRIP.items.length - 1 && <span className="ml-5 opacity-45">·</span>}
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
