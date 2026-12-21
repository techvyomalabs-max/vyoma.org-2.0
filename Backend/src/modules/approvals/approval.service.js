import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { OPERATION_LEASE_MS, settleRevisionForOperation } from '../content/contentConcurrency.js';
import { ChangeRequestModel } from './changeRequest.model.js';
import {
  APPROVAL_TARGETS,
  targetFor,
  validateProposal,
  readTargetState,
  targetVersion,
  proposalFingerprint,
  isNoOp,
  isAttributablyApplied,
  applyProposal,
  fenceAttempt,
  releaseRequestEvidence,
  isValidTargetRef,
  activeTargetKeyFor,
} from './approvalTargets.js';
import { ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';

// Approval workflow service. Every state change is a single conditional
// update on the request (filter includes the expected current status), so
// concurrent approve / reject / cancel / replay attempts can never both
// succeed. Approval claims the request ('applying') before touching the
// target; the target write is itself conditional on the reviewed base
// version. If the process stops between those steps, the durable
// 'applying' state is resolved by recoverInterruptedApprovals().
//
// Audit entries record actor, request id, target, department and outcome --
// never the proposed value.

const notFound = () => new ApiError(404, 'APPROVAL_REQUEST_NOT_FOUND', 'Approval request not found.');

function parseObjectId(id) {
  if (typeof id !== 'string' || !/^[0-9a-fA-F]{24}$/.test(id)) return null;
  return new mongoose.Types.ObjectId(id);
}

async function audit(actor, action, request, details = {}, req = null) {
  await recordAudit({
    actor,
    action,
    targetType: 'ChangeRequest',
    targetId: request._id,
    details: { targetKey: request.targetKey, ...(request.targetRef ? { targetRef: request.targetRef } : {}), department: request.department, ...details },
    req,
  });
}

// targetRef: for a keyed target (a donation scheme), the slug of the one
// existing record the request changes; absent for every other target.
export async function createChangeRequest({ user, department, targetKey, targetRef, proposedValue, clientBaseVersion, req }) {
  const target = targetFor(targetKey);
  if (!target || target.department !== department || !(user.permissions || []).includes(target.permission)) {
    throw new ApiError(403, 'TARGET_FORBIDDEN', 'Your role cannot request changes to this target.');
  }
  if (!isValidTargetRef(targetKey, targetRef)) {
    throw new ApiError(422, 'VALIDATION_ERROR', target.keyed ? 'targetRef (an existing scheme slug) is required.' : 'targetRef is not accepted for this target.');
  }
  const validation = validateProposal(targetKey, proposedValue);
  if (!validation.ok) throw new ApiError(422, 'VALIDATION_ERROR', `Invalid proposal: ${validation.reason}.`);

  const state = await readTargetState(targetKey, targetRef);
  if (target.kind === 'cms' && !state.doc) throw new ApiError(404, 'CONTENT_NOT_FOUND', 'The target content does not exist.');
  if (target.kind === 'donation-scheme' && !state.doc) throw new ApiError(404, 'SCHEME_NOT_FOUND', 'The donation scheme does not exist.');
  const baseVersion = targetVersion(targetKey, state.current);
  if (clientBaseVersion !== undefined && clientBaseVersion !== baseVersion) {
    throw new ApiError(409, 'TARGET_CHANGED', 'The target changed since you loaded it. Reload and submit again.', { baseVersion });
  }
  if (isNoOp(targetKey, state.current, validation.value)) throw new ApiError(422, 'NO_CHANGE', 'The proposal does not change anything.');

  let request;
  try {
    request = await ChangeRequestModel.create({
      targetKey,
      ...(target.keyed ? { targetRef } : {}),
      department,
      requestedBy: user.id,
      requestedByEmail: user.email,
      proposedValue: validation.value,
      baseVersion,
      proposalFingerprint: proposalFingerprint({ targetKey, proposedValue: validation.value, baseVersion }),
      status: 'pending',
      activeTargetKey: activeTargetKeyFor(targetKey, targetRef),
    });
  } catch (err) {
    if (err?.code === 11000) throw new ApiError(409, 'PENDING_REQUEST_EXISTS', 'A request for this target is already pending.');
    throw err;
  }
  // Field names only (never values) for keyed targets, so the audit trail
  // shows which scheme fields a request touched.
  const proposedFields = target.keyed ? { proposedFields: Object.keys(validation.value).sort() } : {};
  await audit({ _id: user.id, email: user.email }, 'approval.requested', request, { requestId: String(request._id), proposalFingerprint: request.proposalFingerprint, ...proposedFields }, req);
  return request.toObject();
}

// Query scope for the caller: reviewers (Super Admin) see everything;
// department administrators see their department's requests for targets
// their permissions cover.
export function requestScopeFilter(access) {
  if (access.kind === 'reviewer') return {};
  const targets = Object.entries(targetsByDepartment(access.department))
    .filter(([, t]) => access.permissions.includes(t.permission))
    .map(([key]) => key);
  return { department: access.department, targetKey: { $in: targets } };
}

function targetsByDepartment(department) {
  return Object.fromEntries(Object.entries(APPROVAL_TARGETS).filter(([, t]) => t.department === department));
}

export async function getScopedRequest(access, id) {
  const _id = parseObjectId(id);
  if (!_id) throw notFound();
  const request = await ChangeRequestModel.findOne({ $and: [{ _id }, requestScopeFilter(access)] }).lean();
  if (!request) throw notFound();
  return request;
}

export async function cancelChangeRequest({ access, user, id, req }) {
  const request = await getScopedRequest(access, id);
  const filter = { _id: request._id, status: 'pending' };
  if (access.kind !== 'reviewer') filter.requestedBy = new mongoose.Types.ObjectId(user.id);
  const updated = await ChangeRequestModel.findOneAndUpdate(
    filter,
    { $set: { status: 'cancelled', cancelledBy: user.id, cancelledAt: new Date() }, $unset: { activeTargetKey: '' } },
    { new: true }
  ).lean();
  if (!updated) {
    if (access.kind !== 'reviewer' && String(request.requestedBy) !== String(user.id)) {
      throw new ApiError(403, 'NOT_REQUESTER', 'Only the requester or a Super Admin can cancel this request.');
    }
    throw new ApiError(409, 'INVALID_TRANSITION', `A ${request.status} request cannot be cancelled.`);
  }
  await audit({ _id: user.id, email: user.email }, 'approval.cancelled', updated, { requestId: String(updated._id) }, req);
  return updated;
}

async function explainFailedClaim(id, fingerprint, reviewerId) {
  const request = await ChangeRequestModel.findById(id).lean();
  if (!request) throw notFound();
  if (String(request.requestedBy) === String(reviewerId)) throw new ApiError(403, 'SELF_APPROVAL_FORBIDDEN', 'You cannot decide your own request.');
  if (request.status !== 'pending') throw new ApiError(409, 'INVALID_TRANSITION', `A ${request.status} request cannot be decided.`);
  if (request.proposalFingerprint !== fingerprint) {
    throw new ApiError(409, 'FINGERPRINT_MISMATCH', 'The reviewed proposal does not match this request. Reload it before deciding.');
  }
  throw new ApiError(409, 'INVALID_TRANSITION', 'The request could not be decided.');
}

function requireFingerprint(fingerprint) {
  if (typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'proposalFingerprint (from the reviewed request) is required.');
  }
}

