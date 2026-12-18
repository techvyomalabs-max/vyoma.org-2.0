import { Router } from 'express';
import {
  resolveApprovalAccess,
  createRequestHandler,
  listRequestsHandler,
  getRequestHandler,
  cancelRequestHandler,
  approveRequestHandler,
  rejectRequestHandler,
} from './approvals.controller.js';

// Mounted under /api/v1/admin (requireAuth already applied). Department
// access additionally depends on change-request permissions, which are not
// active for any role today (only approved grant sets reach a session).
export const approvalRequestsRouter = Router();

approvalRequestsRouter.post('/', resolveApprovalAccess({ departmentOnly: true }), createRequestHandler);
approvalRequestsRouter.get('/', resolveApprovalAccess(), listRequestsHandler);
approvalRequestsRouter.get('/:id', resolveApprovalAccess(), getRequestHandler);
approvalRequestsRouter.post('/:id/cancel', resolveApprovalAccess(), cancelRequestHandler);
approvalRequestsRouter.post('/:id/approve', resolveApprovalAccess({ reviewerOnly: true }), approveRequestHandler);
approvalRequestsRouter.post('/:id/reject', resolveApprovalAccess({ reviewerOnly: true }), rejectRequestHandler);
