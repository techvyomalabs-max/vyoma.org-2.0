import { DonationModel } from '../donations/donation.model.js';
import { DonationSchemeModel } from '../donations/donationScheme.model.js';
import { DONATION_STATUSES, VERIFIED_PAYMENT_STATUSES } from '../donations/donationStatuses.js';
import { departmentOf } from '../auth/departmentScopes.js';
import { zonedDayBounds } from '../analytics/analyticsQuery.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { ApiError } from '../../utils/apiResponse.js';

// Date-range financial reports built from the existing donation records.
//
// Aggregate figures only. The aggregation pipelines group before anything
// leaves the database, and no stage ever reads donor details (name, email,
// phone, address, PAN), payment notes, gateway identifiers or failure
// texts, so none of them can appear in a report or an export. Statutory
// reports (Form 10BD, 80G registers) are deliberately not built here: they
// need donor-level data and a separate approval.
//
// Money is never combined across currencies. Every monetary figure is an
// entry { currency, amount, ... } inside a per-currency list; there is no
// grand total, no conversion and no field that could hold one.
//
// Dates are calendar days in India Standard Time (the same time zone as
// the Finance dashboard and the receipt dates), both days inclusive:
//   - transaction counts and the payment status breakdown cover donations
//     CREATED (checkout started) within the range, every status;
//   - successful totals, scheme and currency summaries and receipt delivery
//     cover VERIFIED payments whose payment time (paidAt) falls within the
//     range -- the basis used by the Finance dashboard and analytics totals.

export const REPORT_TIME_ZONE = 'Asia/Kolkata';
// Same bound as the department CSV exports (exports/departmentExports.js).
export const MAX_REPORT_DAYS = 366;
export const EARLIEST_REPORT_DAY = '2000-01-01';
export const FINANCE_REPORT_PERMISSIONS = Object.freeze({ read: 'finance-reports:read', export: 'finance-reports:export' });

// Successful = verified payment: 'paid_verified', plus the legacy
// 'receipt_sent' value (a verified payment recorded before receipt delivery
// moved to the receipt sub-document). Shared with every other Finance view.
export const SUCCESSFUL_STATUSES = VERIFIED_PAYMENT_STATUSES;

export const RECEIPT_STATUSES = Object.freeze([...DonationModel.schema.path('receipt.status').enumValues]);
export const CHANNEL_STATUSES = Object.freeze([...DonationModel.schema.path('receipt.email.status').enumValues]);
export const NOT_RECORDED = 'notRecorded';

const MAX_CURRENCIES = 50;
const MAX_SCHEME_GROUPS = 1000;
const QUERY_TIME_MS = 10000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const REPORT_EXCLUSIONS = Object.freeze([
  'Donor names, email addresses, phone numbers, postal addresses and PAN are never included.',
  'Individual transactions, payment and order identifiers and receipt numbers are not included (aggregate figures only).',
  'Statutory reports (Form 10BD, 80G registers) are not produced here; they require separate approval.',
  'Amounts in different currencies are reported separately and are never added together or converted.',
]);

// --- Access ----------------------------------------------------------------------------------------
//
// Department roles: only the Finance department role, and only with the
// report permission itself -- a misassigned permission never opens the
// report to another department. Core administrators: Super Admin ('*')
// may view and export; Admin (donations:read, which already shows every
// transaction and the verified totals) may view but not export, as Admin
// holds no donation export permission elsewhere either.
export function financeReportAccess(user, action) {
  const permission = FINANCE_REPORT_PERMISSIONS[action];
  if (!permission) return false;
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const department = departmentOf(user?.roleKey);
  if (department) return department === 'finance' && permissions.includes(permission);
  if (permissions.includes('*')) return true;
  return action === 'read' && permissions.includes('donations:read');
}

// --- Date range ------------------------------------------------------------------------------------

export function todayInReportZone(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: REPORT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const invalid = (message, field) => new ApiError(422, 'VALIDATION_ERROR', message, field ? { [field]: message } : undefined);

function parseDay(query, key) {
  const raw = expectScalarQueryParam(query?.[key], key);
  if (raw === undefined || raw === '') throw invalid(`${key} is required (YYYY-MM-DD).`, key);
  const match = DAY_RE.exec(raw);
  if (!match) throw invalid(`${key} must be a date in the form YYYY-MM-DD.`, key);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) throw invalid(`${key} is not a valid calendar date.`, key);
  return raw;
}

