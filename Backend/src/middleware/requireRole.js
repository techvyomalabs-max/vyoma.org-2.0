import { ApiError } from '../utils/apiResponse.js';

// Must run after requireAuth. Two guards, both reading the token's embedded
// snapshot (no DB lookup):
// - requireRole(...keys): exact role match, e.g. requireRole('super_admin').
// - requirePermission(perm): '*' or an exact 'module:action' string match —
//   the data-driven half of Phase 2 Decision D8, so future roles narrower
//   than "admin" don't need new middleware, only a new Role document.
export function requireRole(...allowedRoleKeys) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Not authenticated.'));
    if (!allowedRoleKeys.includes(req.user.roleKey)) {
      return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have access to this resource.'));
    }
    return next();
  };
}

// requireAnyPermission(...perms): passes when the caller holds '*' or ANY of
// the listed exact permissions. Lets a route accept an existing broad
// permission (core roles, unchanged) OR a narrower department permission,
// with the controller then applying the department's data scope. The list
// is validated once, when the route is defined: an empty list or a
// wildcard entry is a configuration error, never an open route.
export function requireAnyPermission(...permissions) {
  if (permissions.length === 0) {
    throw new Error('requireAnyPermission() needs at least one permission.');
  }
  for (const permission of permissions) {
    if (typeof permission !== 'string' || !permission || permission.includes('*')) {
      throw new Error(`requireAnyPermission(): invalid permission "${permission}".`);
    }
  }
  const allowed = Object.freeze([...permissions]);
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Not authenticated.'));
    const held = req.user.permissions || [];
    if (!held.includes('*') && !allowed.some((permission) => held.includes(permission))) {
      return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
    }
    return next();
  };
}

export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Not authenticated.'));
    const perms = req.user.permissions || [];
    if (!perms.includes('*') && !perms.includes(permission)) {
      return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
    }
    return next();
  };
}