export async function rejectChangeRequest({ reviewer, id, fingerprint, note, req }) {
  requireFingerprint(fingerprint);
  if (note !== undefined && (typeof note !== 'string' || note.length > 1000)) throw new ApiError(422, 'VALIDATION_ERROR', 'note must be text of up to 1000 characters.');
  const _id = parseObjectId(id);
  if (!_id) throw notFound();
  const updated = await ChangeRequestModel.findOneAndUpdate(
    { _id, status: 'pending', proposalFingerprint: fingerprint, requestedBy: { $ne: new mongoose.Types.ObjectId(reviewer.id) } },
    {
      $set: { status: 'rejected', reviewedBy: reviewer.id, reviewedByEmail: reviewer.email, reviewedAt: new Date(), ...(note ? { decisionNote: note } : {}) },
      $unset: { activeTargetKey: '' },
    },
    { new: true }
  ).lean();
  if (!updated) await explainFailedClaim(_id, fingerprint, reviewer.id);
  await audit({ _id: reviewer.id, email: reviewer.email }, 'approval.rejected', updated, { requestId: String(updated._id) }, req);
  return updated;
}

// APR-001/APR-002: every application attempt has a durable identity
// (applyOperationId), written to the target atomically with the change, and
// a lease during which recovery leaves it alone. Finalisation is always
// conditional on that exact attempt.
export const APPROVAL_LEASE_MS = OPERATION_LEASE_MS;

