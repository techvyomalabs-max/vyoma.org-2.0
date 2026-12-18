import { Router } from 'express';
import { getSettings, updateSettings, getPublicSettings } from './settings.controller.js';
import { requireAnyPermission } from '../../middleware/requireRole.js';
import {
  SETTINGS_READ_PERMISSIONS,
  SETTINGS_WRITE_PERMISSIONS,
  dispatchSettings,
  getSettingsForDepartment,
  updateSettingsForDepartment,
} from './settings.department.controller.js';

// Mounted under /api/v1/admin, which already applies requireAuth.
export const settingsRouter = Router();

// Each route accepts the existing settings permission (core administrators
// -> the existing handler, unchanged) or a department settings permission
// (-> the field-level handler in settings.department.controller.js);
// dispatchSettings() makes the final choice from the caller's role.
settingsRouter.get('/', requireAnyPermission(...SETTINGS_READ_PERMISSIONS), dispatchSettings('read', getSettings, getSettingsForDepartment));
settingsRouter.put('/', requireAnyPermission(...SETTINGS_WRITE_PERMISSIONS), dispatchSettings('write', updateSettings, updateSettingsForDepartment));

// Mounted at /api/v1/public — must be registered BEFORE the generic content
// wildcard route, same reason as donationSchemesPublicRouter.
export const settingsPublicRouter = Router();
settingsPublicRouter.get('/settings', getPublicSettings);
