import mongoose from 'mongoose';
import { DonationModel } from './donation.model.js';
import { sendDonationReceiptIfNeeded } from './receipt.service.js';
import { resendReceiptAdmin } from './donations.admin.controller.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import { departmentOf } from '../auth/departmentScopes.js';
import { makeRateLimiter } from '../../middleware/rateLimit.js';

// POST /api/v1/admin/donations/:id/resend-receipt
//
// Core administrators (donations:write or '*') keep the existing handler
// unchanged (donations.admin.controller.js resendReceiptAdmin). The Finance
// department role may retry the delivery of a verified payment's receipt
// with receipts:resend, through the same receipt service:
//   - eligibility: a verified payment ('paid_verified') whose receipt has not
//     been delivered and is not being sent right now (the service also claims
//     the receipt atomically, so two requests never both send);
//   - a per-donation cooldown after the last delivery attempt, plus a
//     per-user rate limit, so a donor is never messaged repeatedly;
//   - audited ('donations.receipt_resend', via 'finance') with delivery
//     statuses only;
//   - the response carries delivery statuses only: no donor contact details,
//     provider message ids or failure texts.
// Re-sending a receipt that was already delivered is not offered (as for
// core administrators). Every other role is refused.

export const RECEIPT_RESEND_PERMISSION = 'receipts:resend';
export const RESEND_COOLDOWN_MS = 10 * 60 * 1000;

const financeResendLimiter = makeRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `receipt-resend:${req.user?.id ?? 'anonymous'}`,
});

export function receiptResendAccessFor(user) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const department = departmentOf(user?.roleKey);
  if (department) return department === 'finance' && permissions.includes(RECEIPT_RESEND_PERMISSION) ? 'finance' : 'denied';
  return permissions.includes('*') || permissions.includes('donations:write') ? 'core' : 'denied';
}

export function dispatchReceiptResend(req, res, next) {
  const access = receiptResendAccessFor(req.user);
  if (access === 'core') return resendReceiptAdmin(req, res, next);
  if (access === 'finance') {
    return financeResendLimiter(req, res, (err) => (err ? next(err) : resendReceiptForFinance(req, res, next)));
  }
  return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
}

const deliveryView = (receipt = {}) => ({
  status: receipt.status ?? 'pending',
  receiptNo: receipt.receiptNo ?? null,
  sentAt: receipt.sentAt ?? null,
  email: receipt.email?.status ?? null,
  whatsapp: receipt.whatsapp?.status ?? null,
});

export async function resendReceiptForFinance(req, res, next, { now = () => Date.now() } = {}) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid donation id format.');
    }
    const doc = await DonationModel.findById(req.params.id).select('status receipt.status receipt.lastAttemptAt').lean();
    if (!doc) throw new ApiError(404, 'DONATION_NOT_FOUND', 'Donation not found.');
    if (doc.status === 'receipt_sent' || doc.receipt?.status === 'sent') {
      throw new ApiError(409, 'ALREADY_SENT', 'The receipt has already been delivered.');
    }
    if (doc.status !== 'paid_verified') {
      throw new ApiError(409, 'NOT_PAID', 'Receipts are only sent for verified payments.');
    }
    if (doc.receipt?.status === 'processing') {
      throw new ApiError(409, 'IN_PROGRESS', 'A receipt send is already in progress.');
    }
    const lastAttempt = doc.receipt?.lastAttemptAt ? new Date(doc.receipt.lastAttemptAt).getTime() : null;
    if (lastAttempt && now() - lastAttempt < RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - (now() - lastAttempt)) / 1000);
      throw new ApiError(429, 'RESEND_TOO_SOON', 'This receipt was attempted recently. Please wait before trying again.', { retryAfterSeconds });
    }

    const result = await sendDonationReceiptIfNeeded(doc._id);
    if (!result.attempted) {
      throw new ApiError(409, 'IN_PROGRESS', 'The receipt could not be claimed for sending; it may have just been sent. Refresh and check its status.');
    }
    const outcome = { attempted: true, sent: Boolean(result.sent), channels: result.channels ?? {} };
    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'donations.receipt_resend',
      targetType: 'Donation',
      targetId: doc._id,
      details: { via: 'finance', ...outcome },
      req,
    });
    const updated = await DonationModel.findById(doc._id).select('receipt.status receipt.receiptNo receipt.sentAt receipt.email.status receipt.whatsapp.status').lean();
    return sendSuccess(res, { result: outcome, receipt: deliveryView(updated?.receipt) });
  } catch (err) {
    return next(err);
  }
}
