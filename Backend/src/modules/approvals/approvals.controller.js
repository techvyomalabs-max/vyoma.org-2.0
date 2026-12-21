import { ChangeRequestModel, CHANGE_REQUEST_STATUSES } from './changeRequest.model.js';
import { APPROVAL_TARGETS } from './approvalTargets.js';
import { isSchemeSlug } from '../donations/donationSchemeChanges.js';
import {
  createChangeRequest,
  requestScopeFilter,
  getScopedRequest,
  cancelChangeRequest,
  approveChangeRequest,
  rejectChangeRequest,
  currentStateForReview,
} from './approval.service.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { departmentOf } from '../auth/departmentScopes.js';

// Approval request API. Identity, department, status and reviewer are
// always taken from the authenticated session and the stored request --
// never from the client.
//
// Access:
//   reviewer   -- the super_admin role only (Admin keeps its direct edits
//                 but never gains approval authority);
//   department -- a department role holding at least one change-request
//                 permission (donation-schemes:manage counts: Finance
//                 scheme changes are change requests); scope = its
//                 department's requests for the targets its permissions
//                 cover.

const CHANGE_REQUEST_PERMISSIONS = Object.freeze(['cms:change-request', 'settings:finance:change-request', 'settings:marketing:change-request', 'donation-schemes:manage']);
const LIST_PARAMS = Object.freeze(['page', 'limit', 'status', 'targetKey', 'targetRef', 'department']);
const REQUEST_DEPARTMENTS = Object.freeze(['finance', 'marketing', 'hr']);

export function approvalAccessFor(user) {
  if (user?.roleKey === 'super_admin') return { kind: 'reviewer' };
  const department = departmentOf(user?.roleKey);
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  if (department && permissions.some((p) => CHANGE_REQUEST_PERMISSIONS.includes(p))) {
    return { kind: 'department', department, permissions };
  }
  return { kind: 'denied' };
}

