import { DonationModel } from './donation.model.js';
import { DonationSchemeModel } from './donationScheme.model.js';
import { nextReceiptNo } from './receiptCounter.model.js';
import { formatAmount } from './receiptPdf.js';
import { issueReceiptArtifact } from './receiptArtifact.service.js';
import { sendMail } from '../../services/mailer.js';
import { sendDonationReceiptWhatsApp, normalizeWhatsAppNumber } from '../../services/whatsapp.js';
import { env } from '../../config/env.js';
import { recordAudit } from '../audit/audit.service.js';
import { escapeHtml } from '../../utils/htmlEscape.js';

// `donorName` and `currency` are both user-submitted at checkout
// (createDonationOrder passes req.body.donor and req.body.currency straight
// through, with no format validation) and must be escaped before becoming
// part of this HTML email. `amount` is a validated Number (schema + a
// Number.isFinite check at the API boundary) and can't carry markup;
// `schemeSlug` here is the matched DonationScheme's own `slug` (admin-
// managed content, resolved server-side -- not the raw, unvalidated
// `req.body.schemeSlug` used only as a lookup key), so it isn't user-
// controlled in the same sense and is left as-is, consistent with how
// scheme fields are already treated as trusted elsewhere (publicSchemeShape.js).
// `receiptNo` is server-generated. `purpose` (optional) is the matched
// scheme's admin-managed display name, escaped anyway since Payment Page
// donations fall back to a fixed label. Exported (and the exact function
// sendDonationReceiptIfNeeded calls) so tests exercise this real code path.
export function buildReceiptEmailHtml({ donorName, currency, amount, schemeSlug, receiptNo, purpose, hasAttachment = false }) {
  const forWhat = purpose ? escapeHtml(purpose) : schemeSlug;
  return `<p>Namaste ${escapeHtml(donorName || '')},</p>
             <p>Thank you for your donation of ${escapeHtml(currency)} ${amount} to ${forWhat}.</p>
             <p>Receipt number: <strong>${receiptNo}</strong></p>${
               hasAttachment ? '\n             <p>Your receipt is attached to this email as a PDF.</p>' : ''
             }
             <p>With gratitude,<br/>${escapeHtml(env.org.name)}</p>`;
}

