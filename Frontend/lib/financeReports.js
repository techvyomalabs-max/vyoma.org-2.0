// Pure helpers for the Finance financial reports screen.
//
// The server builds the report, enforces the permissions, the date range
// and the audit; these helpers only validate early, build requests and
// shape the response for display. Money is always shown per currency:
// nothing here adds amounts in different currencies together.

import { hasPermission } from './adminAccess.js';

export const FINANCE_REPORT_PERMISSIONS = Object.freeze({ read: 'finance-reports:read', export: 'finance-reports:export' });
export const FINANCE_REPORT_MAX_DAYS = 366;
export const FINANCE_REPORT_FORMATS = Object.freeze(['csv', 'pdf']);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function canViewFinanceReports(profile) {
  return hasPermission(profile, FINANCE_REPORT_PERMISSIONS.read);
}
export function canExportFinanceReports(profile) {
  return hasPermission(profile, FINANCE_REPORT_PERMISSIONS.export);
}

// Today's calendar day in India Standard Time (the server's report zone).
export function todayIst(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const isRealDay = (day) => DAY_RE.test(day) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;

// Mirrors the server's checks so the user gets an immediate, specific
// message; the server enforces them again.
export function validateReportRange(from, to, today = todayIst()) {
  if (!from || !to) return 'Choose both a start and an end date.';
  if (!isRealDay(from) || !isRealDay(to)) return 'Enter valid dates.';
  if (from > to) return 'The start date must not be after the end date.';
  if (to > today) return 'The end date must not be after today.';
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (days > FINANCE_REPORT_MAX_DAYS) return `Choose a range of at most ${FINANCE_REPORT_MAX_DAYS} days.`;
  return null;
}

export function reportPath(from, to) {
  return `/admin/finance-reports?${new URLSearchParams({ from, to }).toString()}`;
}

export function exportPath(from, to, format) {
  if (!FINANCE_REPORT_FORMATS.includes(format)) throw new Error('Unknown export format.');
  return `/admin/finance-reports/export?${new URLSearchParams({ from, to, format }).toString()}`;
}

const list = (value) => (Array.isArray(value) ? value : []);

// One card per currency: successful donations and their amount. Never a
// combined figure.
export function successfulCards(report) {
  return list(report?.successful?.byCurrency).map((e) => ({ currency: e.currency, donations: e.donations, amount: e.amount }));
}

// Payment status table rows: one row per status and currency (a status with
// no transactions gets one row with no currency).
export function statusRows(report) {
  return list(report?.transactions?.byStatus).flatMap((s) =>
    list(s.byCurrency).length
      ? s.byCurrency.map((e) => ({ status: s.status, successful: Boolean(s.successful), currency: e.currency, count: e.count, amount: e.amount }))
      : [{ status: s.status, successful: Boolean(s.successful), currency: null, count: 0, amount: null }]
  );
}

// Scheme table rows: one row per scheme and currency.
export function schemeRows(report) {
  return list(report?.schemes).flatMap((s) =>
    list(s.byCurrency).map((e) => ({ scheme: s.schemeSlug || '(no scheme recorded)', name: s.schemeName || null, currency: e.currency, donations: e.donations, amount: e.amount }))
  );
}

const DELIVERY_LABELS = Object.freeze({ notRecorded: 'Not recorded' });
export function deliveryLabel(key) {
  if (Object.prototype.hasOwnProperty.call(DELIVERY_LABELS, key)) return DELIVERY_LABELS[key];
  const text = String(key);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function deliveryRows(counts) {
  return Object.entries(counts && typeof counts === 'object' ? counts : {}).map(([key, value]) => ({ key, label: deliveryLabel(key), count: value }));
}