// RCV-002: once a request is final, its evidence is no longer needed on the
// target. A failure here is harmless: the periodic sweep removes it later.
async function releaseEvidenceQuietly(request) {
  await releaseRequestEvidence(request).catch(() => {});
}

async function finishAttempt(request, status, extraSet = {}) {
  const updated = await finalizeAttempt(request, status, extraSet);
  if (updated && status !== 'pending') await releaseEvidenceQuietly(updated);
  return updated;
}

async function finalizeAttempt(request, status, extraSet) {
  const terminal = status !== 'pending';
  const updated = await ChangeRequestModel.findOneAndUpdate(
    { _id: request._id, status: 'applying', applyOperationId: request.applyOperationId },
    {
      $set: { status, ...extraSet },
      $unset: { leaseExpiresAt: '', ...(terminal ? { activeTargetKey: '' } : {}) },
    },
    { new: true }
  ).lean();
  if (updated || status !== 'approved') return updated;
  // Recovery may already have returned this attempt to pending (its lease
  // expired mid-application) without seeing the change. The change did land
  // (we hold the evidence), so finalise it -- only while no newer attempt
  // has claimed the request.
  return ChangeRequestModel.findOneAndUpdate(
    { _id: request._id, status: 'pending', priorOperationIds: request.applyOperationId },
    { $set: { status: 'approved', ...extraSet }, $unset: { activeTargetKey: '', leaseExpiresAt: '' } },
    { new: true }
  ).lean();
}

// Returns an attempt to pending, keeping its id as evidence to check before
// any later attempt (so the change can never be applied twice).
async function releaseAttempt(request, { countFailure }) {
  return ChangeRequestModel.updateOne(
    { _id: request._id, status: 'applying', applyOperationId: request.applyOperationId },
    {
      $set: { status: 'pending', ...(countFailure ? { lastFailureAt: new Date() } : {}) },
      ...(countFailure ? { $inc: { failureCount: 1 } } : {}),
      $push: { priorOperationIds: request.applyOperationId },
      $unset: { applyOperationId: '', targetFenceEpoch: '', leaseExpiresAt: '', reviewedBy: '', reviewedByEmail: '', reviewedAt: '', applyStartedAt: '' },
    }
  );
}