// Week 4 Decision W4-4. `verifyDonation` (browser path), `razorpayWebhook`
// (server path -- site checkout AND hosted Payment Pages) and the admin
// "Resend receipt" action all call this after a donation reaches
// `paid_verified` -- this function, not any caller, is the idempotency
// boundary. The atomic conditional update below is the single claim point:
// it only succeeds if `receipt.status` is currently pending/failed/absent,
// so a second near-simultaneous caller (webhook firing moments after the
// browser's /verify, or vice versa -- the specific race this exists for)
// finds no matching document and does nothing. Because `failed` is an
// allowed prior state to claim from, a previously-failed attempt can be
// retried later without ever touching the payment's own `status` field.
//
// Delivery is tracked per channel (receipt.email / receipt.whatsapp): a
// retry after a partial failure skips any channel already `sent`, so the
// donor never receives a duplicate. A channel with no address on file is
// `skipped`; the overall receipt is `sent` only when at least one channel
// delivered and none failed.
export async function sendDonationReceiptIfNeeded(donationId) {
  const now = new Date();
  const claimed = await DonationModel.findOneAndUpdate(
    {
      _id: donationId,
      status: 'paid_verified',
      $or: [{ receipt: { $exists: false } }, { 'receipt.status': { $in: ['pending', 'failed'] } }],
    },
    { $set: { 'receipt.status': 'processing', 'receipt.claimedAt': now, 'receipt.lastAttemptAt': now } },
    { new: true }
  );

  if (!claimed) return { attempted: false }; // not verified yet, or another caller already claimed/sent it

  // `sendMail` and `sendDonationReceiptWhatsApp` deliberately never throw --
  // "not configured" and a real transport failure both come back as a normal
  // `{sent, reason}` value, checked explicitly below (try/catch alone would
  // silently treat "SMTP not configured, logged instead of sending" as a
  // success). The try/catch only exists for a genuinely unexpected throw.
  try {
    if (!claimed.donor?.email && !normalizeWhatsAppNumber(claimed.donor?.phone)) {
      await markFailed(donationId, 'No donor email or phone number on file for this donation.');
      return { attempted: true, sent: false };
    }

    // Sequential per financial year (the 80G receipt series), assigned once
    // and kept across retries so a resend carries the same number.
    let receiptNo = claimed.receipt?.receiptNo;
    if (!receiptNo) {
      receiptNo = await nextReceiptNo({ prefix: env.org.receiptPrefix, date: claimed.paidAt || now });
      await DonationModel.updateOne({ _id: donationId }, { $set: { 'receipt.receiptNo': receiptNo } });
      claimed.receipt.receiptNo = receiptNo;
    }

    // FIN-001: the receipt is issued ONCE as an immutable artifact (exact PDF
    // + snapshot of every printed value). Every send -- including retries --
    // uses that same artifact, so later changes to organisation details,
    // scheme names or the donation record never change an issued receipt.
    const artifact = await issueReceiptArtifact(claimed, { purpose: await purposeOf(claimed) });
    const pdfBuffer = artifact.pdf;
    const purpose = artifact.snapshot.purpose;
    const filename = `Donation-Receipt-${receiptNo.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
    const results = {};

    // --- Email ---
    if (claimed.receipt?.email?.status === 'sent') {
      results.email = 'sent';
    } else if (!claimed.donor?.email) {
      results.email = await setChannel(donationId, 'email', 'skipped', 'No donor email on file.');
    } else {
      const mail = await sendMail({
        to: claimed.donor.email,
        subject: `Thank you for your donation — Receipt ${receiptNo}`,
        html: buildReceiptEmailHtml({
          donorName: claimed.donor.name,
          currency: claimed.currency,
          amount: claimed.amount,
          schemeSlug: claimed.schemeSlug,
          receiptNo,
          purpose,
          hasAttachment: true,
        }),
        attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
      });
      results.email = mail.sent
        ? await setChannel(donationId, 'email', 'sent')
        : await setChannel(donationId, 'email', 'failed', mail.reason || 'Send did not report success.');
    }

    // --- WhatsApp ---
    const phone = normalizeWhatsAppNumber(claimed.donor?.phone);
    if (claimed.receipt?.whatsapp?.status === 'sent') {
      results.whatsapp = 'sent';
    } else if (!phone) {
      results.whatsapp = await setChannel(donationId, 'whatsapp', 'skipped', 'No valid donor phone number on file.');
    } else {
      const wa = await sendDonationReceiptWhatsApp({
        to: phone,
        donorName: (claimed.donor?.name || '').trim() || 'Donor',
        amountText: formatAmount(claimed.amount, claimed.currency || 'INR'),
        receiptNo,
        pdfBuffer,
        filename,
      });
      results.whatsapp = wa.sent
        ? await setChannel(donationId, 'whatsapp', 'sent', null, wa.messageId)
        : await setChannel(donationId, 'whatsapp', 'failed', wa.reason || 'Send did not report success.');
    }

    const statuses = Object.values(results);
    if (statuses.includes('sent') && !statuses.includes('failed')) {
      await DonationModel.updateOne(
        { _id: donationId },
        { $set: { 'receipt.status': 'sent', 'receipt.sentAt': new Date(), 'receipt.failureReason': null } }
      );
      await recordAudit({ action: 'donations.receipt_sent', targetType: 'Donation', targetId: donationId, details: { receiptNo, ...results } });
      return { attempted: true, sent: true, channels: results };
    }

    const failed = Object.keys(results).filter((k) => results[k] === 'failed');
    await markFailed(donationId, `Not delivered on: ${failed.join(', ')}`, results);
    return { attempted: true, sent: false, channels: results };
  } catch (err) {
    // Defense in depth for a truly unexpected throw -- still never touches
    // the payment's `status`, only `receipt.*`.
    await markFailed(donationId, sanitizeFailureReason(err));
    return { attempted: true, sent: false };
  }
}

async function setChannel(donationId, channel, status, reason = null, messageId = undefined) {
  const set = {
    [`receipt.${channel}.status`]: status,
    [`receipt.${channel}.failureReason`]: reason ? sanitizeFailureReason(new Error(reason)) : null,
  };
  if (status === 'sent') set[`receipt.${channel}.sentAt`] = new Date();
  if (messageId !== undefined) set[`receipt.${channel}.messageId`] = messageId;
  await DonationModel.updateOne({ _id: donationId }, { $set: set });
  return status;
}

// Exported (read-only) so an issued receipt can be re-rendered for an
// authorised download with the same purpose line.
export async function purposeOf(donation) {
  if (donation.schemeId) {
    const scheme = await DonationSchemeModel.findById(donation.schemeId).select('name').lean();
    if (scheme?.name) return scheme.name;
  }
  if (donation.fcra || (donation.currency && donation.currency !== 'INR')) return 'Donation (FCRA)';
  return 'Donation';
}

async function markFailed(donationId, reason, channels = null) {
  const sanitized = typeof reason === 'string' ? reason : sanitizeFailureReason(new Error(String(reason)));
  await DonationModel.updateOne({ _id: donationId }, { $set: { 'receipt.status': 'failed', 'receipt.failureReason': sanitized } });
  await recordAudit({ action: 'donations.receipt_failed', targetType: 'Donation', targetId: donationId, details: { reason: sanitized, ...(channels || {}) } });
}

// Only the error message, never the error object or any transport config --
// a send failure message never contains SMTP credentials or the WhatsApp
// access token (whatsapp.js only ever returns Meta's error message).
function sanitizeFailureReason(err) {
  const message = String(err?.message || 'Unknown error');
  return message.length > 300 ? `${message.slice(0, 300)}…` : message;
}
