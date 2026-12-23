import { UserModel } from './user.model.js';
import { RoleModel } from './role.model.js';
import { ApiError, sendSuccess } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import { sendMail } from '../../services/mailer.js';
import { env } from '../../config/env.js';
import {
  hashPassword,
  verifyPassword,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  signMfaPendingToken,
  verifyMfaPendingToken,
  signMfaEnrollmentToken,
  verifyMfaEnrollmentToken,
  generateTotpSecret,
  totpKeyUri,
  verifyTotp,
  generateRecoveryCodes,
  hashRecoveryCodes,
  matchAndConsumeRecoveryCode,
  generateResetToken,
  hashResetToken,
} from './auth.service.js';
import { effectiveMfaRequired, isMfaEnrolmentPermitted } from './departmentAccess.js';
import { isDepartmentAccessInactive, departmentAccessInactiveError } from './departmentRollout.js';
import { departmentOf } from './departmentScopes.js';

// SEC-001: refuses a department account while department access is inactive.
// Called only AFTER the credential (password, MFA code or refresh token) has
// been verified, so it never reveals the account type to anyone else.
async function refuseInactiveDepartmentAccess(user, req, stage) {
  if (!isDepartmentAccessInactive(user.roleKey)) return;
  await recordAudit({ actor: user, action: 'auth.department_access_inactive', details: { roleKey: user.roleKey, stage }, req });
  throw departmentAccessInactiveError();
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const REFRESH_COOKIE_NAME = 'vyoma_refresh';

// Department administrator roles never use MFA (see departmentAccess.js).
// Called by every MFA enrolment/activation endpoint after the account has
// been resolved and before anything is written to it. Existing MFA state on
// such an account is left untouched.
async function denyMfaEnrolmentForDepartmentRole(user, req) {
  if (isMfaEnrolmentPermitted(user.roleKey)) return;
  await recordAudit({ actor: user, action: 'auth.mfa_enrollment_denied', details: { roleKey: user.roleKey }, req });
  throw new ApiError(403, 'MFA_NOT_PERMITTED_FOR_ROLE', 'Multi-factor authentication enrolment is not available for this administrator role.');
}

// Identity attributes only (no maxAge) -- shared by both setting the cookie
// (issueSession, with maxAge added) and clearing it (logout, as-is). Express
// 4.x's clearCookie computes Expires from a passed maxAge instead of forcing
// an immediate past expiry (it logs its own deprecation warning for this),
// so logout must never receive maxAge here.
// Task 7T.3 (Fix 2): `secure` was `env.nodeEnv === 'production'` -- staging
// is served over real HTTPS too (see Backend/STAGING.md), so a staging
// cookie was being issued WITHOUT the Secure flag despite the connection
// already being HTTPS, a real (if narrower) hardening gap. Excluding only
// 'development' (where the app is typically served over plain HTTP)
// closes this for staging with no change to production's existing
// behavior. HttpOnly is unchanged -- still always true.
//
// SameSite is deliberately left at 'lax' here, not changed to 'none': this
// project's current architecture (Vercel frontend + a planned Render
// backend) has refreshCookieAttributes() working correctly today only when
// both are placed under the same registrable parent domain (e.g. both under
// *.vyoma.org) -- Lax cookies ARE sent on cross-subdomain requests, just not
// on genuinely cross-SITE ones. If the frontend and backend ever end up on
// different registrable domains instead (e.g. a Vercel-assigned domain
// talking to a Render-assigned domain), SameSite=Lax will silently stop
// attaching this cookie to cross-site fetch/XHR calls, breaking session
// persistence with no visible error. Resolving that requires an explicit
// decision -- either keep both services on custom subdomains of one parent
// domain (no code change needed), or deliberately move to SameSite=None
// (which also requires Secure=true, already satisfied here, AND a real
// CSRF-protection mechanism to replace the cross-site request protection
// SameSite=Lax currently provides for free -- confirmed by inspection that
// this codebase has no separate CSRF token mechanism today. That decision is
// out of scope for this fix.
// Exported (Task 7T.3) so its environment-dependent attributes can be
// regression-tested directly, without needing a full login/logout HTTP
// round-trip (which would require a real or disposable database) just to
// observe a pure, side-effect-free function of env.nodeEnv.
export function refreshCookieAttributes() {
  return {
    httpOnly: true,
    secure: env.nodeEnv !== 'development',
    sameSite: 'lax',
    path: '/api/v1/auth',
  };
}

function refreshCookieOptions() {
  return { ...refreshCookieAttributes(), maxAge: env.auth.refreshTokenTtlDays * 24 * 60 * 60 * 1000 };
}

async function issueSession(res, user, role) {
  const accessToken = signAccessToken(user, role);
  const refreshToken = signRefreshToken(user);
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions());
  return { accessToken, user: { id: user._id, name: user.name, email: user.email, roleKey: user.roleKey, mfaEnabled: user.mfaEnabled } };
}

