import mongoose from 'mongoose';
import { DonationModel } from './donation.model.js';
import { DonationSchemeModel } from './donationScheme.model.js';
import { DONATION_STATUSES, VERIFIED_PAYMENT_STATUSES, isVerifiedPayment } from './donationStatuses.js';
import { findReceiptArtifact, donationsWithStoredReceipts, ReceiptIntegrityError } from './receiptArtifact.service.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { recordAudit } from '../audit/audit.service.js';
import { departmentOf } from '../auth/departmentScopes.js';

// Finance access to donation transactions.
//
// Routing (donations.admin.routes.js): core administrators keep the existing
// handlers unchanged; the Finance department role is sent here; every other
// department role is refused. The Finance department's transaction scope is
// the whole donations module (it is the only department that owns donation
// data), but its VIEW is restricted:
//   - read-only: no refund, status change, receipt regeneration or resend,
//     notification or scheme change exists here;
//   - donor data is minimised: name and email; phone and PAN are masked to
//     their last 4 characters; address, payment notes, gateway payment-page
//     ids and failure reasons are never returned;
//   - no gateway credential or secret is stored on a donation, and nothing
//     here reads configuration secrets.
//
// Receipt downloads (FIN-001): receipts issued since immutable receipt
// storage exists keep their EXACT original PDF and a snapshot of every
// printed value (receiptArtifact.service.js); the download returns those
// stored bytes after authorisation, scope and integrity checks. Receipts
// issued before that have no stored original: re-rendering would print the
// CURRENT organisation details and scheme name, so those downloads are
// refused with RECEIPT_ORIGINAL_NOT_STORED -- never regenerated or
// backfilled. Nothing here assigns a receipt number, sends anything or
// writes to a donation.

export const FINANCE_ROLE = 'finance_admin';
const NOT_FOUND = () => new ApiError(404, 'DONATION_NOT_FOUND', 'Donation not found.');
const LIST_QUERY_PARAMS = Object.freeze(['page', 'limit', 'status', 'currency', 'schemeSlug', 'dateFrom', 'dateTo', 'paidFrom', 'paidTo', 'verified']);
const TOTALS_QUERY_PARAMS = Object.freeze(['currency', 'schemeSlug', 'paidFrom', 'paidTo']);
const CURRENCY_RE = /^[A-Z]{3}$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_LIMIT = 100;

// --- Access ----------------------------------------------------------------------------------------

// 'core' -> existing handler; 'finance' -> this file; 'denied' -> 403.
export function donationsAccessFor(user, permission) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const department = departmentOf(user?.roleKey);
  if (department) return department === 'finance' && permissions.includes(permission) ? 'finance' : 'denied';
  return permissions.includes('*') || permissions.includes(permission) ? 'core' : 'denied';
}

export function dispatchDonations(permission, coreHandler, financeHandler) {
  return (req, res, next) => {
    const access = donationsAccessFor(req.user, permission);
    if (access === 'core' && coreHandler) return coreHandler(req, res, next);
    if (access === 'finance' || (access === 'core' && !coreHandler)) return financeHandler(req, res, next);
    return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
  };
}

