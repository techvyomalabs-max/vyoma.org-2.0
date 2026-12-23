// Donation funnel events, called from the donation components. Every helper
// is a no-op unless tracking is active (lib/analyticsTracking.js) and never
// throws, so the donation flow behaves exactly as before.
//
// Funnel: donation_page_view (sent with page_view, see gtagSetup.mjs)
//   -> donation_scheme_select (a scheme's "Donate now")
//   -> donation_details_complete (on-site checkout: donor details valid)
//   -> begin_checkout (payment window opened, or hosted payment page link)
//   -> donation_success (ONLY from a verified POST /donations/verify result)
// payment_failed carries only the failure stage. No amount, donor detail,
// order, payment or donation identifier is ever sent; the donation ID is used
// only locally (hashed) to prevent duplicate success events.

import { trackEvent, trackVerifiedDonation } from '../../lib/analyticsTracking.js';

const safe = (fn) => {
  try {
    return fn();
  } catch {
    return { sent: false, reason: 'error' };
  }
};

const schemeParam = (scheme) => (typeof scheme === 'string' && scheme ? { donation_scheme: scheme } : {});

function clickedHref(event) {
  const anchor = event?.target?.closest?.('a[href]');
  return anchor ? anchor.getAttribute('href') || '' : null;
}

// onClickCapture on a scheme card's button area: only the card's donate link
// (donateHref, with or without a query string) counts as selecting the scheme.
export function trackSchemeSelectClick(event, scheme, donateHref, options = {}) {
  return safe(() => {
    const href = clickedHref(event);
    if (href === null || !(href === donateHref || href.startsWith(`${donateHref}?`))) return { sent: false, reason: 'not-the-donate-link' };
    return trackEvent('donation_scheme_select', schemeParam(scheme), options);
  });
}

// Hosted Razorpay Payment Page links (the general Quick Donate box): the
// donor leaves the site to pay, so this is the last on-site funnel step.
// Only the Indian 80G page is known to be in INR.
export function trackHostedCheckoutClick(event, path, options = {}) {
  return safe(() => {
    const anchor = event?.target?.closest?.('a[href]');
    if (!anchor || anchor.getAttribute('target') !== '_blank') return { sent: false, reason: 'not-a-payment-page-link' };
    return trackEvent('begin_checkout', path === 'india' ? { currency: 'INR' } : {}, options);
  });
}
export function trackHostedSubscriptionCheckout(options = {}) {
  return safe(() => trackEvent('begin_checkout', {}, options));
}

// On-site checkout (NEXT_PUBLIC_DONATE_MODE=checkout).
export function trackDonationDetailsComplete(scheme, currency, options = {}) {
  return safe(() => trackEvent('donation_details_complete', { ...schemeParam(scheme), currency }, options));
}

export function trackBeginCheckout(scheme, currency, options = {}) {
  return safe(() => trackEvent('begin_checkout', { ...schemeParam(scheme), currency }, options));
}

// stage: 'checkout' (the payment window reported a failed payment) or
// 'verification' (the server could not verify the payment).
export function trackPaymentFailed(scheme, stage, attemptKey, options = {}) {
  return safe(() => trackEvent('payment_failed', { ...schemeParam(scheme), failure_stage: stage }, { dedupeKey: attemptKey ? `${attemptKey}:${stage}` : null, ...options }));
}

// Razorpay Checkout's own failure callback (not the dismiss callback).
export function watchCheckoutFailure(checkout, scheme, attemptKey, options = {}) {
  return safe(() => {
    if (typeof checkout?.on !== 'function') return { sent: false, reason: 'unsupported' };
    checkout.on('payment.failed', () => trackPaymentFailed(scheme, 'checkout', attemptKey, options));
    return { sent: false, reason: 'watching' };
  });
}

// verifyResult: the resolved POST /donations/verify response ({ status }).
// order: the created order ({ donationId, orderId, currency }).
export function trackDonationVerified(verifyResult, order, scheme, options = {}) {
  return safe(() =>
    trackVerifiedDonation(verifyResult, {
      donationKey: order?.donationId || order?.orderId || null,
      donationScheme: scheme || undefined,
      currency: order?.currency,
      ...options,
    })
  );
}
