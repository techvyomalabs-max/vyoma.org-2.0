import { UserModel } from './user.model.js';
import { RoleModel } from './role.model.js';
import { hashPassword } from './auth.service.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import { ASSIGNABLE_ROLE_KEYS, isAssignableRoleKey } from './assignableRoles.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Fields a client must never set when creating an account: permissions come
// only from the assigned role, MFA policy only from the role and the
// account's own enrolment, and status and credentials only from the server.
const SERVER_CONTROLLED_FIELDS = Object.freeze([
  'permissions', 'mfaRequired', 'mfaEnabled', 'mfaSecret', 'mfaPendingSecret', 'mfaRecoveryCodesHashed',
  'passwordHash', 'status', 'refreshTokenVersion', 'failedLoginAttempts', 'lockedUntil',
]);

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toSafeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    roleKey: user.roleKey,
    status: user.status,
    mfaEnabled: user.mfaEnabled,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

// GET /api/v1/admin/users — Super Admin only. `?q=` (Phase F, D-F2) is an
// optional case-insensitive search over name/email only — both already
// safe, non-sensitive fields returned by toSafeUser(). Omitting it preserves
// the exact prior behavior (empty filter, same pagination).
export async function listUsers(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

    const filter = {};
    if (req.query.q && typeof req.query.q === 'string' && req.query.q.trim()) {
      const q = escapeRegex(req.query.q.trim());
      filter.$or = [{ name: new RegExp(q, 'i') }, { email: new RegExp(q, 'i') }];
    }

    const [items, total] = await Promise.all([
      UserModel.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      UserModel.countDocuments(filter),
    ]);

    return sendSuccess(res, items.map(toSafeUser), { meta: { page, limit, total } });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/users — Super Admin only (route-level requireRole).
// Routine account creation may assign only the Admin (Sub Admin) role or a
// department role (assignableRoles.js, derived from the canonical role
// definitions); Super Admin and any other role are refused. The chosen role
// must also exist in the Role collection. Permissions and MFA settings are
// never accepted from the client: they come from the role record.
export async function createUser(req, res, next) {
  try {
    const body = req.body || {};
    const { name, email, password, roleKey } = body;
    const supplied = SERVER_CONTROLLED_FIELDS.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
    if (supplied.length) {
      throw new ApiError(
        422,
        'VALIDATION_ERROR',
        'Permissions, MFA settings and account status cannot be set when creating an account.',
        Object.fromEntries(supplied.map((field) => [field, 'Not accepted.']))
      );
    }
    const fieldErrors = {};

    if (!name || typeof name !== 'string' || !name.trim()) fieldErrors.name = 'Name is required.';
    if (!email || typeof email !== 'string' || !EMAIL_RE.test(email.trim())) fieldErrors.email = 'A valid email is required.';
    if (!password || typeof password !== 'string' || password.length < 10) {
      fieldErrors.password = 'Password must be at least 10 characters.';
    }
    if (!roleKey || typeof roleKey !== 'string') fieldErrors.roleKey = 'roleKey is required.';

    if (Object.keys(fieldErrors).length) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fieldErrors);
    }

    const requestedRole = roleKey.toLowerCase().trim();
    if (requestedRole === 'super_admin') {
      throw new ApiError(422, 'ROLE_NOT_ASSIGNABLE', 'Super Admin accounts cannot be created here.', { roleKey: 'Choose Sub Admin or a department role.' });
    }
    if (!isAssignableRoleKey(requestedRole)) {
      throw new ApiError(422, 'ROLE_NOT_ASSIGNABLE', `Unsupported role "${roleKey}".`, { roleKey: `Choose one of: ${ASSIGNABLE_ROLE_KEYS.join(', ')}.` });
    }

    // Database role validation is kept: the role must also be provisioned.
    const role = await RoleModel.findOne({ key: requestedRole });
    if (!role) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Unknown role "${roleKey}".`, { roleKey: 'Unknown role.' });
    }

    let user;
    try {
      user = await UserModel.create({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        passwordHash: await hashPassword(password),
        roleKey: role.key,
        status: 'active',
      });
    } catch (err) {
      if (err.code === 11000) {
        throw new ApiError(409, 'EMAIL_IN_USE', 'A user with this email already exists.');
      }
      throw err;
    }

    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'users.created',
      targetType: 'User',
      targetId: user._id,
      details: { email: user.email, roleKey: user.roleKey },
      req,
    });
    return sendSuccess(res, toSafeUser(user), { status: 201 });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/v1/admin/users/:id/disable — Super Admin only. Soft-disable:
// flips status and immediately invalidates any outstanding refresh token, so
// a disabled account can't keep using an already-issued session.
export async function disableUser(req, res, next) {
  try {
    const { id } = req.params;
    if (String(id) === String(req.user.id)) {
      throw new ApiError(400, 'CANNOT_DISABLE_SELF', 'You cannot disable your own account.');
    }

    const user = await UserModel.findById(id);
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');

    user.status = 'disabled';
    user.refreshTokenVersion += 1;
    await user.save();

    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'users.disabled',
      targetType: 'User',
      targetId: user._id,
      req,
    });
    return sendSuccess(res, toSafeUser(user));
  } catch (err) {
    next(err);
  }
}

// PATCH /api/v1/admin/users/:id/enable — Super Admin only (Phase F, D-F1).
// The exact reverse of disableUser's status flip, and nothing more: does
// NOT touch password/MFA/recovery-code state (an admin re-enabling an
// account must never silently reset how its owner authenticates), and does
// NOT bump refreshTokenVersion (there is nothing to invalidate — re-enabling
// restores access, it doesn't need to kill a session). Only ever re-enables
// an account that is actually disabled, so this can't be used as a no-op
// "touch" on an already-active account.
export async function enableUser(req, res, next) {
  try {
    const { id } = req.params;
    const user = await UserModel.findById(id);
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
    if (user.status !== 'disabled') {
      throw new ApiError(400, 'USER_NOT_DISABLED', 'Only a disabled account can be re-enabled.');
    }

    user.status = 'active';
    await user.save();

    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'users.enabled',
      targetType: 'User',
      targetId: user._id,
      req,
    });
    return sendSuccess(res, toSafeUser(user));
  } catch (err) {
    next(err);
  }
}
