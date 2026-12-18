import { Router } from 'express';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { requirePermission } from '../../middleware/requireRole.js';
import { denyDepartmentRoles } from '../../middleware/denyDepartmentRoles.js';
import { recordAudit } from '../audit/audit.service.js';
import {
  clearAllOptimizationCaches,
  getOptimizationStats,
  setOptimizationCacheEnabled,
} from '../../middleware/optimizationEngine.js';

// Mounted under /api/v1/admin/cache (requireAuth already enforced by adminRouter).
export const cacheAdminRouter = Router();

cacheAdminRouter.get('/status', denyDepartmentRoles, requirePermission('settings:read'), (_req, res) => {
  return sendSuccess(res, getOptimizationStats());
});

cacheAdminRouter.put('/toggle', denyDepartmentRoles, requirePermission('settings:write'), async (req, res, next) => {
  try {
    const enabled = req.body?.enabled;
    if (typeof enabled !== 'boolean') {
      throw new ApiError(422, 'VALIDATION_ERROR', 'enabled must be a boolean.', { enabled: 'Must be true or false.' });
    }
    const status = setOptimizationCacheEnabled(enabled);
    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'cache.toggle',
      targetType: 'CacheEngine',
      targetId: 'global',
      summary: `Cache engine turned ${enabled ? 'ON' : 'OFF'}`,
    });
    return sendSuccess(res, status);
  } catch (err) {
    next(err);
  }
});

cacheAdminRouter.post('/clear', denyDepartmentRoles, requirePermission('settings:write'), async (req, res, next) => {
  try {
    const status = clearAllOptimizationCaches();
    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'cache.clear',
      targetType: 'CacheEngine',
      targetId: 'global',
      summary: 'Cleared all backend public response and content caches',
    });
    return sendSuccess(res, { ...status, clearedAt: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});