// Inclusive calendar days in India Standard Time -> [start, end) UTC instants.
export function parseReportRange(query, { now = new Date() } = {}) {
  const from = parseDay(query, 'from');
  const to = parseDay(query, 'to');
  if (from > to) throw invalid('from must not be after to.', 'from');
  if (from < EARLIEST_REPORT_DAY) throw invalid(`from must not be before ${EARLIEST_REPORT_DAY}.`, 'from');
  const today = todayInReportZone(now);
  if (to > today) throw invalid('to must not be after today (India Standard Time).', 'to');
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (days > MAX_REPORT_DAYS) throw invalid(`A report may cover at most ${MAX_REPORT_DAYS} days.`, 'to');
  const { start, end } = zonedDayBounds(from, to, REPORT_TIME_ZONE);
  return { from, to, days, start, end };
}

export function refuseUnexpected(query, allowed) {
  const unexpected = Object.keys(query || {}).filter((key) => !allowed.includes(key)).sort();
  if (unexpected.length) {
    throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.join(', ')}.`, { unexpectedParameters: unexpected });
  }
}

// --- Report ----------------------------------------------------------------------------------------

const CURRENCY = { $toUpper: { $ifNull: ['$currency', 'INR'] } };
const money = (value) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) / 100 : 0);
const byCurrencyOrder = (a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0);

function aggregate(pipeline) {
  return DonationModel.aggregate(pipeline).option({ maxTimeMS: QUERY_TIME_MS });
}

function countsOf(rows, keys) {
  const counts = Object.fromEntries(keys.map((key) => [key, 0]));
  for (const row of rows || []) {
    const key = keys.includes(row._id) ? row._id : NOT_RECORDED;
    counts[key] = (counts[key] ?? 0) + row.count;
  }
  if (!(NOT_RECORDED in counts)) counts[NOT_RECORDED] = 0;
  return counts;
}

export async function buildFinanceReport({ from, to, days, start, end }, { now = new Date() } = {}) {
  const created = { createdAt: { $gte: start, $lt: end } };
  const successful = { status: { $in: [...SUCCESSFUL_STATUSES] }, paidAt: { $gte: start, $lt: end } };
  const statusGroupLimit = DONATION_STATUSES.length * MAX_CURRENCIES + 1;

  const [statusRows, currencyRows, schemeRows, receiptFacets] = await Promise.all([
    aggregate([
      { $match: created },
      { $group: { _id: { status: '$status', currency: CURRENCY }, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
      { $sort: { '_id.status': 1, '_id.currency': 1 } },
      { $limit: statusGroupLimit },
    ]),
    aggregate([
      { $match: successful },
      { $group: { _id: CURRENCY, donations: { $sum: 1 }, amount: { $sum: '$amount' } } },
      { $sort: { _id: 1 } },
      { $limit: MAX_CURRENCIES + 1 },
    ]),
    aggregate([
      { $match: successful },
      { $group: { _id: { scheme: '$schemeSlug', currency: CURRENCY }, donations: { $sum: 1 }, amount: { $sum: '$amount' } } },
      { $sort: { '_id.scheme': 1, '_id.currency': 1 } },
      { $limit: MAX_SCHEME_GROUPS + 1 },
    ]),
    aggregate([
      { $match: successful },
      {
        $facet: {
          status: [{ $group: { _id: { $ifNull: ['$receipt.status', NOT_RECORDED] }, count: { $sum: 1 } } }],
          email: [{ $group: { _id: { $ifNull: ['$receipt.email.status', NOT_RECORDED] }, count: { $sum: 1 } } }],
          whatsapp: [{ $group: { _id: { $ifNull: ['$receipt.whatsapp.status', NOT_RECORDED] }, count: { $sum: 1 } } }],
          issued: [{ $match: { 'receipt.receiptNo': { $type: 'string', $ne: '' } } }, { $count: 'count' }],
        },
      },
    ]),
  ]);

  const truncated = {
    paymentStatus: statusRows.length > statusGroupLimit - 1,
    currencies: currencyRows.length > MAX_CURRENCIES,
    schemes: schemeRows.length > MAX_SCHEME_GROUPS,
  };

  // Payment status breakdown: every defined status is listed (zero when
  // absent); a status outside the model enum is reported under its own name.
  const statuses = new Map(DONATION_STATUSES.map((status) => [status, []]));
  for (const row of statusRows.slice(0, statusGroupLimit - 1)) {
    const status = String(row._id.status ?? NOT_RECORDED);
    if (!statuses.has(status)) statuses.set(status, []);
    statuses.get(status).push({ currency: String(row._id.currency), count: row.count, amount: money(row.amount) });
  }
  const byStatus = [...statuses.entries()].map(([status, byCurrency]) => ({
    status,
    successful: SUCCESSFUL_STATUSES.includes(status),
    count: byCurrency.reduce((sum, entry) => sum + entry.count, 0),
    byCurrency: byCurrency.sort(byCurrencyOrder),
  }));

  const successfulByCurrency = currencyRows
    .slice(0, MAX_CURRENCIES)
    .map((row) => ({ currency: String(row._id), donations: row.donations, amount: money(row.amount) }));

  const schemes = new Map();
  for (const row of schemeRows.slice(0, MAX_SCHEME_GROUPS)) {
    const slug = typeof row._id.scheme === 'string' && row._id.scheme ? row._id.scheme : null;
    const key = slug ?? '';
    if (!schemes.has(key)) schemes.set(key, { schemeSlug: slug, byCurrency: [] });
    schemes.get(key).byCurrency.push({ currency: String(row._id.currency), donations: row.donations, amount: money(row.amount) });
  }
  // Current scheme names for display only; the slug recorded on each
  // donation stays the identity, so renamed or removed schemes still report.
  const slugs = [...schemes.values()].map((s) => s.schemeSlug).filter(Boolean);
  const names = new Map(
    (slugs.length ? await DonationSchemeModel.find({ slug: { $in: slugs } }, { slug: 1, name: 1 }).lean().maxTimeMS(QUERY_TIME_MS) : [])
      .map((scheme) => [scheme.slug, typeof scheme.name === 'string' ? scheme.name : null])
  );
  const schemeSummaries = [...schemes.values()].map((scheme) => ({
    schemeSlug: scheme.schemeSlug,
    schemeName: scheme.schemeSlug ? names.get(scheme.schemeSlug) ?? null : null,
    donations: scheme.byCurrency.reduce((sum, entry) => sum + entry.donations, 0),
    byCurrency: scheme.byCurrency.sort(byCurrencyOrder),
  }));

  const facets = receiptFacets[0] || {};
  const receiptTotal = (facets.status || []).reduce((sum, row) => sum + row.count, 0);
  const currencies = [...new Set([...byStatus.flatMap((s) => s.byCurrency.map((e) => e.currency)), ...successfulByCurrency.map((e) => e.currency)])].sort();

  return {
    range: { from, to, days, timeZone: REPORT_TIME_ZONE, startUtc: start.toISOString(), endUtcExclusive: end.toISOString() },
    basis: {
      transactions: 'Donations created (checkout started) within the range, every payment status.',
      successful: 'Verified successful payments whose payment time falls within the range.',
    },
    successfulStatuses: [...SUCCESSFUL_STATUSES],
    currencies,
    transactions: { count: byStatus.reduce((sum, s) => sum + s.count, 0), byStatus },
    successful: { donations: successfulByCurrency.reduce((sum, e) => sum + e.donations, 0), byCurrency: successfulByCurrency },
    schemes: schemeSummaries,
    receipts: {
      ofSuccessfulDonations: receiptTotal,
      issued: facets.issued?.[0]?.count ?? 0,
      status: countsOf(facets.status, RECEIPT_STATUSES),
      emailDelivery: countsOf(facets.email, CHANNEL_STATUSES),
      whatsappDelivery: countsOf(facets.whatsapp, CHANNEL_STATUSES),
    },
    truncated,
    excluded: [...REPORT_EXCLUSIONS],
    generatedAt: now.toISOString(),
  };
}
