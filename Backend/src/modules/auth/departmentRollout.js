import { ApiError } from '../../utils/apiResponse.js';
import { isDepartmentRole, effectivePermissions } from './departmentAccess.js';
import { currentPermissionEnvironment } from './departmentPermissionEnvironment.js';

// Production rollout control for department administrator access (SEC-001).
//
// DEPARTMENT_ADMIN_ROLLOUT=enabled turns department access on. Any other
// value, or no value, keeps it INACTIVE -- the safe default for every
// environment, including production. The value is read on every check, so a
// change takes effect on the next request after a restart with the new
// environment (no code change, no data change).
//
// While inactive, department roles (finance_admin, marketing_admin, hr_admin,
// blog_editor):
//   - cannot sign in (after the password is verified, so the response never
//     reveals which accounts are department accounts to a caller without the
//     password), complete MFA sign-in, or refresh a session;
//   - are refused on every authenticated request, including with an access
//     token issued while the rollout was enabled;
//   - receive no permissions in any newly issued token.
// Super Admin and Admin are never affected. No account, role or permission
// record is changed in either state; the permission cap and approved grant
// sets apply unchanged when enabled.

export const DEPARTMENT_ROLLOUT_ENV = 'DEPARTMENT_ADMIN_ROLLOUT';
const ENABLED = 'enabled';
const DISABLED = 'disabled';

export function departmentRolloutState(source = process.env) {
  return source[DEPARTMENT_ROLLOUT_ENV] === ENABLED ? ENABLED : DISABLED;
}

export function isDepartmentRolloutEnabled(source = process.env) {
  return departmentRolloutState(source) === ENABLED;
}

// For startup logging: the effective state and whether the configured value
// was unrecognised (treated as disabled).
export function describeDepartmentRollout(source = process.env) {
  const raw = source[DEPARTMENT_ROLLOUT_ENV];
  return {
    state: departmentRolloutState(source),
    configured: raw !== undefined && raw !== '',
    unrecognised: raw !== undefined && raw !== '' && raw !== ENABLED && raw !== DISABLED,
  };
}

// True when this role is a department role and department access is inactive.
export function isDepartmentAccessInactive(roleKey, source = process.env) {
  return isDepartmentRole(roleKey) && !isDepartmentRolloutEnabled(source);
}

export function departmentAccessInactiveError() {
  return new ApiError(403, 'DEPARTMENT_ACCESS_INACTIVE', 'Department administrator access is not active.');
}

// The permissions a session may carry: the department permission cap when
// the rollout is enabled, nothing at all for a department role while it is
// inactive. Core roles are unchanged. The cap uses the permission
// environment verified for this configuration (dashboard-only without one).
export function sessionPermissions(roleKey, storedPermissions, source = process.env) {
  if (isDepartmentAccessInactive(roleKey, source)) return [];
  return effectivePermissions(roleKey, storedPermissions, currentPermissionEnvironment(source));
}
