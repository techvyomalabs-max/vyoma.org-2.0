import { DonationModel } from './donation.model.js';

// Donation status contract shared by Finance views, totals, exports and the
// Finance dashboard. The statuses themselves are the existing model enum;
// nothing here adds or changes a status.
export const DONATION_STATUSES = Object.freeze([...DonationModel.schema.path('status').enumValues]);

// The only statuses that represent a VERIFIED successful payment (the same
// set the public donation flow treats as paid). Every other status --
// initiated, order_created, failed, cancelled, verification_failed -- is
// never counted as a successful donation.
export const VERIFIED_PAYMENT_STATUSES = Object.freeze(['paid_verified', 'receipt_sent']);

export function isVerifiedPayment(donation) {
  return VERIFIED_PAYMENT_STATUSES.includes(donation?.status);
}
