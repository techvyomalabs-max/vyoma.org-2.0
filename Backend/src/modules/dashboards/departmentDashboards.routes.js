import { Router } from 'express';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { departmentOf } from '../auth/departmentScopes.js';
import { buildDepartmentDashboard } from './departmentDashboards.service.js';

// GET /api/v1/admin/department-dashboards/{finance|marketing|hr|blog}
//
// Each dashboard needs its own '<department>:dashboard' permission (or the
// Super Admin wildcard). A department administrator may open only the
// dashboard of the department its ROLE belongs to -- the department is
// never taken from the request -- so a misassigned permission still cannot
// expose another department's summary. Super Admin and Admin dashboards
// are separate and unchanged.

export const DASHBOARD_DEPARTMENTS = Object.freeze(['finance', 'marketing', 'hr', 'blog']);

export function requireDashboardAccess(department) {
  const permission = `${department}:dashboard`;
  return (req, _res, next) => {
    const user = req.user;
    if (!user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.'));
    const held = Array.isArray(user.permissions) ? user.permissions : [];
    if (!held.includes('*') && !held.includes(permission)) {
      return next(new ApiError(403, 'FORBIDDEN', 'You do not have access to this dashboard.'));
    }
    const ownDepartment = departmentOf(user.roleKey);
    if (ownDepartment && ownDepartment !== department) {
      return next(new ApiError(403, 'FORBIDDEN', 'You do not have access to this dashboard.'));
    }
    return next();
  };
}

export const departmentDashboardsRouter = Router();

for (const department of DASHBOARD_DEPARTMENTS) {
  departmentDashboardsRouter.get(`/${department}`, requireDashboardAccess(department), async (_req, res, next) => {
    try {
      return sendSuccess(res, await buildDepartmentDashboard(department));
    } catch (err) {
      return next(err);
    }
  });
}