export function resolveApprovalAccess({ reviewerOnly = false, departmentOnly = false } = {}) {
  return (req, res, next) => {
    const access = approvalAccessFor(req.user);
    if (access.kind === 'denied' || (reviewerOnly && access.kind !== 'reviewer') || (departmentOnly && access.kind !== 'department')) {
      return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
    }
    req.approvalAccess = access;
    return next();
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function allowOnlyBodyFields(body, allowed) {
  if (body !== undefined && !isPlainObject(body)) throw new ApiError(422, 'VALIDATION_ERROR', 'A JSON object body is required.');
  const extra = Object.keys(body || {}).filter((key) => !allowed.includes(key)).sort();
  if (extra.length) throw new ApiError(422, 'VALIDATION_ERROR', `Unexpected fields: ${extra.join(', ')}.`, { unexpectedFields: extra });
}

function rejectQuery(req) {
  if (Object.keys(req.query || {}).length) throw new ApiError(422, 'VALIDATION_ERROR', 'Query parameters are not accepted.');
}

function view(request) {
  return {
    _id: request._id,
    targetKey: request.targetKey,
    ...(request.targetRef ? { targetRef: request.targetRef } : {}),
    department: request.department,
    status: request.status,
    proposedValue: request.proposedValue,
    proposalFingerprint: request.proposalFingerprint,
    baseVersion: request.baseVersion,
    requestedByEmail: request.requestedByEmail,
    createdAt: request.createdAt,
    reviewedAt: request.reviewedAt,
    appliedAt: request.appliedAt,
    staleReason: request.staleReason,
    decisionNote: request.decisionNote,
  };
}

const actorOf = (req) => ({ id: req.user.id, email: req.user.email, permissions: req.user.permissions || [] });

// POST /api/v1/admin/approval-requests -- department roles only.
export async function createRequestHandler(req, res, next) {
  try {
    rejectQuery(req);
    allowOnlyBodyFields(req.body, ['targetKey', 'targetRef', 'proposedValue', 'baseVersion']);
    const { targetKey, targetRef, proposedValue, baseVersion } = req.body || {};
    if (typeof targetKey !== 'string') throw new ApiError(422, 'VALIDATION_ERROR', 'targetKey is required.');
    if (!Object.prototype.hasOwnProperty.call(req.body, 'proposedValue')) throw new ApiError(422, 'VALIDATION_ERROR', 'proposedValue is required.');
    if (baseVersion !== undefined && (typeof baseVersion !== 'string' || !/^[0-9a-f]{64}$/.test(baseVersion))) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'baseVersion must be a version token.');
    }
    const request = await createChangeRequest({
      user: actorOf(req),
      department: req.approvalAccess.department,
      targetKey,
      targetRef,
      proposedValue,
      clientBaseVersion: baseVersion,
      req,
    });
    return sendSuccess(res, view(request), { status: 201 });
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/approval-requests
export async function listRequestsHandler(req, res, next) {
  try {
    const unexpected = Object.keys(req.query || {}).filter((key) => !LIST_PARAMS.includes(key));
    if (unexpected.length) throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.sort().join(', ')}.`);
    const status = expectScalarQueryParam(req.query.status, 'status');
    const targetKey = expectScalarQueryParam(req.query.targetKey, 'targetKey');
    if (status !== undefined && !CHANGE_REQUEST_STATUSES.includes(status)) throw new ApiError(422, 'VALIDATION_ERROR', 'Unknown status.');
    if (targetKey !== undefined && !Object.prototype.hasOwnProperty.call(APPROVAL_TARGETS, targetKey)) throw new ApiError(422, 'VALIDATION_ERROR', 'Unknown targetKey.');
    const targetRef = expectScalarQueryParam(req.query.targetRef, 'targetRef');
    if (targetRef !== undefined && !isSchemeSlug(targetRef)) throw new ApiError(422, 'VALIDATION_ERROR', 'targetRef must be a scheme slug.');
    // Optional department filter (reviewer screens). Always combined with the
    // caller's own scope, so it can only narrow results.
    const department = expectScalarQueryParam(req.query.department, 'department');
    if (department !== undefined && !REQUEST_DEPARTMENTS.includes(department)) throw new ApiError(422, 'VALIDATION_ERROR', 'Unknown department.');
    const page = Math.max(1, Number(expectScalarQueryParam(req.query.page, 'page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(expectScalarQueryParam(req.query.limit, 'limit')) || 50));

    const filter = {
      $and: [requestScopeFilter(req.approvalAccess), ...(status ? [{ status }] : []), ...(targetKey ? [{ targetKey }] : []), ...(targetRef ? [{ targetRef }] : []), ...(department ? [{ department }] : [])],
    };
    const [items, total] = await Promise.all([
      ChangeRequestModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      ChangeRequestModel.countDocuments(filter),
    ]);
    return sendSuccess(res, items.map(view), { meta: { page, limit, total } });
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/approval-requests/:id -- reviewers also get the current
// target value and whether the request still matches it.
export async function getRequestHandler(req, res, next) {
  try {
    rejectQuery(req);
    const request = await getScopedRequest(req.approvalAccess, req.params.id);
    const body = view(request);
    if (req.approvalAccess.kind === 'reviewer') {
      const review = await currentStateForReview(request);
      body.currentValue = review.current;
      body.isCurrent = review.isCurrent;
    }
    return sendSuccess(res, body);
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/approval-requests/:id/cancel
export async function cancelRequestHandler(req, res, next) {
  try {
    rejectQuery(req);
    allowOnlyBodyFields(req.body, []);
    const request = await cancelChangeRequest({ access: req.approvalAccess, user: actorOf(req), id: req.params.id, req });
    return sendSuccess(res, view(request));
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/approval-requests/:id/approve -- Super Admin only.
export async function approveRequestHandler(req, res, next) {
  try {
    rejectQuery(req);
    allowOnlyBodyFields(req.body, ['proposalFingerprint']);
    const request = await approveChangeRequest({ reviewer: actorOf(req), id: req.params.id, fingerprint: req.body?.proposalFingerprint, req });
    return sendSuccess(res, view(request));
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/approval-requests/:id/reject -- Super Admin only.
export async function rejectRequestHandler(req, res, next) {
  try {
    rejectQuery(req);
    allowOnlyBodyFields(req.body, ['proposalFingerprint', 'note']);
    const request = await rejectChangeRequest({ reviewer: actorOf(req), id: req.params.id, fingerprint: req.body?.proposalFingerprint, note: req.body?.note, req });
    return sendSuccess(res, view(request));
  } catch (err) {
    next(err);
  }
}
