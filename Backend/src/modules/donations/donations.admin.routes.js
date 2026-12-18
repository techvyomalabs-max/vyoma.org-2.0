import { Router } from 'express';
import {
  listDonationsAdmin,
  getDonationAdmin,
  listSchemesAdmin,
  createSchemeAdmin,
  updateSchemeAdmin,
  resendReceiptAdmin,
} from './donations.admin.controller.js';
import { requirePermission } from '../../middleware/requireRole.js';
import {
  dispatchDonations,
  listDonationsForFinance,
  getDonationForFinance,
  listSchemesForFinance,
  verifiedDonationTotals,
  downloadReceipt,
} from './donations.finance.controller.js';

// Mounted under /api/v1/admin, which already applies requireAuth. The
// /schemes routes must be registered before '/:id' so "schemes" is never
// swallowed as a donation id.
export const donationsAdminRouter = Router();

// Reads: core administrators keep the existing handlers; the Finance
// department role gets the minimised Finance views; other department roles
// are refused (donations.finance.controller.js). Writes are unchanged and
// require donations:write, which no department role can hold.
donationsAdminRouter.get('/schemes', dispatchDonations('donations:read', listSchemesAdmin, listSchemesForFinance));
donationsAdminRouter.post('/schemes', requirePermission('donations:write'), createSchemeAdmin);
donationsAdminRouter.patch('/schemes/:slug', requirePermission('donations:write'), updateSchemeAdmin);

donationsAdminRouter.get('/', dispatchDonations('donations:read', listDonationsAdmin, listDonationsForFinance));
// Verified successful totals per currency (new; same view for core and Finance).
donationsAdminRouter.get('/totals', dispatchDonations('donations:read', null, verifiedDonationTotals));
donationsAdminRouter.get('/:id', dispatchDonations('donations:read', getDonationAdmin, getDonationForFinance));
// Issued receipt PDF (new): receipts:download -- Finance, or Super Admin.
donationsAdminRouter.get('/:id/receipt', dispatchDonations('receipts:download', null, downloadReceipt));
donationsAdminRouter.post('/:id/resend-receipt', requirePermission('donations:write'), resendReceiptAdmin);