export async function approveChangeRequest({ reviewer, id, fingerprint, req }) {
  requireFingerprint(fingerprint);
  const _id = parseObjectId(id);
  if (!_id) throw notFound();
  const actor = { _id: reviewer.id, email: reviewer.email };

  // Claim: only a pending request whose fingerprint matches the reviewed
  // proposal, never the reviewer's own. Concurrent approve/reject/cancel or
  // a replay of the same approval cannot also claim it.
  // RCV-005: capture the target's fence epoch BEFORE claiming, so any fence
  // after this point (including one for this very attempt after its lease
  // expires) invalidates every write of this attempt.
  const pendingRequest = await ChangeRequestModel.findById(_id, { targetKey: 1, targetRef: 1 }).lean();
  if (!pendingRequest) throw notFound();
  const targetFenceEpoch = (await readTargetState(pendingRequest.targetKey, pendingRequest.targetRef)).fenceEpoch;
  const now = new Date();
  const claimed = await ChangeRequestModel.findOneAndUpdate(
    { _id, status: 'pending', proposalFingerprint: fingerprint, requestedBy: { $ne: new mongoose.Types.ObjectId(reviewer.id) } },
    {
      $set: {
        status: 'applying',
        applyStartedAt: now,
        applyOperationId: crypto.randomUUID(),
        targetFenceEpoch,
        leaseExpiresAt: new Date(now.getTime() + APPROVAL_LEASE_MS),
        reviewedBy: reviewer.id,
        reviewedByEmail: reviewer.email,
        reviewedAt: now,
      },
    },
    { new: true }
  ).lean();
  if (!claimed) await explainFailedClaim(_id, fingerprint, reviewer.id);
  await audit(actor, 'approval.approved', claimed, { requestId: String(claimed._id) }, req);

  // An earlier attempt may already have reached the target (for example its
  // response was lost). Never apply twice.
  if (claimed.priorOperationIds?.length) {
    const state = await readTargetState(claimed.targetKey, claimed.targetRef);
    if (isAttributablyApplied(state, claimed.priorOperationIds)) {
      const applied = await finishAttempt(claimed, 'approved', { appliedAt: new Date() });
      await audit(actor, 'approval.applied', applied || claimed, { requestId: String(claimed._id), outcome: 'applied-by-earlier-attempt' }, req);
      return applied;
    }
  }

  // Re-validate immediately before applying.
  const validation = validateProposal(claimed.targetKey, claimed.proposedValue);
  const fingerprintStillMatches =
    validation.ok &&
    proposalFingerprint({ targetKey: claimed.targetKey, proposedValue: validation.value, baseVersion: claimed.baseVersion }) === claimed.proposalFingerprint;
  if (!fingerprintStillMatches) {
    const stale = await finishAttempt(claimed, 'stale', { staleReason: 'proposal-invalid' });
    await audit(actor, 'approval.stale', stale || claimed, { requestId: String(claimed._id), reason: 'proposal-invalid' }, req);
    throw new ApiError(409, 'APPROVAL_STALE', 'The proposal is no longer valid. A new request is required.');
  }

  let outcome;
  try {
    outcome = await applyProposal(claimed);
  } catch (err) {
    // The outcome is decided ONLY from this attempt's durable identity.
    let state = null;
    try {
      state = await readTargetState(claimed.targetKey, claimed.targetRef);
    } catch {
      state = null;
    }
    // RCV-003: when the evidence is absent, fence this attempt before
    // releasing it, so a delayed write can never land afterwards.
    let landed = Boolean(state && isAttributablyApplied(state, [claimed.applyOperationId]));
    let fenced = false;
    if (state && !landed) {
      const fence = await fenceAttempt(claimed.targetKey, claimed.applyOperationId, claimed.targetRef).catch(() => null);
      landed = fence === 'applied';
      fenced = fence === 'fenced' || fence === 'missing';
    }
    if (landed) {
      if (targetFor(claimed.targetKey).kind === 'cms') await settleRevisionForOperation(targetFor(claimed.targetKey).type, claimed.applyOperationId);
      const applied = await finishAttempt(claimed, 'approved', { appliedAt: new Date() });
      await audit(actor, 'approval.applied', applied || claimed, { requestId: String(claimed._id), outcome: 'applied-after-error' }, req);
      return applied;
    }
    if (fenced) {
      await releaseAttempt(claimed, { countFailure: true });
      await audit(actor, 'approval.apply_failed', claimed, { requestId: String(claimed._id), errorName: err?.name || 'Error' }, req);
      throw new ApiError(503, 'APPROVAL_APPLY_FAILED', 'The approved change could not be applied. Nothing was changed; the request is pending again.');
    }
    // The target cannot be read, so the outcome is unknown: keep the attempt
    // in its leased 'applying' state for recovery instead of guessing.
    await audit(actor, 'approval.apply_failed', claimed, { requestId: String(claimed._id), errorName: err?.name || 'Error', outcome: 'unresolved' }, req);
    throw new ApiError(503, 'APPROVAL_APPLY_UNRESOLVED', 'The result of this approval could not be confirmed. It will be settled automatically; do not approve again.');
  }

  if (outcome === 'stale') {
    const stale = await finishAttempt(claimed, 'stale', { staleReason: 'target-changed' });
    await audit(actor, 'approval.stale', stale || claimed, { requestId: String(claimed._id), reason: 'target-changed' }, req);
    throw new ApiError(409, 'APPROVAL_STALE', 'The target changed since this request was made. A new request is required.');
  }
  const applied = await finishAttempt(claimed, 'approved', { appliedAt: new Date() });
  await audit(actor, 'approval.applied', applied || claimed, { requestId: String(claimed._id), outcome: 'applied' }, req);
  return applied || settledResult(claimed);
}