// POST /api/v1/auth/login
export async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Email and password are required.');
    }

    const user = await UserModel.findOne({ email: String(email).toLowerCase().trim() });
    // Same generic error whether the account doesn't exist or the password is
    // wrong — do not leak which one to an unauthenticated caller.
    const invalidCredentials = () => new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');

    if (!user || user.status !== 'active') {
      await recordAudit({ action: 'auth.login_failed', details: { email, reason: 'no_such_active_user' }, req });
      throw invalidCredentials();
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await recordAudit({ actor: user, action: 'auth.login_blocked_locked', req });
      throw new ApiError(423, 'ACCOUNT_LOCKED', 'This account is temporarily locked due to repeated failed sign-ins.');
    }

    const passwordOk = await verifyPassword(password, user.passwordHash);
    if (!passwordOk) {
      user.failedLoginAttempts += 1;
      if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
        user.lockedUntil = new Date(Date.now() + LOCK_DURATION_MS);
        user.failedLoginAttempts = 0;
      }
      await user.save();
      await recordAudit({ actor: user, action: 'auth.login_failed', details: { reason: 'bad_password' }, req });
      throw invalidCredentials();
    }

    user.failedLoginAttempts = 0;
    user.lockedUntil = null;

    if (isDepartmentAccessInactive(user.roleKey)) {
      await user.save();
      await refuseInactiveDepartmentAccess(user, req, 'login');
    }

    const role = await RoleModel.findOne({ key: user.roleKey });

    if (user.mfaEnabled) {
      await user.save();
      const mfaToken = signMfaPendingToken(user);
      return sendSuccess(res, { mfaRequired: true, mfaToken });
    }

    // Role.mfaRequired (e.g. super_admin) but this account hasn't enrolled
    // yet: never issue a full session (and never call issueSession, so no
    // refresh cookie is set either). Instead hand back a narrowly-scoped
    // enrollment token that only POST /mfa/enroll/setup|verify accept.
    if (effectiveMfaRequired(user.roleKey, role)) {
      await user.save();
      const enrollmentToken = signMfaEnrollmentToken(user);
      await recordAudit({ actor: user, action: 'auth.mfa_enrollment_required', req });
      return sendSuccess(res, { mfaEnrollmentRequired: true, enrollmentToken });
    }

    user.lastLoginAt = new Date();
    await user.save();
    const session = await issueSession(res, user, role);
    await recordAudit({ actor: user, action: 'auth.login', req });
    return sendSuccess(res, session);
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/login/mfa
export async function loginMfa(req, res, next) {
  try {
    const { mfaToken, code, recoveryCode } = req.body || {};
    if (!mfaToken || (!code && !recoveryCode)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'mfaToken and a TOTP code or recovery code are required.');
    }

    let payload;
    try {
      payload = verifyMfaPendingToken(mfaToken);
    } catch {
      throw new ApiError(401, 'MFA_TOKEN_INVALID', 'This sign-in attempt has expired. Please log in again.');
    }

    const user = await UserModel.findById(payload.sub);
    if (!user || user.status !== 'active' || !user.mfaEnabled) {
      throw new ApiError(401, 'MFA_TOKEN_INVALID', 'This sign-in attempt is no longer valid.');
    }

    let ok = false;
    if (code) {
      ok = verifyTotp(user.mfaSecret, code);
    } else {
      ok = await matchAndConsumeRecoveryCode(user, recoveryCode);
    }

    if (!ok) {
      await recordAudit({ actor: user, action: 'auth.mfa_failed', req });
      throw new ApiError(401, 'MFA_INVALID', 'Invalid authentication code.');
    }

    await refuseInactiveDepartmentAccess(user, req, 'login-mfa');
    user.lastLoginAt = new Date();
    await user.save();
    const role = await RoleModel.findOne({ key: user.roleKey });
    const session = await issueSession(res, user, role);
    await recordAudit({ actor: user, action: 'auth.login', details: { via: recoveryCode ? 'recovery_code' : 'totp' }, req });
    return sendSuccess(res, session);
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/refresh
export async function refresh(req, res, next) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'No refresh token present.');

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Refresh token is invalid or expired.');
    }

    const user = await UserModel.findById(payload.sub);
    if (!user || user.status !== 'active' || user.refreshTokenVersion !== payload.v) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'This session is no longer valid.');
    }
    await refuseInactiveDepartmentAccess(user, req, 'refresh');

    const role = await RoleModel.findOne({ key: user.roleKey });
    // Defense in depth: under the current login() flow a refresh cookie is
    // never issued to an account pending mandatory MFA enrollment in the
    // first place, but this closes the same gap for any refresh token that
    // may have been issued before this check existed.
    if (effectiveMfaRequired(user.roleKey, role) && !user.mfaEnabled) {
      throw new ApiError(401, 'MFA_ENROLLMENT_REQUIRED', 'Mandatory MFA enrollment was not completed. Please log in again.');
    }
    const session = await issueSession(res, user, role);
    return sendSuccess(res, session);
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/logout
//
// Task 7D.5 fix: previously only cleared the refresh cookie client-side and
// never invalidated the refresh token server-side (unlike resetPassword()/
// changePassword()/mfaDisable() below, which all correctly bump
// refreshTokenVersion). Since /auth/refresh accepts any token whose `v`
// still matches the user's current refreshTokenVersion, the old refresh
// token value remained fully valid to mint new sessions after "logout"
// until its own multi-day TTL expired -- anyone who already held the raw
// cookie value through a non-XSS channel (shared device, copied browser
// profile, a proxy/log exposure) could keep using it. This route
// deliberately has no requireAuth (a client whose access token already
// expired must still be able to log out), so the refresh cookie itself --
// not req.user -- is the only way to identify whose session to invalidate;
// an absent, invalid, or already-expired refresh token is not an error
// here, it just means there is nothing left to invalidate.
export async function logout(req, res, next) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (token) {
      try {
        const payload = verifyRefreshToken(token);
        await UserModel.updateOne({ _id: payload.sub, refreshTokenVersion: payload.v }, { $inc: { refreshTokenVersion: 1 } });
      } catch {
        // Already invalid/expired, or a concurrent logout/rotation already
        // bumped the version -- nothing left to invalidate, not an error.
      }
    }
    res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieAttributes());
    return sendSuccess(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/auth/me
export async function me(req, res, next) {
  try {
    const user = await UserModel.findById(req.user.id);
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
    // Additive (D-P1): the EFFECTIVE permissions the backend enforces for this
    // session -- requireAuth's live, capped department permissions, or the
    // core session's permissions -- never the raw stored role record. For
    // display decisions only; every API still authorises on the server.
    return sendSuccess(res, {
      id: user._id,
      name: user.name,
      email: user.email,
      roleKey: user.roleKey,
      mfaEnabled: user.mfaEnabled,
      department: departmentOf(user.roleKey),
      permissions: [...new Set(Array.isArray(req.user.permissions) ? req.user.permissions : [])].sort(),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/mfa/setup
export async function mfaSetup(req, res, next) {
  try {
    const user = await UserModel.findById(req.user.id);
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
    await denyMfaEnrolmentForDepartmentRole(user, req);

    const secret = generateTotpSecret();
    user.mfaPendingSecret = secret;
    await user.save();

    return sendSuccess(res, { otpauthUri: totpKeyUri(user.email, secret), secret });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/mfa/verify
export async function mfaVerify(req, res, next) {
  try {
    const { code } = req.body || {};
    const user = await UserModel.findById(req.user.id);
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
    await denyMfaEnrolmentForDepartmentRole(user, req);
    if (!user.mfaPendingSecret) {
      throw new ApiError(400, 'MFA_SETUP_NOT_STARTED', 'Call mfa/setup first.');
    }

    if (!verifyTotp(user.mfaPendingSecret, code)) {
      throw new ApiError(401, 'MFA_INVALID', 'Invalid authentication code.');
    }

    const recoveryCodes = generateRecoveryCodes();
    user.mfaSecret = user.mfaPendingSecret;
    user.mfaPendingSecret = null;
    user.mfaEnabled = true;
    user.mfaRecoveryCodesHashed = await hashRecoveryCodes(recoveryCodes);
    await user.save();

    await recordAudit({ actor: user, action: 'auth.mfa_enabled', req });
    // Recovery codes are shown exactly once — only the hashes are persisted.
    return sendSuccess(res, { mfaEnabled: true, recoveryCodes });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/mfa/enroll/setup — body: { enrollmentToken }. Breaks the
// deadlock a fully-enforced mandatory MFA requirement would otherwise create
// (requireAuth-gated mfa/setup needs a real session, but a mandatory-MFA
// account is never issued one): this is the same shape as mfa/setup, but
// authorized by the narrowly-scoped enrollment token from login() instead of
// a real session, and usable only before enrollment completes.
export async function mfaEnrollSetup(req, res, next) {
  try {
    const { enrollmentToken } = req.body || {};
    if (!enrollmentToken) throw new ApiError(422, 'VALIDATION_ERROR', 'enrollmentToken is required.');

    let payload;
    try {
      payload = verifyMfaEnrollmentToken(enrollmentToken);
    } catch {
      throw new ApiError(401, 'MFA_ENROLLMENT_TOKEN_INVALID', 'This enrollment attempt has expired. Please log in again.');
    }

    const user = await UserModel.findById(payload.sub);
    if (!user || user.status !== 'active') {
      throw new ApiError(401, 'MFA_ENROLLMENT_TOKEN_INVALID', 'This enrollment attempt is no longer valid.');
    }
    await denyMfaEnrolmentForDepartmentRole(user, req);
    if (user.mfaEnabled) {
      throw new ApiError(409, 'MFA_ALREADY_ENABLED', 'MFA is already enabled for this account.');
    }

    const secret = generateTotpSecret();
    user.mfaPendingSecret = secret;
    await user.save();

    return sendSuccess(res, { otpauthUri: totpKeyUri(user.email, secret), secret });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/mfa/enroll/verify — body: { enrollmentToken, code }.
// Completes mandatory enrollment AND finishes the login that was paused for
// it, in one step: only on a valid code does this enable MFA and issue the
// real session + refresh cookie (via issueSession) — exactly like a normal
// login would have, had enrollment not been required.
export async function mfaEnrollVerify(req, res, next) {
  try {
    const { enrollmentToken, code } = req.body || {};
    if (!enrollmentToken || !code) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'enrollmentToken and code are required.');
    }

    let payload;
    try {
      payload = verifyMfaEnrollmentToken(enrollmentToken);
    } catch {
      throw new ApiError(401, 'MFA_ENROLLMENT_TOKEN_INVALID', 'This enrollment attempt has expired. Please log in again.');
    }

    const user = await UserModel.findById(payload.sub);
    if (!user || user.status !== 'active') {
      throw new ApiError(401, 'MFA_ENROLLMENT_TOKEN_INVALID', 'This enrollment attempt is no longer valid.');
    }
    await denyMfaEnrolmentForDepartmentRole(user, req);
    if (user.mfaEnabled) {
      throw new ApiError(409, 'MFA_ALREADY_ENABLED', 'MFA is already enabled for this account.');
    }
    if (!user.mfaPendingSecret) {
      throw new ApiError(400, 'MFA_SETUP_NOT_STARTED', 'Call mfa/enroll/setup first.');
    }

    if (!verifyTotp(user.mfaPendingSecret, code)) {
      await recordAudit({ actor: user, action: 'auth.mfa_enrollment_failed', req });
      throw new ApiError(401, 'MFA_INVALID', 'Invalid authentication code.');
    }

    const recoveryCodes = generateRecoveryCodes();
    user.mfaSecret = user.mfaPendingSecret;
    user.mfaPendingSecret = null;
    user.mfaEnabled = true;
    user.mfaRecoveryCodesHashed = await hashRecoveryCodes(recoveryCodes);
    user.lastLoginAt = new Date();
    await user.save();

    const role = await RoleModel.findOne({ key: user.roleKey });
    const session = await issueSession(res, user, role);
    await recordAudit({ actor: user, action: 'auth.mfa_enrolled', req });
    await recordAudit({ actor: user, action: 'auth.login', details: { via: 'mandatory_mfa_enrollment' }, req });
    // Recovery codes are shown exactly once — only the hashes are persisted.
    return sendSuccess(res, { ...session, recoveryCodes });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/mfa/disable
export async function mfaDisable(req, res, next) {
  try {
    const { password } = req.body || {};
    const user = await UserModel.findById(req.user.id);
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');

    if (!password || !(await verifyPassword(password, user.passwordHash))) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Current password is required to disable MFA.');
    }

    user.mfaEnabled = false;
    user.mfaSecret = null;
    user.mfaPendingSecret = null;
    user.mfaRecoveryCodesHashed = [];
    await user.save();

    await recordAudit({ actor: user, action: 'auth.mfa_disabled', req });
    return sendSuccess(res, { mfaEnabled: false });
  } catch (err) {
    next(err);
  }
}

// FP-01 — the reset link points at the admin Frontend's own
// /admin/reset-password page, which reads ?token= and submits it to
// resetPassword below. `token` is always a 64-char hex string generated by
// generateResetToken() (crypto.randomBytes), never user input, so it needs
// no HTML-escaping here. Exported so tests can exercise this exact
// generation path directly rather than a reimplementation of it (same
// pattern as buildReceiptEmailHtml/buildFormNotificationEmail elsewhere in
// this codebase).
export function buildPasswordResetEmailHtml(token) {
  // env.frontendPublicUrl is already validated and trailing-slash-stripped
  // by resolveFrontendPublicUrl() (src/config/env.js) -- never re-derived
  // from a request header, and never used here unless it already passed
  // that HTTPS-outside-dev validation.
  if (env.frontendPublicUrl) {
    const resetUrl = `${env.frontendPublicUrl}/admin/reset-password?token=${encodeURIComponent(token)}`;
    return `<p>A password reset was requested for this account.</p>
           <p><a href="${resetUrl}">Reset your password</a> (valid for 1 hour).</p>
           <p>If the button/link above doesn't work, copy and paste this URL into your browser:<br>${resetUrl}</p>
           <p>If you did not request this, you can ignore this email.</p>`;
  }
  // FRONTEND_PUBLIC_URL isn't configured for this deployment -- falls back
  // to the original raw-token display rather than sending a broken/missing
  // link. The reset flow still works (the operator/user can paste the raw
  // token manually on the reset page), it just isn't a one-click link.
  return `<p>A password reset was requested for this account.</p>
         <p>Reset token (valid for 1 hour): <code>${token}</code></p>
         <p>If you did not request this, you can ignore this email.</p>`;
}

// The mailer's reason code, or 'unknown' when it is missing or not shaped
// like a code, so free text can never reach the log.
export function passwordResetMailReason(reason) {
  return typeof reason === 'string' && /^[a-z][a-z0-9_]{1,39}$/.test(reason) ? reason : 'unknown';
}

// POST /api/v1/auth/password/forgot
export async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body || {};
    if (!email) throw new ApiError(422, 'VALIDATION_ERROR', 'Email is required.');

    const user = await UserModel.findOne({ email: String(email).toLowerCase().trim(), status: 'active' });
    // Always respond the same way whether or not the account exists, so this
    // endpoint can't be used to enumerate admin emails.
    if (user) {
      const { token, hash } = generateResetToken();
      user.passwordResetTokenHash = hash;
      user.passwordResetExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
      await user.save();

      const mailResult = await sendMail({
        to: user.email,
        subject: 'Reset your Vyoma.org admin password',
        html: buildPasswordResetEmailHtml(token),
      });
      // sendMail() never throws — it returns {sent, reason} even when SMTP
      // is unconfigured or the send itself fails (see mailer.js). The
      // public response below must stay generic either way (no
      // email/account enumeration), so this is server-side-only visibility
      // into a real delivery problem. Never log the recipient address, the
      // token, the user's password, message contents or any mail credential
      // or provider error text — only a fixed line with the mailer's own
      // reason code (for example 'smtp_not_configured' or 'send_failed'),
      // passed through only when it has the shape of such a code, so an
      // operator can notice a genuine outage without this ever becoming a
      // personal-data or security-sensitive log line.
      if (!mailResult.sent) {
        console.error(`[auth] password-reset email not sent. reason=${passwordResetMailReason(mailResult.reason)}`);
      }
      await recordAudit({ actor: user, action: 'auth.password_reset_requested', req });
    }

    return sendSuccess(res, { message: 'If that email exists, a reset link has been sent.' });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/password/reset
export async function resetPassword(req, res, next) {
  try {
    const { token, newPassword } = req.body || {};
    if (!token || !newPassword) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Token and newPassword are required.');
    }
    if (String(newPassword).length < 10) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Password must be at least 10 characters.');
    }

    const tokenHash = hashResetToken(token);
    const user = await UserModel.findOne({ passwordResetTokenHash: tokenHash });
    if (!user || !user.passwordResetExpires || user.passwordResetExpires < new Date()) {
      throw new ApiError(400, 'RESET_TOKEN_INVALID', 'This reset link is invalid or has expired.');
    }

    user.passwordHash = await hashPassword(newPassword);
    user.passwordResetTokenHash = null;
    user.passwordResetExpires = null;
    user.refreshTokenVersion += 1; // invalidate every outstanding session
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();

    await recordAudit({ actor: user, action: 'auth.password_reset_completed', req });
    return sendSuccess(res, { message: 'Password has been reset. Please log in again.' });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/auth/password/change (requireAuth)
export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'currentPassword and newPassword are required.');
    }
    if (String(newPassword).length < 10) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Password must be at least 10 characters.');
    }

    const user = await UserModel.findById(req.user.id);
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
    }

    user.passwordHash = await hashPassword(newPassword);
    user.refreshTokenVersion += 1;
    await user.save();

    await recordAudit({ actor: user, action: 'auth.password_changed', req });
    return sendSuccess(res, { message: 'Password changed. Please log in again.' });
  } catch (err) {
    next(err);
  }
}
