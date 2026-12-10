// How the site's "Quick & Easy Donate" box takes payment.
//
// 'danamojo' (default): the Donate box and each scheme card link to
// /donate/online, which hosts the DanaMojo donation widget the original
// vyoma.org uses on its scheme pages (NGO ID 1142). DanaMojo takes the
// payment and sends the donor its own receipt; this site's backend is not
// involved. A missing or unrecognised NEXT_PUBLIC_DONATE_MODE resolves here,
// so a server whose env file never set the mode still takes donations
// through DanaMojo.
//
// 'payment-pages': the Donate button opens a hosted Razorpay Payment Page (Indian/80G or
// Foreign/FCRA). No Razorpay API key is used by this site at all; the
// receipt is sent by the backend when Razorpay's payment.captured webhook
// arrives for one of the pages listed in RAZORPAY_DONATION_PAGE_IDS.
//
// 'checkout': the on-site form with embedded Razorpay Checkout (needs
// RAZORPAY_KEY_ID/SECRET on the backend and NEXT_PUBLIC_RAZORPAY_KEY_ID here).
// Kept so it can be switched back on without a code change.

// The live pages already used on https://vyoma.org/donors/.
export const DEFAULT_PAYMENT_PAGE_URLS = Object.freeze({
  india: 'https://pages.razorpay.com/pl_NfPR7nCZCLOj6m/view',
  foreign: 'https://pages.razorpay.com/pl_NpHy5BACaUHqnH/view',
  // "Annual Subscription Plan - Donate Now" on the old /donors/ page
  // (https://rzp.io/l/QY77Y4TDc).
  subscription: 'https://pages.razorpay.com/pl_NzykS36jImWiGD/view',
});

// The general "Quick & Easy Donate" box on /donate (no scheme chosen), in
// danamojo mode. The original vyoma.org /donors/ page used BOTH: its Quick
// Donate buttons (Indian / Foreign) and the Annual Subscription Plan open
// Razorpay Payment Pages, while each scheme uses DanaMojo. So:
//   'razorpay' (default) -- the box shows the Razorpay Payment Page links,
//                           like the old site; scheme cards and scheme
//                           pages stay on DanaMojo.
//   'danamojo'           -- the box also opens DanaMojo (General Donation).
export function resolveQuickDonateMode(raw) {
  return String(raw || '').trim().toLowerCase() === 'danamojo' ? 'danamojo' : 'razorpay';
}

const ALLOWED_HOSTS = new Set(['pages.razorpay.com', 'rzp.io']);

const DONATE_MODES = new Set(['payment-pages', 'checkout', 'danamojo']);

export function resolveDonateMode(raw) {
  const mode = String(raw || '').trim().toLowerCase();
  return DONATE_MODES.has(mode) ? mode : 'danamojo';
}

// The DanaMojo NGO ID from the widget code the DanaMojo dashboard gives
// Vyoma (shared by the Technology team, Oct 2026).
export const DEFAULT_DANAMOJO_NGO_ID = '1142';
export const DANAMOJO_WIDGET_SRC = 'https://danamojo.org/dm/js/widget.js';

// Digits only -- the value is written into the page as an attribute the
// widget script reads, so anything else falls back to the known ID.
export function resolveDanamojoNgoId(raw) {
  const value = String(raw || '').trim();
  return /^[0-9]{1,10}$/.test(value) && Number(value) > 0 ? value : DEFAULT_DANAMOJO_NGO_ID;
}

// Only an https Razorpay-hosted link is accepted, so a typo or a wrong value
// in the env file can never send donors to some other site -- it falls back
// to the known-good page instead.
export function resolvePaymentPageUrl(raw, fallback) {
  const value = String(raw || '').trim();
  if (!value) return fallback;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname)) return url.toString();
  } catch {
    // fall through
  }
  return fallback;
}
