import mongoose from 'mongoose';

// A department administrator's request to change an approval-controlled
// setting, CMS section or donation scheme, reviewed by a Super Admin.
//
// States and the only allowed transitions (enforced by conditional updates
// in approval.service.js):
//   pending  -> applying   (Super Admin approves; the request is claimed)
//   pending  -> rejected   (Super Admin rejects)
//   pending  -> cancelled  (requester or Super Admin cancels)
//   applying -> approved   (the change was applied)
//   applying -> stale      (the target changed since the request; needs a new request)
//   applying -> pending    (application failed before anything was written; can be retried)
// approved, rejected, cancelled and stale are final and never modified.
//
// `activeTargetKey` is set only while a request is pending or applying, and
// is backed by a unique sparse index: at most one active request per target
// (per scheme for the keyed donation-scheme target: "<targetKey>:<slug>").
export const CHANGE_REQUEST_STATUSES = Object.freeze(['pending', 'applying', 'approved', 'rejected', 'cancelled', 'stale']);
export const FINAL_STATUSES = Object.freeze(['approved', 'rejected', 'cancelled', 'stale']);

const changeRequestSchema = new mongoose.Schema(
  {
    targetKey: { type: String, required: true },
    // Keyed targets only (a donation scheme): the permanent slug of the one
    // record this request changes. Absent for every other target.
    targetRef: { type: String },
    department: { type: String, required: true, enum: ['finance', 'marketing', 'hr'] },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestedByEmail: { type: String, required: true },
    proposedValue: { type: mongoose.Schema.Types.Mixed },
    proposalFingerprint: { type: String, required: true },
    baseVersion: { type: String, required: true },
    status: { type: String, enum: CHANGE_REQUEST_STATUSES, default: 'pending', required: true },
    activeTargetKey: { type: String },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedByEmail: { type: String },
    reviewedAt: { type: Date },
    decisionNote: { type: String },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    applyStartedAt: { type: Date },
    // APR-001/APR-002: identity of the current application attempt (written
    // to the target with the change), earlier attempts' ids, and the lease
    // during which recovery must leave an active application alone.
    applyOperationId: { type: String },
    // Target fence epoch captured before the claim (RCV-005).
    targetFenceEpoch: { type: Number },
    priorOperationIds: { type: [String], default: undefined },
    leaseExpiresAt: { type: Date },
    appliedAt: { type: Date },
    staleReason: { type: String },
    failureCount: { type: Number },
    lastFailureAt: { type: Date },
  },
  { timestamps: true, minimize: false }
);

changeRequestSchema.index({ activeTargetKey: 1 }, { unique: true, sparse: true });
changeRequestSchema.index({ department: 1, status: 1, createdAt: -1 });
changeRequestSchema.index({ status: 1, leaseExpiresAt: 1 });

export const ChangeRequestModel = mongoose.model('ChangeRequest', changeRequestSchema);
