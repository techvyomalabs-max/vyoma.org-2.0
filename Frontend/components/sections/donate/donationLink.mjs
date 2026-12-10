// The approved gold "donation" button look (same colours as Button's
// variant="donation"), for links that must be a plain <a> -- i.e. a full
// page load, not next/link. The DanaMojo widget on /donate/online only
// initialises on a fresh page load (see DanamojoWidget.jsx).
export const DONATION_LINK_CLASS =
  'inline-flex w-full items-center justify-center gap-2 rounded-md border border-donation-gold bg-donation-gold px-[22px] py-[11px] font-sans text-base font-semibold text-donation-ink transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:border-donation-gold-hover hover:bg-donation-gold-hover hover:shadow-hover';
