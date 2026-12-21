import { Router } from 'express';
import { once } from 'node:events';
import { FormSubmissionModel } from '../forms/formSubmission.model.js';
import { DonationModel } from '../donations/donation.model.js';
import { buildCategoryFilter } from '../forms/formCategoryFilter.js';
import { buildFormScopeFilter, departmentOf } from '../auth/departmentScopes.js';
import { buildFinanceDonationFilter } from '../donations/donations.finance.controller.js';
import { isVerifiedPayment } from '../donations/donationStatuses.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { ApiError } from '../../utils/apiResponse.js';
import { csvRow } from '../../utils/csv.js';
import { recordAudit } from '../audit/audit.service.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { optedOutSuppressionStages } from '../newsletter/newsletterSubscribers.js';

// Scoped CSV exports of department data.
//
// Every export:
//   - needs its own export permission (all PROPOSED, not active for any
//     department role) and, for a department role, the dataset must belong
//     to the role's own department (Super Admin may export any dataset);
//   - applies the department scope inside the database query, through the
//     same scope builders the list/detail endpoints use, computed for the
//     dataset's department -- so the rows are identical whoever exports;
//   - requires a bounded date range (at most MAX_RANGE_DAYS) and refuses a
//     result over MAX_ROWS rather than truncating it silently;
//   - streams rows from a database cursor (constant memory);
//   - writes only the dataset's approved fields, CSV-escaped and protected
//     against formula injection (utils/csv.js);
//   - is audited with dataset, range, filters and row count -- never any
//     exported personal data. The 'exports.generated' entry is recorded
//     BEFORE any data is sent; if it cannot be recorded the export is
//     refused (fail closed). A best-effort 'exports.completed' entry then
//     records how many rows were actually written.
//
// Newsletter sign-ups: the original submissions are exported read-only, but
// every address that has opted out (NewsletterSubscriberStatus, matched on
// the same normalised email identity as subscriber management) is
// suppressed -- including sign-ups made after the opt-out. The row limit
// counts only the rows left after suppression; the audit records the
// suppressed count only.

export const MAX_ROWS = 5000;
export const MAX_RANGE_DAYS = 366;
const BATCH_SIZE = 500;
const QUERY_TIME_LIMIT_MS = 10000;
const DAY_MS = 24 * 60 * 60 * 1000;

const ROLE_OF_DEPARTMENT = Object.freeze({ finance: 'finance_admin', marketing: 'marketing_admin', hr: 'hr_admin', blog: 'blog_editor' });

const textOf = (value) => (typeof value === 'string' ? value : null);
const ENQUIRY_COLUMNS = Object.freeze([
  ['id', (row) => String(row._id)],
  ['submittedAt', (row) => row.submittedAt],
  ['category', (row, part) => part.label],
  ['status', (row) => row.status],
  ['name', (row) => textOf(row.values?.name)],
  ['email', (row) => textOf(row.values?.email)],
  ['mobile', (row) => textOf(row.values?.mobile)],
  ['organization', (row) => textOf(row.values?.organization)],
  ['subject', (row) => textOf(row.values?.subject) ?? textOf(row.values?.reason)],
  ['message', (row) => textOf(row.values?.message)],
]);
const NEWSLETTER_COLUMNS = Object.freeze([
  ['id', (row) => String(row._id)],
  ['submittedAt', (row) => row.submittedAt],
  ['status', (row) => row.status],
  ['email', (row) => textOf(row.values?.email)],
  ['name', (row) => textOf(row.values?.name)],
]);
// Never exported: consent records, source URLs, internal notes and the
// staff member who handled the submission.
const FORM_PROJECTION = Object.freeze({
  submittedAt: 1, status: 1,
  'values.name': 1, 'values.email': 1, 'values.mobile': 1, 'values.organization': 1, 'values.subject': 1, 'values.reason': 1, 'values.message': 1,
});

const category = (key) => ({ label: key, clause: { formKey: 'contact', ...buildCategoryFilter(key) } });

