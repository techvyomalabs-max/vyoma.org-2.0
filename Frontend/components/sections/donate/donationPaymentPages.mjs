// How the site's "Quick & Easy Donate" box takes payment.
//
// 'payment-pages' (default): the same flow as the original vyoma.org -- the
// Donate button opens a hosted Razorpay Payment Page (Indian/80G or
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
});

const ALLOWED_HOSTS = new Set(['pages.razorpay.com', 'rzp.io']);

export function resolveDonateMode(raw) {
  return String(raw || '').trim().toLowerCase() === 'checkout' ? 'checkout' : 'payment-pages';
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
