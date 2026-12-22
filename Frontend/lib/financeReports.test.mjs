import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FINANCE_REPORT_MAX_DAYS,
  canExportFinanceReports,
  canViewFinanceReports,
  deliveryRows,
  exportPath,
  reportPath,
  schemeRows,
  statusRows,
  successfulCards,
  todayIst,
  validateReportRange,
} from './financeReports.js';
import { departmentNavFor, routeAccess } from './adminAccess.js';

const finance = (permissions) => ({ roleKey: 'finance_admin', department: 'finance', permissions });
const REPORT = {
  range: { from: '2026-06-01', to: '2026-06-10', days: 10 },
  successfulStatuses: ['paid_verified', 'receipt_sent'],
  transactions: {
    count: 3,
    byStatus: [
      { status: 'paid_verified', successful: true, count: 2, byCurrency: [{ currency: 'INR', count: 1, amount: 1000 }, { currency: 'USD', count: 1, amount: 40 }] },
      { status: 'cancelled', successful: false, count: 0, byCurrency: [] },
    ],
  },
  successful: { donations: 2, byCurrency: [{ currency: 'INR', donations: 1, amount: 1000 }, { currency: 'USD', donations: 1, amount: 40 }] },
  schemes: [{ schemeSlug: 'general', schemeName: 'General', donations: 2, byCurrency: [{ currency: 'INR', donations: 1, amount: 1000 }, { currency: 'USD', donations: 1, amount: 40 }] }, { schemeSlug: null, schemeName: null, donations: 1, byCurrency: [{ currency: 'GBP', donations: 1, amount: 7 }] }],
  receipts: { status: { pending: 1, sent: 1, notRecorded: 0 } },
};

test('permissions: view and export are separate; no other permission opens them', () => {
  assert.equal(canViewFinanceReports(finance(['finance-reports:read'])), true);
  assert.equal(canExportFinanceReports(finance(['finance-reports:read'])), false);
  assert.equal(canExportFinanceReports(finance(['finance-reports:export'])), true);
  assert.equal(canViewFinanceReports(finance(['donations:read', 'donations:export'])), false);
  assert.equal(canViewFinanceReports(null), false);
});

test('navigation and route: the reports screen appears only with a report permission, and only for Finance', () => {
  const nav = (p) => departmentNavFor(p).map((i) => i.href);
  assert.ok(!nav(finance(['finance:dashboard', 'donations:read'])).includes('/admin/departments/finance/reports'));
  assert.ok(nav(finance(['finance:dashboard', 'finance-reports:read'])).includes('/admin/departments/finance/reports'));
  assert.ok(nav(finance(['finance:dashboard', 'finance-reports:export'])).includes('/admin/departments/finance/reports'));
  assert.deepEqual(routeAccess('/admin/departments/finance/reports', finance(['finance-reports:read'])), { allowed: true });
  assert.equal(routeAccess('/admin/departments/finance/reports', finance(['finance:dashboard'])).allowed, false);
  const marketing = { roleKey: 'marketing_admin', department: 'marketing', permissions: ['finance-reports:read', 'finance-reports:export'] };
  assert.equal(routeAccess('/admin/departments/marketing/reports', marketing).allowed, false);
  assert.equal(routeAccess('/admin/departments/finance/reports', marketing).allowed, false);
});

test('range validation mirrors the server', () => {
  const today = '2026-06-15';
  assert.equal(validateReportRange('', '2026-06-10', today), 'Choose both a start and an end date.');
  assert.equal(validateReportRange('2026-02-30', '2026-03-01', today), 'Enter valid dates.');
  assert.equal(validateReportRange('2026-06-10', '2026-06-01', today), 'The start date must not be after the end date.');
  assert.equal(validateReportRange('2026-06-01', '2026-06-16', today), 'The end date must not be after today.');
  assert.equal(validateReportRange('2025-06-13', '2026-06-14', today), `Choose a range of at most ${FINANCE_REPORT_MAX_DAYS} days.`);
  assert.equal(validateReportRange('2025-06-15', '2026-06-15', today), null);
  assert.equal(todayIst(new Date('2026-06-15T18:31:00Z')), '2026-06-16');
});

test('request paths are encoded and the export format is restricted', () => {
  assert.equal(reportPath('2026-06-01', '2026-06-10'), '/admin/finance-reports?from=2026-06-01&to=2026-06-10');
  assert.equal(exportPath('2026-06-01', '2026-06-10', 'pdf'), '/admin/finance-reports/export?from=2026-06-01&to=2026-06-10&format=pdf');
  assert.equal(reportPath('a&b=c', 'x'), '/admin/finance-reports?from=a%26b%3Dc&to=x');
  assert.throws(() => exportPath('2026-06-01', '2026-06-10', 'xlsx'));
});

test('display rows keep every amount with its own currency and never combine currencies', () => {
  assert.deepEqual(successfulCards(REPORT), [{ currency: 'INR', donations: 1, amount: 1000 }, { currency: 'USD', donations: 1, amount: 40 }]);
  const statuses = statusRows(REPORT);
  assert.equal(statuses.length, 3);
  assert.deepEqual(statuses[2], { status: 'cancelled', successful: false, currency: null, count: 0, amount: null });
  const schemes = schemeRows(REPORT);
  assert.deepEqual(schemes.map((r) => [r.scheme, r.currency, r.amount]), [['general', 'INR', 1000], ['general', 'USD', 40], ['(no scheme recorded)', 'GBP', 7]]);
  for (const row of [...successfulCards(REPORT), ...statuses, ...schemes]) {
    if (row.amount !== null) assert.equal(typeof row.currency, 'string');
    assert.notEqual(row.amount, 1040);
  }
  assert.deepEqual(successfulCards({}), []);
  assert.deepEqual(statusRows(null), []);
});

test('delivery rows label each state', () => {
  assert.deepEqual(deliveryRows(REPORT.receipts.status), [
    { key: 'pending', label: 'Pending', count: 1 },
    { key: 'sent', label: 'Sent', count: 1 },
    { key: 'notRecorded', label: 'Not recorded', count: 0 },
  ]);
  assert.deepEqual(deliveryRows(undefined), []);
});

test('the reports screen is wired to the gated helpers and shows no combined total', () => {
  const page = readFileSync(new URL('../app/admin/departments/[department]/reports/page.js', import.meta.url), 'utf8');
  assert.match(page, /canViewFinanceReports\(profile\)/);
  assert.match(page, /canExportFinanceReports\(profile\)/);
  assert.match(page, /reportPath\(from, to\)/);
  assert.match(page, /exportPath\(from, to, format\)/);
  assert.match(page, /department !== 'finance'/);
  assert.doesNotMatch(page, /grand total|reduce\(/i);
});