export const FORM_EXPORT_DATASETS = Object.freeze({
  'finance-enquiries': { department: 'finance', permission: 'forms:finance:export', parts: [category('corpus-fund'), category('donation-enquiry')], columns: ENQUIRY_COLUMNS },
  'marketing-enquiries': {
    department: 'marketing',
    permission: 'forms:marketing:export',
    parts: [category('press-media'), category('testimonial-submission'), category('institutional-partnership')],
    columns: ENQUIRY_COLUMNS,
  },
  'newsletter-signups': {
    department: 'marketing',
    permission: 'forms:marketing:export',
    parts: [{ label: 'newsletter-signup', clause: { formKey: 'newsletter' }, suppressOptedOutEmail: '$values.email' }],
    columns: NEWSLETTER_COLUMNS,
  },
  'career-applications': { department: 'hr', permission: 'forms:hr:export', parts: [category('careers')], columns: ENQUIRY_COLUMNS },
  'internship-applications': { department: 'hr', permission: 'forms:hr:export', parts: [category('internships')], columns: ENQUIRY_COLUMNS },
  'volunteer-enquiries': { department: 'hr', permission: 'forms:hr:export', parts: [category('volunteering')], columns: ENQUIRY_COLUMNS },
});

const DONATION_COLUMNS = Object.freeze([
  ['id', (row) => String(row._id)],
  ['createdAt', (row) => row.createdAt],
  ['paidAt', (row) => row.paidAt ?? null],
  ['status', (row) => row.status],
  ['verifiedPayment', (row) => isVerifiedPayment(row)],
  ['amount', (row) => row.amount],
  ['currency', (row) => row.currency || 'INR'],
  ['schemeSlug', (row) => row.schemeSlug],
  ['source', (row) => row.source],
  ['fcra', (row) => Boolean(row.fcra)],
  ['donorName', (row) => textOf(row.donor?.name)],
  ['donorEmail', (row) => textOf(row.donor?.email)],
  ['receiptNo', (row) => row.receipt?.receiptNo ?? null],
  ['receiptStatus', (row) => row.receipt?.status ?? null],
  ['paymentId', (row) => row.razorpayPaymentId ?? null],
]);
// Never exported: phone, PAN, address, payment notes, failure reasons.
const DONATION_PROJECTION = Object.freeze({
  createdAt: 1, paidAt: 1, status: 1, amount: 1, currency: 1, schemeSlug: 1, source: 1, fcra: 1,
  'donor.name': 1, 'donor.email': 1, 'receipt.receiptNo': 1, 'receipt.status': 1, razorpayPaymentId: 1,
});
export const DONATION_EXPORT = Object.freeze({ department: 'finance', permission: 'donations:export', columns: DONATION_COLUMNS });

// --- Access and bounds ------------------------------------------------------------------------------

export function exportAccessAllowed(user, dataset) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  if (!permissions.includes('*') && !permissions.includes(dataset.permission)) return false;
  const ownDepartment = departmentOf(user?.roleKey);
  return !ownDepartment || ownDepartment === dataset.department;
}

function requiredDate(query, key) {
  const raw = expectScalarQueryParam(query[key], key);
  if (!raw) throw new ApiError(422, 'VALIDATION_ERROR', `${key} is required for exports.`);
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) throw new ApiError(422, 'VALIDATION_ERROR', `${key} is not a valid date.`);
  return date;
}

export function boundedRange(query) {
  const from = requiredDate(query, 'dateFrom');
  const to = requiredDate(query, 'dateTo');
  if (from > to) throw new ApiError(422, 'VALIDATION_ERROR', 'dateFrom must not be after dateTo.');
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    throw new ApiError(422, 'VALIDATION_ERROR', `The export range may cover at most ${MAX_RANGE_DAYS} days.`);
  }
  return { from, to };
}

