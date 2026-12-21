import { DonationSchemeModel } from './donationScheme.model.js';
import { SCHEME_PROPOSABLE_FIELDS, SCHEME_VERSION_FIELDS, schemeState } from './donationSchemeChanges.js';
import { ChangeRequestModel } from '../approvals/changeRequest.model.js';
import { targetVersion } from '../approvals/approvalTargets.js';
import { departmentOf } from '../auth/departmentScopes.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';

// Finance donation scheme management.
//
// Finance never writes a scheme. GET /admin/donations/schemes/manage gives a
// Finance session holding donation-schemes:manage the proposable fields of
// every scheme, the base version a proposal is bound to, and any request
// already awaiting review. A change is then submitted as an approval request
// (POST /admin/approval-requests, targetKey 'finance.donation-scheme',
// targetRef = the scheme slug) and applied only after a Super Admin approves
// that exact proposal against that exact version.
//
// The existing core scheme writes (POST/PATCH /admin/donations/schemes)
// stay core-only: they require donations:write, which no department role
// can hold, and refuseDepartmentRoles additionally refuses every department
// role before the permission check, whatever permissions its session
// carries.

export const SCHEME_TARGET_KEY = 'finance.donation-scheme';
export const SCHEME_MANAGE_PERMISSION = 'donation-schemes:manage';
const MAX_SCHEMES = 500;

const forbidden = () => new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.');

// Core scheme writes: department roles are refused outright. Core roles
// continue to the existing permission check and handler unchanged.
export function refuseDepartmentRoles(req, _res, next) {
  if (departmentOf(req.user?.roleKey)) return next(forbidden());
  return next();
}

// Only the Finance department role, and only with the exact permission
// (a wildcard on a department session does not count).
export function requireSchemeManagement(req, _res, next) {
  const permissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
  if (departmentOf(req.user?.roleKey) !== 'finance' || !permissions.includes(SCHEME_MANAGE_PERMISSION)) return next(forbidden());
  return next();
}

// GET /api/v1/admin/donations/schemes/manage
export async function listSchemesForManagement(req, res, next) {
  try {
    if (Object.keys(req.query || {}).length) throw new ApiError(422, 'VALIDATION_ERROR', 'Query parameters are not accepted.');
    const projection = Object.fromEntries(SCHEME_VERSION_FIELDS.map((f) => [f, 1]));
    const docs = await DonationSchemeModel.collection.find({}, { projection }).sort({ displayOrder: 1, slug: 1 }).limit(MAX_SCHEMES).toArray();
    const active = await ChangeRequestModel.find(
      { targetKey: SCHEME_TARGET_KEY, status: { $in: ['pending', 'applying'] } },
      { targetRef: 1, status: 1, createdAt: 1, requestedByEmail: 1 }
    ).lean();
    const activeBySlug = new Map(active.map((r) => [r.targetRef, r]));
    const items = docs.map((doc) => {
      const state = schemeState(doc);
      const request = activeBySlug.get(doc.slug);
      return {
        slug: doc.slug,
        ...Object.fromEntries(SCHEME_PROPOSABLE_FIELDS.map((f) => [f, state[f]])),
        baseVersion: targetVersion(SCHEME_TARGET_KEY, state),
        activeRequest: request
          ? { _id: request._id, status: request.status, createdAt: request.createdAt, requestedByEmail: request.requestedByEmail }
          : null,
      };
    });
    return sendSuccess(res, { proposableFields: [...SCHEME_PROPOSABLE_FIELDS], schemes: items });
  } catch (err) {
    return next(err);
  }
}
