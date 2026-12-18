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
//     exported personal data.

export const MAX_ROWS = 5000;
export const MAX_RANGE_DAYS = 366;
const BATCH_SIZE = 500;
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
    parts: [{ label: 'newsletter-signup', clause: { formKey: 'newsletter' } }],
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

async function audit(req, details) {
  await recordAudit({ actor: { _id: req.user.id, email: req.user.email }, action: 'exports.generated', targetType: 'Export', details, req }).catch(() => {
    console.error('[exports] could not record the export audit entry');
  });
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
    const counts = await Promise.all(dataset.parts.map((part) => FormSubmissionModel.countDocuments(filterFor(part)).maxTimeMS(10000)));
    const matched = counts.reduce((a, b) => a + b, 0);
    if (matched > MAX_ROWS) {
      throw new ApiError(422, 'EXPORT_TOO_LARGE', `The export matches ${matched} records; narrow the date range to at most ${MAX_ROWS}.`, { matched, maxRows: MAX_ROWS });
    }

    startCsv(res, `${req.params.dataset}-${isoDay(from)}-to-${isoDay(to)}.csv`, dataset.columns);
    let rows = 0;
    for (const part of dataset.parts) {
      const cursor = FormSubmissionModel.find(filterFor(part), FORM_PROJECTION).sort({ submittedAt: 1, _id: 1 }).limit(MAX_ROWS - rows).batchSize(BATCH_SIZE).lean().cursor();
      // eslint-disable-next-line no-await-in-loop
      rows += await streamRows(res, cursor, dataset.columns, part, MAX_ROWS - rows);
    }
    res.end();
    await audit(req, { dataset: req.params.dataset, department: dataset.department, dateFrom: from, dateTo: to, rowCount: rows, completed: !res.destroyed });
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
    const matched = await DonationModel.countDocuments(filter).maxTimeMS(10000);
    if (matched > MAX_ROWS) {
      throw new ApiError(422, 'EXPORT_TOO_LARGE', `The export matches ${matched} records; narrow the date range to at most ${MAX_ROWS}.`, { matched, maxRows: MAX_ROWS });
    }
    startCsv(res, `donations-${isoDay(from)}-to-${isoDay(to)}.csv`, DONATION_COLUMNS);
    const cursor = DonationModel.find(filter, DONATION_PROJECTION).sort({ createdAt: 1, _id: 1 }).limit(MAX_ROWS).batchSize(BATCH_SIZE).lean().cursor();
    const rows = await streamRows(res, cursor, DONATION_COLUMNS, null, MAX_ROWS);
    res.end();
    const filters = Object.fromEntries(['status', 'verified', 'currency', 'schemeSlug'].filter((k) => req.query[k]).map((k) => [k, req.query[k]]));
    await audit(req, { dataset: 'donations', department: 'finance', dateFrom: from, dateTo: to, filters, rowCount: rows, completed: !res.destroyed });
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