function refuseUnexpected(query, allowed) {
  const unexpected = Object.keys(query || {}).filter((key) => !allowed.includes(key)).sort();
  if (unexpected.length) {
    throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.join(', ')}.`, { unexpectedParameters: unexpected });
  }
}

function parseDate(query, key) {
  const raw = expectScalarQueryParam(query[key], key);
  if (raw === undefined || raw === '') return undefined;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) throw new ApiError(422, 'VALIDATION_ERROR', `${key} is not a valid date.`);
  return date;
}

function dateRange(query, fromKey, toKey) {
  const from = parseDate(query, fromKey);
  const to = parseDate(query, toKey);
  if (from && to && from > to) throw new ApiError(422, 'VALIDATION_ERROR', `${fromKey} must not be after ${toKey}.`);
  if (!from && !to) return undefined;
  return { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
}

// Shared by the Finance list, totals and donation export: every value is
// validated against a fixed contract; nothing is passed through.
export function buildFinanceDonationFilter(query, { allowStatus = true } = {}) {
  const filter = {};
  if (allowStatus) {
    const status = expectScalarQueryParam(query.status, 'status');
    const verified = expectScalarQueryParam(query.verified, 'verified');
    if (status) {
      if (!DONATION_STATUSES.includes(status)) throw new ApiError(422, 'VALIDATION_ERROR', `status must be one of: ${DONATION_STATUSES.join(', ')}.`);
      filter.status = status;
    }
    if (verified !== undefined && verified !== '') {
      if (verified !== 'true' && verified !== 'false') throw new ApiError(422, 'VALIDATION_ERROR', 'verified must be true or false.');
      const statuses = verified === 'true' ? VERIFIED_PAYMENT_STATUSES : DONATION_STATUSES.filter((s) => !VERIFIED_PAYMENT_STATUSES.includes(s));
      if (filter.status && !statuses.includes(filter.status)) filter.status = { $in: [] };
      else if (!filter.status) filter.status = { $in: [...statuses] };
    }
  }
  const currency = expectScalarQueryParam(query.currency, 'currency');
  if (currency) {
    if (!CURRENCY_RE.test(currency)) throw new ApiError(422, 'VALIDATION_ERROR', 'currency must be a 3-letter uppercase code.');
    filter.currency = currency;
  }
  const schemeSlug = expectScalarQueryParam(query.schemeSlug, 'schemeSlug');
  if (schemeSlug) {
    if (!SLUG_RE.test(schemeSlug) || schemeSlug.length > 100) throw new ApiError(422, 'VALIDATION_ERROR', 'schemeSlug is not a valid scheme slug.');
    filter.schemeSlug = schemeSlug;
  }
  const created = dateRange(query, 'dateFrom', 'dateTo');
  if (created) filter.createdAt = created;
  const paid = dateRange(query, 'paidFrom', 'paidTo');
  if (paid) filter.paidAt = paid;
  return filter;
}

// --- Views -----------------------------------------------------------------------------------------

const mask = (value) => (typeof value === 'string' && value.length > 4 ? `${'•'.repeat(Math.min(8, value.length - 4))}${value.slice(-4)}` : value ? '••••' : null);

function receiptView(donation, stored = false) {
  const receipt = donation.receipt || {};
  return {
    status: receipt.status ?? 'pending',
    receiptNo: receipt.receiptNo ?? null,
    sentAt: receipt.sentAt ?? null,
    // A receipt was issued once a number was assigned for a verified payment.
    issued: isVerifiedPayment(donation) && Boolean(receipt.receiptNo),
    // FIN-001: true only when the exact original was stored at issuance.
    copyDownloadable: Boolean(stored),
  };
}

export function financeListView(donation, stored = false) {
  return {
    _id: donation._id,
    createdAt: donation.createdAt,
    paidAt: donation.paidAt ?? null,
    status: donation.status,
    verified: isVerifiedPayment(donation),
    amount: donation.amount,
    currency: donation.currency || 'INR',
    schemeSlug: donation.schemeSlug,
    source: donation.source,
    fcra: Boolean(donation.fcra),
    donorName: donation.donor?.name ?? null,
    receipt: receiptView(donation, stored),
  };
}

export function financeDetailView(donation, stored = false) {
  const receipt = donation.receipt || {};
  return {
    ...financeListView(donation, stored),
    donor: {
      name: donation.donor?.name ?? null,
      email: donation.donor?.email ?? null,
      phone: mask(donation.donor?.phone),
      pan: mask(donation.donor?.pan),
    },
    payment: {
      orderId: donation.razorpayOrderId ?? null,
      paymentId: donation.razorpayPaymentId ?? null,
    },
    receipt: {
      ...receiptView(donation, stored),
      email: receipt.email?.status ?? null,
      whatsapp: receipt.whatsapp?.status ?? null,
    },
    updatedAt: donation.updatedAt,
  };
}

// Fields read for Finance views (never the whole document).
const FINANCE_PROJECTION = Object.freeze({
  createdAt: 1, updatedAt: 1, paidAt: 1, status: 1, amount: 1, currency: 1, schemeSlug: 1, source: 1, fcra: 1,
  'donor.name': 1, 'donor.email': 1, 'donor.phone': 1, 'donor.pan': 1,
  razorpayOrderId: 1, razorpayPaymentId: 1,
  'receipt.status': 1, 'receipt.receiptNo': 1, 'receipt.sentAt': 1, 'receipt.email.status': 1, 'receipt.whatsapp.status': 1,
});

function parseDonationId(id) {
  if (typeof id !== 'string' || !/^[0-9a-fA-F]{24}$/.test(id)) return null;
  return new mongoose.Types.ObjectId(id);
}

// --- Handlers --------------------------------------------------------------------------------------

// GET /api/v1/admin/donations (Finance)
export async function listDonationsForFinance(req, res, next) {
  try {
    refuseUnexpected(req.query, LIST_QUERY_PARAMS);
    const page = Math.max(1, Math.trunc(Number(expectScalarQueryParam(req.query.page, 'page'))) || 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, Math.trunc(Number(expectScalarQueryParam(req.query.limit, 'limit'))) || 50));
    const filter = buildFinanceDonationFilter(req.query);
    const [items, total] = await Promise.all([
      DonationModel.find(filter, FINANCE_PROJECTION).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      DonationModel.countDocuments(filter),
    ]);
    const stored = await donationsWithStoredReceipts(items.map((d) => d._id));
    return sendSuccess(res, items.map((d) => financeListView(d, stored.has(String(d._id)))), { meta: { page, limit, total } });
  } catch (err) {
    return next(err);
  }
}

// GET /api/v1/admin/donations/:id (Finance)
export async function getDonationForFinance(req, res, next) {
  try {
    const _id = parseDonationId(req.params.id);
    if (!_id) throw NOT_FOUND();
    const doc = await DonationModel.findOne({ _id }, FINANCE_PROJECTION).lean();
    if (!doc) throw NOT_FOUND();
    const stored = await donationsWithStoredReceipts([doc._id]);
    return sendSuccess(res, financeDetailView(doc, stored.has(String(doc._id))));
  } catch (err) {
    return next(err);
  }
}

// GET /api/v1/admin/donations/schemes (Finance): identification fields only.
export async function listSchemesForFinance(req, res, next) {
  try {
    const schemes = await DonationSchemeModel.find({}, { slug: 1, name: 1, status: 1, displayOrder: 1 }).sort({ displayOrder: 1, slug: 1 }).limit(500).lean();
    return sendSuccess(res, schemes.map(({ slug, name, status }) => ({ slug, name, status })));
  } catch (err) {
    return next(err);
  }
}

// GET /api/v1/admin/donations/totals -- verified successful donations only,
// one total per currency (never converted or combined). Core and Finance.
export async function verifiedDonationTotals(req, res, next) {
  try {
    refuseUnexpected(req.query, TOTALS_QUERY_PARAMS);
    const filter = { ...buildFinanceDonationFilter(req.query, { allowStatus: false }), status: { $in: [...VERIFIED_PAYMENT_STATUSES] } };
    const rows = await DonationModel.aggregate([
      { $match: filter },
      { $group: { _id: { $ifNull: ['$currency', 'INR'] }, amount: { $sum: '$amount' }, donations: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $limit: 50 },
    ]).option({ maxTimeMS: 5000 });
    return sendSuccess(res, {
      statuses: [...VERIFIED_PAYMENT_STATUSES],
      byCurrency: rows.map((row) => ({ currency: row._id, amount: row.amount, donations: row.donations })),
    });
  } catch (err) {
    return next(err);
  }
}

// GET /api/v1/admin/donations/:id/receipt -- the issued receipt as a PDF.
// Requires receipts:download (Finance department role, or Super Admin).
export async function downloadReceipt(req, res, next) {
  try {
    const _id = parseDonationId(req.params.id);
    if (!_id) throw NOT_FOUND();
    const donation = await DonationModel.findOne({ _id }).lean();
    if (!donation) throw NOT_FOUND();
    if (!isVerifiedPayment(donation)) throw new ApiError(409, 'RECEIPT_NOT_AVAILABLE', 'Receipts exist only for verified payments.');
    const receiptNo = donation.receipt?.receiptNo;
    if (!receiptNo) throw new ApiError(409, 'RECEIPT_NOT_AVAILABLE', 'No receipt has been issued for this donation yet.');
    let artifact;
    try {
      artifact = await findReceiptArtifact(donation._id, { donation });
    } catch (err) {
      if (err instanceof ReceiptIntegrityError) throw new ApiError(409, 'RECEIPT_INTEGRITY_FAILED', 'The stored receipt could not be verified and was not returned.');
      throw err;
    }
    if (!artifact) {
      throw new ApiError(
        409,
        'RECEIPT_ORIGINAL_NOT_STORED',
        'The original receipt was not stored, so an exact copy cannot be produced. Receipts issued before receipt storage was introduced cannot be downloaded.'
      );
    }
    const { pdf } = artifact;
    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'donations.receipt_downloaded',
      targetType: 'Donation',
      targetId: donation._id,
      details: { receiptNo, templateVersion: artifact.templateVersion },
      req,
    });
    const filename = `Donation-Receipt-${receiptNo.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.status(200).send(pdf);
  } catch (err) {
    return next(err);
  }
}
