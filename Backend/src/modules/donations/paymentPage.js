import { env } from '../../config/env.js';
import { fetchOrder } from './razorpay.adapter.js';

// Hosted Razorpay Payment Pages (pages.razorpay.com/pl_XXXX/view). This server
// never creates their orders, so the only notice of a payment is the
// account-level webhook. Razorpay puts the page's form fields in the payment's
// `notes` and the donor's email/phone on the payment itself.
//
// The webhook is account-wide, so a payment is only treated as a donation when
// it can be tied to one of RAZORPAY_DONATION_PAGE_IDS — a course or product
// sold through the same Razorpay account must never get a donation receipt.

function idVariants(id) {
  const bare = id.replace(/^pl_/, '');
  return [id, bare];
}

function findConfiguredIdIn(value) {
  if (!value) return null;
  const haystack = typeof value === 'string' ? value : JSON.stringify(value);
  for (const id of env.razorpay.donationPageIds) {
    if (idVariants(id).some((v) => haystack.includes(v))) return id;
  }
  return null;
}

/**
 * Returns the configured Payment Page id this webhook's payment came from, or
 * null if it isn't one of ours. Checks the event payload first (payment,
 * order and their notes); if nothing matches and the payment has an order,
 * fetches that order from Razorpay, which carries the page reference.
 */
export async function matchDonationPage(event) {
  if (!env.razorpay.donationPageIds.length) return null;

  const fromPayload = findConfiguredIdIn(event?.payload);
  if (fromPayload) return fromPayload;

  const payment = event?.payload?.payment?.entity;
  const orderId = payment?.order_id;
  if (!orderId) return null;

  // order.paid carries the order itself, so there is nothing more to fetch --
  // and no Razorpay API call (subject to the account's API IP whitelist) is
  // needed. Prefer subscribing the webhook to order.paid for that reason.
  const orderInPayload = event?.payload?.order?.entity;
  if (orderInPayload) {
    logUnmatched(event.event, payment, orderInPayload);
    return null;
  }

  try {
    const order = await fetchOrder(orderId);
    const fromOrder = findConfiguredIdIn(order);
    if (!fromOrder) logUnmatched(event?.event, payment, order);
    return fromOrder;
  } catch (err) {
    console.error(`[donations] could not fetch order ${orderId} to match a Payment Page: ${razorpayErrorText(err)}`);
    return null;
  }
}

// The Razorpay SDK rejects with { statusCode, error: { code, description } },
// not an Error, so err.message is usually undefined.
export function razorpayErrorText(err) {
  if (!err) return 'unknown error';
  const parts = [];
  if (err.statusCode) parts.push(`HTTP ${err.statusCode}`);
  if (err.error?.code) parts.push(err.error.code);
  if (err.error?.description) parts.push(err.error.description);
  if (!parts.length && err.message) parts.push(err.message);
  return parts.join(' ') || 'unknown error';
}

// Field names only (never values), so this never logs a donor's details.
// Shows where a Payment Page reference could be read from when a payment
// does not match RAZORPAY_DONATION_PAGE_IDS -- including other products
// sold on the same Razorpay account, which is expected and harmless.
function logUnmatched(eventName, payment, order) {
  const keys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).sort().join(',') : '-');
  console.info(
    `[donations] ${eventName || 'event'} ${payment?.id || '-'} matched no configured Payment Page ` +
      `(payment fields: ${keys(payment)}; payment notes: ${keys(payment?.notes)}; ` +
      `order fields: ${keys(order)}; order notes: ${keys(order?.notes)})`
  );
}

// Payment Page field labels are free text set in the Razorpay dashboard, so
// match keys loosely ("Full Name", "full_name", "PAN Number", "pan" …).
function pickNote(notes, patterns, exclude = []) {
  if (!notes || typeof notes !== 'object' || Array.isArray(notes)) return null;
  for (const [key, raw] of Object.entries(notes)) {
    const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (exclude.some((re) => re.test(k))) continue;
    if (patterns.some((re) => re.test(k))) {
      const v = String(raw ?? '').trim();
      if (v) return v;
    }
  }
  return null;
}

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function donorFromPayment(payment) {
  const notes = payment?.notes;
  const panRaw = pickNote(notes, [/^pan/, /pannumber/, /pancard/, /panno/]);
  const pan = panRaw && PAN_RE.test(panRaw.toUpperCase().replace(/\s/g, '')) ? panRaw.toUpperCase().replace(/\s/g, '') : null;
  return {
    name: pickNote(notes, [/name/], [/pan/, /company/, /org/]) || null,
    email: (payment?.email || pickNote(notes, [/email/]) || '').trim() || null,
    phone: (payment?.contact || pickNote(notes, [/phone/, /mobile/, /contact/, /whatsapp/]) || '').trim() || null,
    pan,
    address: pickNote(notes, [/address/]) || null,
  };
}
