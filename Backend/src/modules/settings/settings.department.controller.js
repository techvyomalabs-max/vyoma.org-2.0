import { SiteSettingsModel } from './setting.model.js';
import { ALLOWED_SOCIAL_KEYS } from './settings.controller.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import { isValidSocialLink } from './socialLinks.js';
import { departmentOf, pickReadableSettings, classifySettingsUpdate, SETTINGS_FIELD_SCOPES } from '../auth/departmentScopes.js';

// Field-level settings access for department administrator roles.
//
// Core administrators never reach this file: the dispatcher sends them to
// the existing handlers (unchanged). Department roles never reach the
// existing handlers.
//
// - Reads return only the role's readable fields (departmentScopes.js
//   SETTINGS_FIELD_SCOPES). A department read never creates the settings
//   document.
// - Updates: the whole request is refused if it contains ANY field the role
//   may not change directly -- unauthorised fields (403 FIELD_FORBIDDEN) or
//   approval-controlled fields (403 APPROVAL_REQUIRED) -- so nothing is ever
//   partially applied. Today the only directly writable field is
//   Marketing's socialLinks; each link is validated and written with a
//   per-key $set, so concurrent updates never overwrite unrelated settings.
// - Responses, validation errors and audit details never echo submitted
//   values or any field outside the role's scope.

const DEPARTMENT_ACTIONS = Object.freeze({ read: ['read'], write: ['write', 'change-request'] });
const CORE_PERMISSION = Object.freeze({ read: 'settings:read', write: 'settings:write' });

export const SETTINGS_READ_PERMISSIONS = Object.freeze(['settings:read', 'settings:finance:read', 'settings:marketing:read']);
export const SETTINGS_WRITE_PERMISSIONS = Object.freeze([
  'settings:write',
  'settings:marketing:write',
  'settings:finance:change-request',
  'settings:marketing:change-request',
]);

export function settingsAccessFor(user, mode) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const department = departmentOf(user?.roleKey);
  if (department) {
    const permitted = DEPARTMENT_ACTIONS[mode].some((action) => permissions.includes(`settings:${department}:${action}`));
    return permitted ? { kind: 'department', roleKey: user.roleKey, department } : { kind: 'denied' };
  }
  if (permissions.includes('*') || permissions.includes(CORE_PERMISSION[mode])) return { kind: 'core' };
  return { kind: 'denied' };
}

export function dispatchSettings(mode, coreHandler, departmentHandler) {
  return (req, res, next) => {
    const access = settingsAccessFor(req.user, mode);
    if (access.kind === 'core') return coreHandler(req, res, next);
    if (access.kind === 'department') {
      req.settingsAccess = access;
      return departmentHandler(req, res, next);
    }
    return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function rejectQueryParameters(req) {
  if (Object.keys(req.query || {}).length) throw new ApiError(422, 'VALIDATION_ERROR', 'Query parameters are not accepted.');
}

async function currentSettings() {
  const doc = await SiteSettingsModel.findOne({}).lean();
  // Without a stored document, report the schema defaults (no write).
  return doc || new SiteSettingsModel().toObject();
}

// GET /api/v1/admin/settings
export async function getSettingsForDepartment(req, res, next) {
  try {
    rejectQueryParameters(req);
    return sendSuccess(res, pickReadableSettings(req.settingsAccess.roleKey, await currentSettings()));
  } catch (err) {
    next(err);
  }
}

// PUT /api/v1/admin/settings
export async function updateSettingsForDepartment(req, res, next) {
  try {
    const { roleKey, department } = req.settingsAccess;
    rejectQueryParameters(req);
    if (!isPlainObject(req.body)) throw new ApiError(422, 'VALIDATION_ERROR', 'A settings object is required.');

    const { direct, changeRequest, forbidden } = classifySettingsUpdate(roleKey, req.body);
    if (forbidden.length) {
      throw new ApiError(403, 'FIELD_FORBIDDEN', 'The request includes settings your role cannot change.', { forbiddenFields: forbidden });
    }
    if (changeRequest.length) {
      throw new ApiError(403, 'APPROVAL_REQUIRED', 'These settings can only change through a Super Admin approved change request.', {
        approvalFields: changeRequest,
      });
    }
    if (!direct.length) throw new ApiError(422, 'VALIDATION_ERROR', 'Provide at least one setting to update.');

    // Only socialLinks is directly writable by any department today.
    const update = {};
    for (const field of direct) {
      if (field !== 'socialLinks') throw new ApiError(403, 'FIELD_FORBIDDEN', 'The request includes settings your role cannot change.', { forbiddenFields: [field] });
      const links = req.body.socialLinks;
      if (!isPlainObject(links)) throw new ApiError(422, 'VALIDATION_ERROR', 'socialLinks must be an object.');
      const keys = Object.keys(links);
      const unknown = keys.filter((key) => !ALLOWED_SOCIAL_KEYS.includes(key));
      if (unknown.length) {
        throw new ApiError(422, 'UNKNOWN_SETTING', 'Unknown socialLinks key(s).', { socialLinks: `Allowed keys: ${ALLOWED_SOCIAL_KEYS.join(', ')}.` });
      }
      if (!keys.length) throw new ApiError(422, 'VALIDATION_ERROR', 'Provide at least one social link to update.');
      const invalid = keys.filter((key) => !isValidSocialLink(key, links[key])).sort();
      if (invalid.length) {
        throw new ApiError(422, 'VALIDATION_ERROR', 'Social links must be https URLs on the platform\'s own domain, or null.', { invalidLinks: invalid });
      }
      for (const key of keys) update[`socialLinks.${key}`] = links[key];
    }

    const doc = await SiteSettingsModel.findOneAndUpdate({}, { $set: update }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'settings.updated',
      targetType: 'SiteSettings',
      details: { keys: Object.keys(update), department },
      req,
    });
    return sendSuccess(res, pickReadableSettings(roleKey, doc));
  } catch (err) {
    next(err);
  }
}

export { SETTINGS_FIELD_SCOPES };
