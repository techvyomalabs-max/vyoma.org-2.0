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
      {/* UI-07A: brought in line with the approved Sky Mist/Vyoma
          Blue/Charcoal combination (was solid Vyoma Blue with white text).
          The CTA button's variant is switched from outline-inverse
          (white-on-dark) to outline (Vyoma Blue-on-light) to match. */}
      <section className="bg-sky-mist px-8 py-12 text-center">
        <div className="mb-1.5 font-sans text-xl text-charcoal">{HERO.verse}</div>
        <h1 className="mx-auto max-w-[760px] font-sans text-h1 font-bold leading-tight text-vyoma-blue">{HERO.title}</h1>
        <div className="mt-2.5 font-sans text-sm italic text-charcoal">{HERO.citation}</div>
        <p className="mx-auto mt-[18px] max-w-[620px] font-sans text-lg leading-normal text-charcoal">
          {HERO.body}
        </p>
        <div className="mt-[26px]">
          {/* QA Bug 3 fix: this CTA lives on /donate itself, so it must jump
              to the Donation Schemes section (#schemes, SchemesGrid.jsx)
              below -- not reuse the site-wide DonateCta/openDonate handler
              (ModalProvider.jsx), which only router.push('/donate')s and is
              a same-page no-op here. A real <a href="#schemes"> (via
              Button's href prop) gives a native, keyboard-accessible anchor
              jump with no JS dependency, unlike QuickDonate.jsx's
              scrollIntoView() equivalent used elsewhere on this page. */}
          {/* UI-10A: the approved donation gold treatment -- this is the
              page's own primary "Donate Now" CTA, same category as the
              header's Donate button, QuickDonate's submit button, and
              HeroCarousel's "Support Vyoma". The href/anchor-jump
              behaviour (#schemes) is unchanged -- only the variant. */}
          <Button variant="donation" size="lg" href="#schemes">
            {HERO.ctaLabel}
          </Button>
        </div>
      </section>

      <QuickDonate initialAmount={initialAmount} />
      <SchemesGrid schemes={schemes} amount={initialAmount} />

      <section className="bg-white px-8 py-12">
        <div className="mx-auto max-w-[1100px]">
          <h2 className="mb-6 font-sans text-h2 font-bold text-vyoma-blue">Other ways to give</h2>
          <div className="mb-8 grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
            <div className="rounded-md border border-[var(--border-subtle)] px-[22px] py-6">
              <div className="mb-2 font-sans text-lg font-bold text-vyoma-blue">{OTHER_WAYS.subscriptionHeading}</div>
              <p className="mb-[18px] font-sans text-[15px] leading-normal text-charcoal">{OTHER_WAYS.subscriptionBody}</p>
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
            <div className="rounded-md border border-[var(--border-subtle)] px-[22px] py-6">
              <div className="mb-2 font-sans text-lg font-bold text-vyoma-blue">{OTHER_WAYS.csrHeading}</div>
              <p className="mb-[18px] font-sans text-[15px] leading-normal text-charcoal">{OTHER_WAYS.csrBody}</p>
              <div className="flex flex-wrap gap-2.5">
                <Link href="/join-us/csr-projects" className="inline-flex items-center justify-center rounded-md border border-vyoma-blue px-[18px] py-2 font-sans text-sm font-semibold text-vyoma-blue hover:bg-vyoma-blue hover:text-white">
                  CSR Projects
                </Link>
                <Link href="/join-us/corpus-fund" className="inline-flex items-center justify-center rounded-md border border-vyoma-blue px-[18px] py-2 font-sans text-sm font-semibold text-vyoma-blue hover:bg-vyoma-blue hover:text-white">
                  Corpus Fund
                </Link>
              </div>
            </div>
          </div>
          <div id="bank-transfer" className="rounded-md bg-sky-mist px-[26px] py-7">
            <div className="mb-4 font-sans text-lg font-bold text-vyoma-blue">{BANK_TRANSFER.heading}</div>
            <div className="mb-4 grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
              <div>
                <div className="mb-1.5 font-sans text-sm font-bold text-charcoal">Indian account{bank.indiaBankName ? ` — ${bank.indiaBankName}` : ''}</div>
                <div className="font-sans text-sm leading-[1.7] text-charcoal">
                  Account name: {bank.indiaAccountName || 'Provided on request'}
                  <br />
                  Bank: {bank.indiaBankName || 'Provided on request'}
                  <br />
                  Branch & IFSC: provided on request
                </div>
              </div>
              <div>
                <div className="mb-1.5 font-sans text-sm font-bold text-charcoal">FCRA account{bank.fcraBankName ? ` — ${bank.fcraBankName}` : ''}</div>
                <div className="font-sans text-sm leading-[1.7] text-charcoal">
                  Account name: {bank.fcraAccountName || 'Provided on request'}
                  <br />
                  Bank: {bank.fcraBankName || 'Provided on request'}
                  <br />
                  Branch & SWIFT: provided on request
                </div>
              </div>
            </div>
            <p className="font-sans text-sm text-charcoal">
              {BANK_TRANSFER.foreignNote}
              {settings.financeContactEmail && (
                <>
                  {' '}
                  <a href={`mailto:${settings.financeContactEmail}`} className="font-bold text-vyoma-blue">
                    {settings.financeContactEmail}
                  </a>
                </>
              )}
            </p>
          </div>
        </div>
      </section>

      <section className="bg-vyoma-blue px-8 py-6">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-center gap-5 font-sans text-lg text-white">
          {COMPLIANCE_STRIP.items.map((item, i) => (
            <span key={item}>
              {item}
              {i < COMPLIANCE_STRIP.items.length - 1 && <span className="ml-5 opacity-50">·</span>}
            </span>
          ))}
          <Link
            href="/credibility/compliances-registrations"
            className="inline-flex items-center justify-center rounded-md border-[1.5px] border-white px-4 py-1.5 font-sans text-xs font-semibold text-white hover:bg-white hover:text-vyoma-blue"
          >
            {COMPLIANCE_STRIP.ctaLabel}
          </Link>
        </div>
      </section>

      <section className="bg-white px-8 py-10 text-center">
        <div className="font-sans text-[22px] font-bold text-vyoma-blue">{CLOSING_TAGLINE}</div>
      </section>
    </div>
  );
}
