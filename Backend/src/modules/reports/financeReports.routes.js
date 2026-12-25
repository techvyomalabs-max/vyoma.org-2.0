import { Router } from 'express';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { makeRateLimiter } from '../../middleware/rateLimit.js';
import { recordAudit } from '../audit/audit.service.js';
import { buildFinanceReport, financeReportAccess, parseReportRange, refuseUnexpected } from './financeReports.service.js';
import { REPORT_FORMATS, renderReportCsv, renderReportPdf } from './financeReports.export.js';

// /api/v1/admin/finance-reports
//   GET /?from=YYYY-MM-DD&to=YYYY-MM-DD                 view (finance-reports:read)
//   GET /export?from=&to=&format=csv|pdf                export (finance-reports:export)
//
// Access is checked before any query (financeReports.service.js
// financeReportAccess). Both permissions are PROPOSED for the Finance
// department role and inactive until a grant set is approved. Views and
// exports are audited with the period, format and aggregate counts only --
// never any donor data. Exports are attachments, never cached, and
// rate-limited per user.

const VIEW_PARAMS = Object.freeze(['from', 'to']);
const EXPORT_PARAMS = Object.freeze(['from', 'to', 'format']);

export function requireFinanceReportAccess(action) {
  return (req, _res, next) => {
    if (!req.user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.'));
    if (!financeReportAccess(req.user, action)) {
      return next(new ApiError(403, 'FORBIDDEN', action === 'export' ? 'You do not have permission to export financial reports.' : 'You do not have access to financial reports.'));
    }
    return next();
  };
}

function auditSummary(report) {
  return {
    from: report.range.from,
    to: report.range.to,
    days: report.range.days,
    currencies: report.currencies.length,
    transactions: report.transactions.count,
    successfulDonations: report.successful.donations,
    schemeRows: report.schemes.length,
  };
}

const actorOf = (user) => ({ _id: user.id, email: user.email });

export function createFinanceReportsRouter({ now = () => new Date(), exportLimiter } = {}) {
  const limiter =
    exportLimiter ??
    makeRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, keyGenerator: (req) => `finance-report-export:${req.user?.id ?? 'anonymous'}` });
  const router = Router();

  router.get('/', requireFinanceReportAccess('read'), async (req, res, next) => {
    try {
      refuseUnexpected(req.query, VIEW_PARAMS);
      const at = now();
      const report = await buildFinanceReport(parseReportRange(req.query, { now: at }), { now: at });
      await recordAudit({ actor: actorOf(req.user), action: 'finance_reports.viewed', targetType: 'FinanceReport', details: auditSummary(report), req });
      res.set('Cache-Control', 'no-store');
      return sendSuccess(res, report);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/export', requireFinanceReportAccess('export'), limiter, async (req, res, next) => {
    try {
      refuseUnexpected(req.query, EXPORT_PARAMS);
      const format = expectScalarQueryParam(req.query.format, 'format');
      if (!Object.prototype.hasOwnProperty.call(REPORT_FORMATS, format ?? '')) {
        throw new ApiError(422, 'VALIDATION_ERROR', 'Choose an export format: csv or pdf.', { format: 'Invalid.' });
      }
      const at = now();
      const report = await buildFinanceReport(parseReportRange(req.query, { now: at }), { now: at });
      const file = format === 'csv' ? renderReportCsv(report) : await renderReportPdf(report);
      await recordAudit({
        actor: actorOf(req.user),
        action: 'finance_reports.exported',
        targetType: 'FinanceReport',
        details: { format, ...auditSummary(report), bytes: file.length },
        req,
      });
      // from/to are validated YYYY-MM-DD values, so the filename is safe.
      const filename = `financial-summary-${report.range.from}-to-${report.range.to}.${REPORT_FORMATS[format].extension}`;
      res.set({
        'Content-Type': REPORT_FORMATS[format].contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.status(200).send(file);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export const financeReportsRouter = createFinanceReportsRouter();
