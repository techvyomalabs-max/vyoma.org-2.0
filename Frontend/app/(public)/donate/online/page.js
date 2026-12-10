import { DanamojoWidget } from '@/components/sections/donate/DanamojoWidget';
import { pageMetadata } from '@/lib/seo';
import { DANAMOJO_LAYOUT, chooseDanamojoProducts } from '@/components/sections/donate/danamojoProducts.mjs';
import { getDonationSchemeBySlug } from '@/services/donationService';

// A standalone page for the DanaMojo donation widget, as DanaMojo
// recommends: one widget per page, on a page of its own that the Donate
// box links to. Payment and the donor's receipt are handled by DanaMojo.
export const metadata = pageMetadata({
  path: '/donate/online',
  title: 'Donate Online',
  description: 'Donate online to Vyoma Linguistic Labs Foundation — one-time or monthly.',
});

// ?scheme=<slug> shows only that scheme's DanaMojo products (as each old
// vyoma.org scheme page did); no or an unknown scheme shows General Donation.
export default async function DonateOnlinePage({ searchParams }) {
  const params = (await searchParams) || {};
  const slug = Array.isArray(params.scheme) ? params.scheme[0] : params.scheme;
  // Admin-set product IDs come from the scheme; a missing/unknown scheme or
  // a Backend hiccup falls back to the built-in list (never a broken page).
  let apiScheme = null;
  if (typeof slug === 'string' && /^[a-z0-9-]{1,80}$/.test(slug) && slug !== 'corpus') {
    apiScheme = await getDonationSchemeBySlug(slug).catch(() => null);
    if (apiScheme?.status && apiScheme.status !== 'active') apiScheme = null;
  }
  const scheme = chooseDanamojoProducts(slug, apiScheme);
  return (
    <section className="bg-white px-8 py-12">
      <div className="mx-auto max-w-[1000px]">
        <h1 className="mb-2 text-center font-sans text-h2 font-bold text-vyoma-blue">Donate — {scheme.title}</h1>
        <p className="mx-auto mb-8 max-w-[600px] text-center font-sans text-[15px] text-charcoal/75">
          Give once or every month. Your donation receipt is emailed to you after the payment.
        </p>
        <DanamojoWidget productIds={scheme.productIds} qrCode={scheme.qrCode} layout={DANAMOJO_LAYOUT} />
        <p className="mt-8 text-center font-sans text-[13px] text-charcoal/70">
          Prefer a bank transfer?{' '}
          <a href="/donate#bank-transfer" className="text-vyoma-blue underline">
            View bank details
          </a>
          {' · '}
          <a href="/donate" className="text-vyoma-blue underline">
            See all causes
          </a>
        </p>
      </div>
    </section>
  );
}
