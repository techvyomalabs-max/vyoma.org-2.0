import { ApiError } from '../../utils/apiResponse.js';

// Access boundary for employee records and private HR documents.
//
// Exactly two callers may ever pass:
//   - the HR & Administration role (hr_admin) holding the exact permission
//     for the operation. These permissions are blocked in the department
//     permission catalogue, so today the permission cap strips them from
//     every real hr_admin session and this branch is unreachable until they
//     are approved and activated;
//   - the core Super Admin (roleKey super_admin holding '*').
//
// Everyone else is refused, whatever their session carries:
//   - every other department role, even if it was misassigned an HR
//     permission or '*';
//   - the core 'admin' role: its approved definition gives it broad CMS,
//     forms, media and donation access, but confidential employee data is a
//     separate need-to-know boundary. Granting it would expose personal HR
//     data to every general site administrator, so it stays Super Admin
//     only unless management decides otherwise;
//   - any other or custom role, including one holding '*'.

export const HR_RECORD_PERMISSIONS = Object.freeze({
  read: 'hr-records:read',
  write: 'hr-records:write',
  documentsRead: 'hr-records:documents:read',
  documentsUpload: 'hr-records:documents:upload',
});

const KNOWN = new Set(Object.values(HR_RECORD_PERMISSIONS));

export function hasHrRecordAccess(user, permission) {
  if (!KNOWN.has(permission)) throw new Error(`Unknown HR record permission "${permission}".`);
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  if (user?.roleKey === 'hr_admin') return permissions.includes(permission);
  if (user?.roleKey === 'super_admin') return permissions.includes('*');
  return false;
}

// Route guard. Runs before rate limiting and before any body parsing, so a
// refused request never consumes a quota slot or has a file buffered.
export function requireHrRecordAccess(permission) {
  if (!KNOWN.has(permission)) throw new Error(`Unknown HR record permission "${permission}".`);
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Not authenticated.'));
    if (!hasHrRecordAccess(req.user, permission)) {
      return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have access to employee records.'));
    }
    return next();
  };
}
