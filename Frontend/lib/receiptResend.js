// Finance receipt resend (display rules only; the server decides).
// POST /admin/donations/:id/resend-receipt retries the delivery of an
// undelivered receipt for a verified payment. The server also enforces a
// cooldown after each attempt and a per-user rate limit.

export const RECEIPT_RESEND_PERMISSION = 'receipts:resend';

// A verified payment whose receipt has not been delivered and is not being sent.
export function canRetryReceiptDelivery(donation) {
  const status = donation?.receipt?.status ?? 'pending';
  return donation?.status === 'paid_verified' && (status === 'pending' || status === 'failed');
}

// A short summary of a resend result, using delivery statuses only.
export function resendOutcomeMessage(result) {
  if (!result?.attempted) return 'The receipt was not sent.';
  const channels = result.channels || {};
  const parts = [['Email', channels.email], ['WhatsApp', channels.whatsapp]].filter(([, s]) => s).map(([label, s]) => `${label}: ${s}`);
  const head = result.sent ? 'Receipt delivered.' : 'Receipt delivery attempted, but not every channel succeeded.';
  return parts.length ? `${head} ${parts.join(' · ')}.` : head;
}
