import { verifyAccessToken } from '../modules/auth/auth.service.js';
import { UserModel } from '../modules/auth/user.model.js';
import { RoleModel } from '../modules/auth/role.model.js';
import { effectivePermissions, isDepartmentRole } from '../modules/auth/departmentAccess.js';
import { isDepartmentRolloutEnabled, departmentAccessInactiveError } from '../modules/auth/departmentRollout.js';
import { ApiError } from '../utils/apiResponse.js';

// LLD Section 16: role-guard middleware. Reads the access token from
// Authorization: Bearer <token> and attaches { id, email, roleKey, permissions }
// to req.user. The role/permission snapshot itself still comes from the
// token (see auth.service.signAccessToken) — no DB round trip for that part.
//
// One DB check remains necessary: whether the account is still 'active'.
// Without it, a Super Admin disabling a user has no effect until that user's
// already-issued access token naturally expires (up to its ~15min TTL) —
// confirmed as a real gap during a Phase 2 Week 2 production-readiness
// checkpoint (disabling didn't revoke an already-issued access token, only
// the refresh token). A single indexed lookup on _id is the
// smallest fix that closes this without a second auth mechanism (e.g. a
// revocation/blocklist store) or giving up the stateless-access-token design.
export async function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new ApiError(401, 'UNAUTHENTICATED', 'Missing or malformed Authorization header.'));
  }

  try {
    const payload = verifyAccessToken(token);
    // signAccessToken never sets `purpose` -- only the intermediate,
    // narrowly-scoped tokens (mfa_pending, mfa_enrollment) do. Both are
    // signed with this same secret, so without this check either one would
    // otherwise verify successfully here and be treated as a real session.
    if (payload.purpose) {
      return next(new ApiError(401, 'UNAUTHENTICATED', 'Access token is invalid or expired.'));
    }
    // Same single indexed lookup as before; it now also returns the
    // account's current roleKey (no other field) for the department check
    // below.
    const account = await UserModel.findOne({ _id: payload.sub, status: 'active' }, { roleKey: 1 }).lean();
    if (!account) {
      return next(new ApiError(401, 'UNAUTHENTICATED', 'This account is no longer active.'));
    }

    let permissions = payload.permissions || [];

    // Department sessions only (core-role sessions are unchanged): the
    // token's permission snapshot is never trusted. Permissions are re-read
    // from the stored role on every request and capped to the approved
    // definition, so a stale or previously issued token can neither keep a
    // permission that was removed nor carry one outside the definition.
    // A token whose role no longer matches the account's current role --
    // including a core-role token held by an account moved to a department
    // role -- is rejected and the user must sign in again.
    if (isDepartmentRole(account.roleKey) || isDepartmentRole(payload.roleKey)) {
      if (account.roleKey !== payload.roleKey) {
        return next(new ApiError(401, 'UNAUTHENTICATED', 'Your administrator role has changed. Please sign in again.'));
      }
      // SEC-001: while department access is inactive, no department session
      // is accepted, whatever permissions its token carries.
      if (!isDepartmentRolloutEnabled()) return next(departmentAccessInactiveError());
      const role = await RoleModel.findOne({ key: account.roleKey }, { permissions: 1 }).lean();
      permissions = effectivePermissions(account.roleKey, role?.permissions);
    }

    req.user = { id: payload.sub, email: payload.email, roleKey: payload.roleKey, permissions };
    return next();
  } catch {
    return next(new ApiError(401, 'UNAUTHENTICATED', 'Access token is invalid or expired.'));
  }
}
