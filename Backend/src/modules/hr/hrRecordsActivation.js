import { ApiError } from '../../utils/apiResponse.js';

// Activation switch for employee records and private HR documents
// (/api/v1/admin/hr-records).
//
// The module is DISABLED in every environment and for every role, the core
// Super Admin included. Activation requires explicit management approval
// of the stored fields, the private document storage, the retention and
// deletion policy, and who may access the data. Only after that approval
// may this constant be changed to true, in a reviewed code change.
//
// This is deliberately a code constant and not an environment variable: no
// deployment setting, configuration file or runtime flag can turn it on.
export const HR_RECORDS_ENABLED = false;

export const HR_RECORDS_NOT_ACTIVATED_CODE = 'HR_RECORDS_NOT_ACTIVATED';

let testOverride = null;

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

// Test-only: lets the regression suites exercise the implemented
// foundation. Refused in production, and ignored there even if it was set
// earlier in the process lifetime (see isHrRecordsEnabled).
export function overrideHrRecordsEnabledForTests(value) {
  if (isProduction()) throw new Error('HR records activation cannot be overridden in production.');
  if (value !== null && typeof value !== 'boolean') throw new Error('Override must be true, false or null.');
  testOverride = value;
}

export function isHrRecordsEnabled() {
  if (isProduction() || testOverride === null) return HR_RECORDS_ENABLED;
  return testOverride;
}

// Router-level gate. Mounted first on the HR records router, so while the
// module is disabled no request reaches validation, the multipart parser,
// rate or concurrency limiting, the database, private storage or the audit
// log. requireAuth runs before this router (at the /api/v1/admin mount), so
// an anonymous caller still receives 401 and learns nothing more.
export function requireHrRecordsActivated(req, res, next) {
  if (isHrRecordsEnabled()) return next();
  return next(new ApiError(
    403,
    HR_RECORDS_NOT_ACTIVATED_CODE,
    'Employee records are not activated. Activation requires management approval.'
  ));
}
