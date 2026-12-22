import { Router } from 'express';
import { listSubmissions, getSubmission, updateSubmission } from './forms.admin.controller.js';
import { requireAnyPermission } from '../../middleware/requireRole.js';
import {
  FORMS_READ_PERMISSIONS,
  FORMS_UPDATE_PERMISSIONS,
  dispatchForms,
  listSubmissionsForDepartment,
  getSubmissionForDepartment,
  updateSubmissionForDepartment,
} from './forms.department.controller.js';

// Mounted under /api/v1/admin, which already applies requireAuth.
export const formsAdminRouter = Router();

// Each route accepts the existing forms permission (core administrators ->
// the existing handler, unchanged) or a department forms permission (-> the
// department-scoped handler in forms.department.controller.js);
// dispatchForms() makes the final choice from the caller's role.
formsAdminRouter.get('/', requireAnyPermission(...FORMS_READ_PERMISSIONS), dispatchForms('read', listSubmissions, listSubmissionsForDepartment));
formsAdminRouter.get('/:id', requireAnyPermission(...FORMS_READ_PERMISSIONS), dispatchForms('read', getSubmission, getSubmissionForDepartment));
formsAdminRouter.patch('/:id', requireAnyPermission(...FORMS_UPDATE_PERMISSIONS), dispatchForms('update', updateSubmission, updateSubmissionForDepartment));