// When recovery settled this same attempt first, report what it decided.
async function settledResult(claimed) {
  const current = await ChangeRequestModel.findById(claimed._id).lean();
  if (current?.status === 'approved') return current;
  throw new ApiError(409, 'INVALID_TRANSITION', 'The request was settled by another process. Reload it.');
}

// Settles approval attempts whose lease has expired while still 'applying'
// (for example after a process stop). Decided only from durable evidence:
//   - an attempt's operation id is on the target -> approved (never re-applied);
//   - otherwise the attempt is FENCED on the target first (RCV-003), so its
//     delayed write can never land later, and then:
//       target still at the reviewed version -> pending (retryable);
//       otherwise -> stale (needs a new request; nothing is overwritten).
// Active attempts (lease not expired) are never touched. Every change is
// conditional on the exact attempt, so concurrent or repeated recovery runs
// settle each attempt at most once. A failure on one request is reported
// and does not stop the others.
export async function recoverInterruptedApprovals({ now = new Date(), limit = 100, log = console } = {}) {
  const interrupted = await ChangeRequestModel.find({ status: 'applying', leaseExpiresAt: { $lte: now } }).sort({ leaseExpiresAt: 1 }).limit(limit).lean();
  const outcomes = [];
  for (const request of interrupted) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const outcome = await recoverOneApproval(request);
      if (outcome) outcomes.push(outcome);
    } catch (err) {
      log.error(`[approval-recovery] could not settle one request (${err?.name || 'Error'}); it will be retried.`);
    }
  }
  return outcomes;
}

async function recoverOneApproval(request) {
  const state = await readTargetState(request.targetKey, request.targetRef);
  const attemptIds = [request.applyOperationId, ...(request.priorOperationIds || [])];
  let applied = isAttributablyApplied(state, attemptIds);
  if (!applied) applied = (await fenceAttempt(request.targetKey, request.applyOperationId, request.targetRef)) === 'applied';
  let status;
  let result;
  if (applied) {
    status = 'approved';
    if (targetFor(request.targetKey).kind === 'cms') {
      await settleRevisionForOperation(targetFor(request.targetKey).type, request.applyOperationId);
    }
    result = await ChangeRequestModel.updateOne(
      { _id: request._id, status: 'applying', applyOperationId: request.applyOperationId },
      { $set: { status, appliedAt: new Date() }, $unset: { activeTargetKey: '', leaseExpiresAt: '' } }
    );
  } else if (targetVersion(request.targetKey, state.current) === request.baseVersion) {
    status = 'pending';
    result = await releaseAttempt(request, { countFailure: true });
  } else {
    status = 'stale';
    result = await ChangeRequestModel.updateOne(
      { _id: request._id, status: 'applying', applyOperationId: request.applyOperationId },
      { $set: { status, staleReason: 'target-changed-during-interruption' }, $unset: { activeTargetKey: '', leaseExpiresAt: '' } }
    );
  }
  if (result.matchedCount !== 1) return null;
  if (status !== 'pending') await releaseEvidenceQuietly(request);
  await audit({ _id: null, email: 'system:approval-recovery' }, 'approval.recovered', request, { requestId: String(request._id), outcome: status });
  return { id: String(request._id), status };
}

export async function currentStateForReview(request) {
  const state = await readTargetState(request.targetKey, request.targetRef);
  return { current: state.current, isCurrent: targetVersion(request.targetKey, state.current) === request.baseVersion };
}
