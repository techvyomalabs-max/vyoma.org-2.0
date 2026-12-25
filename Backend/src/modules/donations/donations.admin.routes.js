import { Router } from 'express';
import {
  listDonationsAdmin,
  getDonationAdmin,
  listSchemesAdmin,
  createSchemeAdmin,
  updateSchemeAdmin,
} from './donations.admin.controller.js';
import { dispatchReceiptResend } from './donations.receiptResend.controller.js';
import { requirePermission } from '../../middleware/requireRole.js';
import {
  dispatchDonations,
  listDonationsForFinance,
  getDonationForFinance,
  listSchemesForFinance,
  verifiedDonationTotals,
  downloadReceipt,
} from './donations.finance.controller.js';
import { refuseDepartmentRoles, requireSchemeManagement, listSchemesForManagement } from './donationSchemeManagement.controller.js';

// Mounted under /api/v1/admin, which already applies requireAuth. The
// /schemes routes must be registered before '/:id' so "schemes" is never
// swallowed as a donation id.
export const donationsAdminRouter = Router();

// Reads: core administrators keep the existing handlers; the Finance
// department role gets the minimised Finance views; other department roles
// are refused (donations.finance.controller.js). Writes are unchanged for
// core administrators and require donations:write, which no department role
// can hold; department roles are also refused before that check. Finance
// proposes scheme changes through the approval workflow instead
// (donationSchemeManagement.controller.js).
donationsAdminRouter.get('/schemes', dispatchDonations('donations:read', listSchemesAdmin, listSchemesForFinance));
donationsAdminRouter.get('/schemes/manage', requireSchemeManagement, listSchemesForManagement);
donationsAdminRouter.post('/schemes', refuseDepartmentRoles, requirePermission('donations:write'), createSchemeAdmin);
donationsAdminRouter.patch('/schemes/:slug', refuseDepartmentRoles, requirePermission('donations:write'), updateSchemeAdmin);

donationsAdminRouter.get('/', dispatchDonations('donations:read', listDonationsAdmin, listDonationsForFinance));
// Verified successful totals per currency (new; same view for core and Finance).
donationsAdminRouter.get('/totals', dispatchDonations('donations:read', null, verifiedDonationTotals));
donationsAdminRouter.get('/:id', dispatchDonations('donations:read', getDonationAdmin, getDonationForFinance));
// Issued receipt PDF (new): receipts:download -- Finance, or Super Admin.
donationsAdminRouter.get('/:id/receipt', dispatchDonations('receipts:download', null, downloadReceipt));
// Core administrators keep the existing handler (donations:write); the Finance
// role may retry an undelivered receipt with receipts:resend
// (donations.receiptResend.controller.js).
donationsAdminRouter.post('/:id/resend-receipt', dispatchReceiptResend);