function refuseUnexpected(query, allowed) {
  const unexpected = Object.keys(query || {}).filter((key) => !allowed.includes(key)).sort();
  if (unexpected.length) {
    throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.join(', ')}.`, { unexpectedParameters: unexpected });
  }
}

// --- Streaming -------------------------------------------------------------------------------------

async function write(res, chunk) {
  if (!res.write(chunk)) await once(res, 'drain');
}

function startCsv(res, filename, columns) {
  res.status(200).set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.write('﻿');
  res.write(csvRow(columns.map(([name]) => name)));
}

async function streamRows(res, cursor, columns, part, remaining) {
  let written = 0;
  for await (const row of cursor) {
    if (written >= remaining || res.destroyed) break;
    // eslint-disable-next-line no-await-in-loop
    await write(res, csvRow(columns.map(([, value]) => value(row, part))));
    written += 1;
  }
  await cursor.close();
  return written;
}

const isoDay = (date) => date.toISOString().slice(0, 10);

// Required before any data is sent: a failure refuses the export.
async function recordExportAudit(req, details) {
  try {
    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email || null,
      action: 'exports.generated',
      targetType: 'Export',
      targetId: null,
      details,
      ip: req.ip || null,
    });
  } catch (err) {
    console.error('[exports] could not record the export audit entry; the export was refused:', err?.name || 'Error');
    throw new ApiError(503, 'AUDIT_UNAVAILABLE', 'The export could not be audited, so nothing was exported. Please try again later.');
  }
}

// Best effort, after the data: how many rows were actually written.
async function recordExportCompletion(req, details) {
  await recordAudit({ actor: { _id: req.user.id, email: req.user.email }, action: 'exports.completed', targetType: 'Export', details, req });
}

// Read-only row counts for one dataset part: the rows that will be exported
// and, for a part with opt-out suppression, how many were suppressed.
async function countPart(part, filter) {
  const total = await FormSubmissionModel.countDocuments(filter).maxTimeMS(QUERY_TIME_LIMIT_MS);
  if (!part.suppressOptedOutEmail) return { exported: total, suppressed: 0 };
  const [result] = await FormSubmissionModel.aggregate([{ $match: filter }, ...optedOutSuppressionStages(part.suppressOptedOutEmail), { $count: 'n' }]).option({
    maxTimeMS: QUERY_TIME_LIMIT_MS,
  });
  const exported = result?.n || 0;
  return { exported, suppressed: total - exported };
}

function partCursor(part, filter, limit) {
  if (!part.suppressOptedOutEmail) {
    return FormSubmissionModel.find(filter, FORM_PROJECTION).sort({ submittedAt: 1, _id: 1 }).limit(limit).batchSize(BATCH_SIZE).lean().cursor();
  }
  return FormSubmissionModel.aggregate([
    { $match: filter },
    ...optedOutSuppressionStages(part.suppressOptedOutEmail),
    { $sort: { submittedAt: 1, _id: 1 } },
    { $limit: limit },
    { $project: FORM_PROJECTION },
  ])
    .option({ maxTimeMS: QUERY_TIME_LIMIT_MS })
    .cursor({ batchSize: BATCH_SIZE });
}

// --- Handlers --------------------------------------------------------------------------------------

// GET /api/v1/admin/exports/forms/:dataset?dateFrom=&dateTo=
export async function exportFormDataset(req, res, next) {
  try {
    const dataset = Object.prototype.hasOwnProperty.call(FORM_EXPORT_DATASETS, req.params.dataset) ? FORM_EXPORT_DATASETS[req.params.dataset] : null;
    if (!dataset) throw new ApiError(404, 'EXPORT_NOT_FOUND', 'Unknown export dataset.');
    if (!exportAccessAllowed(req.user, dataset)) throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this export.');
    refuseUnexpected(req.query, ['dateFrom', 'dateTo']);
    const { from, to } = boundedRange(req.query);

    const scope = buildFormScopeFilter(ROLE_OF_DEPARTMENT[dataset.department]);
    const filterFor = (part) => ({ $and: [scope, part.clause, { submittedAt: { $gte: from, $lte: to } }] });
    const counts = await Promise.all(dataset.parts.map((part) => countPart(part, filterFor(part))));
    // The limit applies to the rows left after opt-out suppression.
    const matched = counts.reduce((sum, c) => sum + c.exported, 0);
    if (matched > MAX_ROWS) {
      throw new ApiError(422, 'EXPORT_TOO_LARGE', `The export matches ${matched} records; narrow the date range to at most ${MAX_ROWS}.`, { matched, maxRows: MAX_ROWS });
    }
    const suppresses = dataset.parts.some((part) => part.suppressOptedOutEmail);
    const summary = { dataset: req.params.dataset, department: dataset.department, dateFrom: from, dateTo: to };
    await recordExportAudit(req, {
      ...summary,
      rowCount: matched,
      ...(suppresses ? { suppressedOptedOut: counts.reduce((sum, c) => sum + c.suppressed, 0) } : {}),
    });

    startCsv(res, `${req.params.dataset}-${isoDay(from)}-to-${isoDay(to)}.csv`, dataset.columns);
    let rows = 0;
    for (const part of dataset.parts) {
      if (rows >= MAX_ROWS) break;
      const cursor = partCursor(part, filterFor(part), MAX_ROWS - rows);
      // eslint-disable-next-line no-await-in-loop
      rows += await streamRows(res, cursor, dataset.columns, part, MAX_ROWS - rows);
    }
    await recordExportCompletion(req, { ...summary, rowCount: rows, completed: !res.destroyed });
    res.end();
    return undefined;
  } catch (err) {
    if (res.headersSent) {
      res.destroy(err);
      return undefined;
    }
    return next(err);
  }
}

const DONATION_EXPORT_PARAMS = Object.freeze(['dateFrom', 'dateTo', 'status', 'verified', 'currency', 'schemeSlug']);

// GET /api/v1/admin/exports/donations?dateFrom=&dateTo=[&status=&verified=&currency=&schemeSlug=]
export async function exportDonations(req, res, next) {
  try {
    if (!exportAccessAllowed(req.user, DONATION_EXPORT)) throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this export.');
    refuseUnexpected(req.query, DONATION_EXPORT_PARAMS);
    const { from, to } = boundedRange(req.query);
    const filter = { ...buildFinanceDonationFilter({ ...req.query, dateFrom: undefined, dateTo: undefined }), createdAt: { $gte: from, $lte: to } };
    const matched = await DonationModel.countDocuments(filter).maxTimeMS(QUERY_TIME_LIMIT_MS);
    if (matched > MAX_ROWS) {
      throw new ApiError(422, 'EXPORT_TOO_LARGE', `The export matches ${matched} records; narrow the date range to at most ${MAX_ROWS}.`, { matched, maxRows: MAX_ROWS });
    }
    const filters = Object.fromEntries(['status', 'verified', 'currency', 'schemeSlug'].filter((k) => req.query[k]).map((k) => [k, req.query[k]]));
    const summary = { dataset: 'donations', department: 'finance', dateFrom: from, dateTo: to, filters };
    await recordExportAudit(req, { ...summary, rowCount: matched });
    startCsv(res, `donations-${isoDay(from)}-to-${isoDay(to)}.csv`, DONATION_COLUMNS);
    const cursor = DonationModel.find(filter, DONATION_PROJECTION).sort({ createdAt: 1, _id: 1 }).limit(MAX_ROWS).batchSize(BATCH_SIZE).lean().cursor();
    const rows = await streamRows(res, cursor, DONATION_COLUMNS, null, MAX_ROWS);
    await recordExportCompletion(req, { ...summary, rowCount: rows, completed: !res.destroyed });
    res.end();
    return undefined;
  } catch (err) {
    if (res.headersSent) {
      res.destroy(err);
      return undefined;
    }
    return next(err);
  }
}

export const exportsRouter = Router();
exportsRouter.get('/donations', exportDonations);
exportsRouter.get('/forms/:dataset', exportFormDataset);
