import mongoose from 'mongoose';

// LLD Section 6 & 9.2: donations collection + state model.
// initiated -> order_created -> paid_verified
//         \-> failed \-> cancelled \-> verification_failed
//
// Week 4 Decision W4-4: `receipt_sent` is no longer a payment-status value —
// payment verification and receipt-email delivery are deliberately separate
// concerns. A donation that reaches `paid_verified` stays `paid_verified`
// forever, even if the receipt email later fails — email delivery must never
// be able to make a genuinely verified payment look unverified. Receipt
// delivery state lives entirely in the `receipt` sub-document below, tracked
// by receipt.service.js via an atomic conditional update (the idempotency
// claim point — see that file), independent of this status field.
const donationSchema = new mongoose.Schema(
  {
    donor: {
      name: String,
      email: String,
      phone: String, // digits incl. country code, e.g. 919876543210 -- for the WhatsApp receipt
      pan: String, // printed on the 80G receipt / needed for Form 10BD; optional
      address: String,
    },
    // 'checkout' = the site's own Razorpay Checkout (orders created by this
    // server). 'payment_page' = a hosted Razorpay Payment Page
    // (pages.razorpay.com links), recorded from the webhook because this
    // server never sees that order being created.
    source: { type: String, enum: ['checkout', 'payment_page'], default: 'checkout' },
    razorpayPaymentPageId: { type: String, default: null },
    fcra: { type: Boolean, default: false }, // foreign contribution -- receipt has no 80G line
    // Raw form fields a Payment Page collected (Razorpay sends them as payment notes).
    paymentNotes: { type: mongoose.Schema.Types.Mixed, default: null },
    paidAt: { type: Date, default: null },
    schemeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DonationScheme',
      required: function schemeRequired() {
        return this.source !== 'payment_page';
      },
    },
    schemeSlug: { type: String, required: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayPaymentId: { type: String, unique: true, sparse: true },
    status: {
      type: String,
      enum: ['initiated', 'order_created', 'paid_verified', 'receipt_sent', 'failed', 'cancelled', 'verification_failed'],
      default: 'initiated',
    },
    receipt: {
      status: { type: String, enum: ['pending', 'processing', 'sent', 'failed'], default: 'pending' },
      receiptNo: { type: String, default: null },
      claimedAt: { type: Date, default: null },
      sentAt: { type: Date, default: null },
      lastAttemptAt: { type: Date, default: null },
      failureReason: { type: String, default: null }, // sanitized message only — never an error object, never credentials
      // Per-channel delivery, so a retry after a partial failure only re-sends
      // the channel that failed (the donor never gets the same email twice).
      // `receipt.status` above stays the overall claim/summary.
      email: {
        status: { type: String, enum: ['pending', 'sent', 'failed', 'skipped'], default: 'pending' },
        sentAt: { type: Date, default: null },
        failureReason: { type: String, default: null },
      },
      whatsapp: {
        status: { type: String, enum: ['pending', 'sent', 'failed', 'skipped'], default: 'pending' },
        sentAt: { type: Date, default: null },
        messageId: { type: String, default: null },
        failureReason: { type: String, default: null },
      },
    },
  },
  { timestamps: true }
);

// Non-unique read indexes (DASH-001), each matched to an actual query:
// - status + paidAt: verified-payment totals and time windows (Finance
//   dashboard, Finance transaction lists filtered by status and paid date);
// - status + createdAt: status-filtered transaction lists, newest first
//   (existing admin list and the Finance list);
// - createdAt: unfiltered transaction lists, newest first.
// All-time totals over every verified payment still read each matching
// donation (the index narrows, it does not avoid, that work).
donationSchema.index({ status: 1, paidAt: -1 });
donationSchema.index({ status: 1, createdAt: -1 });
donationSchema.index({ createdAt: -1 });

export const DonationModel = mongoose.model('Donation', donationSchema);
