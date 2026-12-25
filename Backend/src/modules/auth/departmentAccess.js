import { DEPARTMENT_ROLE_KEYS, DEPARTMENT_DASHBOARD_PERMISSIONS } from './roleDefinitions.js';
import { approvedPermissionsFor, activeGrantSets, validateGrantSets } from './departmentPermissionGrants.js';
import { currentPermissionEnvironment } from './departmentPermissionEnvironment.js';
import { UserModel } from './user.model.js';

// Central access rules for the department administrator roles
// (finance_admin, marketing_admin, hr_admin, blog_editor). Core roles
// (super_admin, admin) and any other stored role are deliberately passed
// through unchanged by every function here.
//
// Permission cap: a department role's effective permissions are the
// intersection of its stored permissions and its highest approved grant
// set (departmentPermissionGrants.js; version 1 equals the provisioned
// definition in roleDefinitions.js). Consequences:
// - a permission added to the stored record outside the approved
//   definition (including '*') is never granted;
// - a permission removed from the stored record stays removed, because the
//   stored record is one side of the intersection;
// - the stored record itself is never modified.
//
// MFA: department roles never require MFA (regardless of the stored
// mfaRequired flag) and may not enrol in optional MFA.

// The cap is the highest grant set APPROVED FOR THE VERIFIED PERMISSION
// ENVIRONMENT (departmentPermissionGrants.js, departmentPermissionEnvironment.js).
// It is resolved on every call, so login, token refresh and every
// authenticated request use the same cap, and a change of environment or a
// reverted approval takes effect on the next request. Without a verified
// environment the cap is version 1 (dashboard only). A proposed grant set
// never widens it, even if the database already holds its permissions.
const DEPARTMENT_ROLES = new Set(DEPARTMENT_ROLE_KEYS);

export function isDepartmentRole(roleKey) {
  return DEPARTMENT_ROLES.has(roleKey);
}

function normalisePermissions(storedPermissions) {
  return Array.isArray(storedPermissions) ? storedPermissions : [];
}

// Fail closed on an invalid grant-set table (for example a set approved with
// a blocked or non-grantable permission): every department role is then
// limited to its dashboard permission, and the problem is logged once.
let checkedTable = null;
let tableValid = false;
function grantTableIsValid() {
  const table = activeGrantSets();
  if (table !== checkedTable) {
    checkedTable = table;
    const problems = validateGrantSets(table);
    tableValid = problems.length === 0;
    if (!tableValid) {
      console.error(`[auth] SECURITY REVIEW REQUIRED: the department grant-set table is invalid (${problems.join('; ')}); every department role is limited to its dashboard permission.`);
    }
  }
  return tableValid;
}

function capFor(roleKey, environment) {
  if (!grantTableIsValid()) return new Set([DEPARTMENT_DASHBOARD_PERMISSIONS[roleKey]].filter(Boolean));
  return new Set(approvedPermissionsFor(roleKey, environment) || []);
}

export function effectivePermissions(roleKey, storedPermissions, environment = currentPermissionEnvironment()) {
  const stored = normalisePermissions(storedPermissions);
  if (!isDepartmentRole(roleKey)) return stored;
  const approved = capFor(roleKey, environment);
  return [...new Set(stored.filter((permission) => typeof permission === 'string' && approved.has(permission)))];
}

// Stored permissions that the cap removes; non-empty means the stored role
// record holds something outside its approved definition.
export function excludedPermissions(roleKey, storedPermissions, environment = currentPermissionEnvironment()) {
  if (!isDepartmentRole(roleKey)) return [];
  const approved = capFor(roleKey, environment);
  return [...new Set(normalisePermissions(storedPermissions).filter((permission) => !approved.has(permission)))].sort();
}

// Same truthiness as the existing `role?.mfaRequired` checks for every
// non-department role.
export function effectiveMfaRequired(roleKey, role) {
  if (isDepartmentRole(roleKey)) return false;
  return Boolean(role?.mfaRequired);
}

export function isMfaEnrolmentPermitted(roleKey) {
  return !isDepartmentRole(roleKey);
}

// Read-only start-up report of department administrators that already hold
// MFA state (enabled, an active secret, or an unfinished setup). Nothing is
// modified: such an account keeps working through the existing MFA login
// flow until an administrator reviews it. Only ids, role keys and booleans
// are read -- never secrets or recovery-code hashes.
export async function reportDepartmentMfaState({ logger = console } = {}) {
  const accounts = await UserModel.aggregate([
    { $match: { roleKey: { $in: [...DEPARTMENT_ROLE_KEYS] } } },
    {
      $project: {
        _id: 1,
        roleKey: 1,
        mfaEnabled: { $eq: ['$mfaEnabled', true] },
        hasActiveSecret: { $gt: ['$mfaSecret', null] },
        hasPendingSetup: { $gt: ['$mfaPendingSecret', null] },
      },
    },
    { $match: { $or: [{ mfaEnabled: true }, { hasActiveSecret: true }, { hasPendingSetup: true }] } },
    { $sort: { _id: 1 } },
  ]);

  const findings = accounts.map((account) => ({
    id: String(account._id),
    roleKey: account.roleKey,
    mfaEnabled: account.mfaEnabled,
    hasActiveSecret: account.hasActiveSecret,
    hasPendingSetup: account.hasPendingSetup,
  }));

  if (findings.length) {
    const summary = findings
      .map((f) => `${f.id} (${f.roleKey}: mfaEnabled=${f.mfaEnabled}, activeSecret=${f.hasActiveSecret}, pendingSetup=${f.hasPendingSetup})`)
      .join('; ');
    logger.warn(`[auth] department administrators with pre-existing MFA state, left unchanged for review: ${summary}`);
  }
  return findings;
}
