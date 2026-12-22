import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentModel } from './content.model.js';
import { ContentRevisionModel } from './contentRevision.model.js';
import { invalidatePublicContentCache } from './publicContentCache.js';
import { invalidateOptimizationCache } from '../../middleware/optimizationEngine.js';

// CMS data-integrity helpers shared by the core and department CMS
// controllers.
//
// 1. Whole-document revision token (CMS-001). A content-derived hash of the
//    document's draft, published data and status -- no stored field. The
//    core admin read returns it as `revision`; core writes may send it back
//    as `baseRevision`, and a stale value is refused with 409.
//
// 2. Pending department sections (CMS-001). Department draft saves record
//    the sections they changed in `draftSectionMeta`. A core whole-document
//    save without a token (the current editor) may not overwrite or drop
//    those sections; with a fresh token it may change them deliberately.
//
// 3. State-conditional writes. Every core and department write that
//    replaces draft or published content matches only while the document
//    still holds the exact state that was read, so a concurrent change is
//    never silently overwritten.
//
// 4. Revision numbering (CMS-002). Versions come from a per-document
//    counter incremented atomically on the content document, never lower
//    than the highest existing revision version, so concurrent publishes
//    cannot reuse a number. The revision row is written BEFORE the content
//    changes and removed again if the content write loses a race, so live
//    content never changes without its revision.

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function canonicalJson(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value && typeof value === 'object' && typeof value.toHexString === 'function') return JSON.stringify(value.toHexString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

export function documentRevision(doc) {
  const state = doc
    ? { exists: true, data: doc.data ?? null, draftData: doc.draftData ?? null, status: doc.status ?? null }
    : { exists: false };
  return crypto.createHash('sha256').update(canonicalJson(state)).digest('hex');
}

export function workingData(doc) {
  if (doc && doc.draftData != null) return isPlainObject(doc.draftData) ? doc.draftData : {};
  return isPlainObject(doc?.data) ? doc.data : {};
}

export function pendingDepartmentSections(doc) {
  return isPlainObject(doc?.draftSectionMeta) ? Object.keys(doc.draftSectionMeta).sort() : [];
}

// $expr conditions matching only while data, draftData and status are
// exactly as read (absent and null are treated alike, as the model does).
export function unchangedStateConditions(doc) {
  return [
    { $eq: [{ $ifNull: ['$data', null] }, { $literal: doc.data ?? null }] },
    { $eq: [{ $ifNull: ['$draftData', null] }, { $literal: doc.draftData ?? null }] },
    { $eq: [{ $ifNull: ['$status', null] }, { $literal: doc.status ?? null }] },
  ];
}

// Sections a core whole-document save would overwrite or drop while they
// hold a pending department change.
export function conflictingPendingSections(doc, requestedData) {
  const current = workingData(doc);
  return pendingDepartmentSections(doc).filter(
    (section) => !Object.prototype.hasOwnProperty.call(requestedData, section) || !isDeepStrictEqual(requestedData[section], current[section])
  );
}

// Pending-section markers that remain after a core save with a fresh
// token: a section the core administrator deliberately changed is no
// longer a pending department change.
export function remainingPendingMeta(doc, requestedData) {
  const current = workingData(doc);
  const remaining = {};
  for (const section of pendingDepartmentSections(doc)) {
    if (Object.prototype.hasOwnProperty.call(requestedData, section) && isDeepStrictEqual(requestedData[section], current[section])) {
      remaining[section] = doc.draftSectionMeta[section];
    }
  }
  return remaining;
}

// Reserves the next revision version and, in the same atomic read, returns
// the document's current fence epoch (RCV-005).
export async function reserveRevisionSlot(contentId, contentType) {
  const last = await ContentRevisionModel.findOne({ contentType }).sort({ version: -1 }).select('version').lean();
  const highestExisting = Number.isFinite(last?.version) ? last.version : 0;
  const result = await ContentModel.collection.findOneAndUpdate(
    { _id: contentId },
    [{ $set: { revisionCounter: { $add: [{ $max: [{ $ifNull: ['$revisionCounter', 0] }, highestExisting] }, 1] } } }],
    { returnDocument: 'after', projection: { revisionCounter: 1, fenceEpoch: 1 } }
  );
  // MongoDB driver 6.x returns the updated document itself.
  const updated = result;
  if (!updated || !Number.isFinite(updated.revisionCounter)) throw new Error(`Could not reserve a revision version for "${contentType}".`);
  return { version: updated.revisionCounter, fenceEpoch: currentFenceEpoch(updated) };
}

export async function reserveRevisionVersion(contentId, contentType) {
  return (await reserveRevisionSlot(contentId, contentType)).version;
}

// --- Durable operation identity (CMS-004) ----------------------------------
//
// Every revision-first write (core publish, restore, department section
// publish, approval-controlled publish) runs as one OPERATION with a unique
// id:
//   1. reserve a version (counter, CMS-002);
//   2. insert the revision with state 'pending', the operation id and a lease;
//   3. write the content -- the SAME atomic update appends the operation id to
//      the content document's recentOperationIds (evidence) list, and matches
//      only while the operation has not been fenced (RCV-003);
//   4. mark the revision 'committed', then remove the evidence (RCV-002)
//      unless the caller still needs it (approval operations keep it until
//      the approval request is finalised).
// Only committed revisions (or historical revisions without a state) are
// listed or restorable. If the process stops between steps, a pending
// revision is settled by recoverInterruptedRevisions() once its lease has
// expired, using the operation id as evidence: present on the content ->
// committed; absent -> the operation is FENCED on the content first, so a
// delayed write of that operation can never land afterwards, and only then
// abandoned (never shown, never restorable). Recovery never changes content
// data, so it can never overwrite newer published content.
//
// Evidence durability (RCV-002): the evidence list is not capped. An id is
// removed only once its operation is finalised (committed revision, or a
// finalised approval request), so evidence an unresolved operation still
// needs is never evicted, however many operations follow. Anything left
// behind by an interrupted process is removed by the periodic evidence
// sweep once nothing references it.
//
// Fencing (RCV-003, RCV-005) uses a per-document fence EPOCH, never a list:
// every operation captures the target's fenceEpoch before it starts (atomic
// with the version reservation, or at approval claim), and its write matches
// only while the epoch is unchanged. Fencing increments the epoch -- only
// while the operation's evidence is absent -- which permanently invalidates
// every write captured before it, however late it arrives. Nothing is ever
// evicted, so safety never depends on elapsed time. Cost: a fence also turns
// any other in-flight write on the same document into an ordinary conflict
// (409 / retry); fences happen only when recovering interrupted operations.
// Transactions are not required: local development and the test suite run a
// standalone MongoDB, which does not support them.

export const OPERATION_LEASE_MS = 10 * 60 * 1000;
export const VISIBLE_REVISION_FILTER = Object.freeze({ state: { $nin: ['pending', 'abandoned'] } });

export function newOperationId() {
  return crypto.randomUUID();
}

// For a classic update document: append the operation id as evidence.
export function operationPushUpdate(operationId) {
  return { $push: { recentOperationIds: operationId } };
}

// For an aggregation-pipeline $set stage: append the operation id as evidence.
export function operationPipelineSet(operationId) {
  return { recentOperationIds: { $concatArrays: [{ $ifNull: ['$recentOperationIds', []] }, [operationId]] } };
}

export function currentFenceEpoch(doc) {
  return Number.isInteger(doc?.fenceEpoch) ? doc.fenceEpoch : 0;
}

// Filter condition every operation write must include: the write matches
// only while the target's fence epoch is the one the operation captured.
// A missing field is epoch 0.
export function fenceEpochFilter(epoch) {
  if (!Number.isInteger(epoch) || epoch < 0) throw new Error('A captured fence epoch is required for an operation write.');
  return epoch === 0 ? { fenceEpoch: { $in: [0, null] } } : { fenceEpoch: epoch };
}

// Fences an operation on its target document so a delayed write of that
// operation (or of any operation that captured an earlier epoch) can never
// land later. Atomic with the evidence check: the epoch is advanced only
// while the operation's evidence is absent.
// Returns 'fenced' (the write did not land and now never can), 'applied'
// (the write landed first) or 'missing' (no target document).
export async function fenceOperation(collection, targetFilter, operationId) {
  const result = await collection.updateOne({ ...targetFilter, recentOperationIds: { $ne: operationId } }, { $inc: { fenceEpoch: 1 } });
  if (result.matchedCount === 1) return 'fenced';
  const doc = await collection.findOne(targetFilter, { projection: { _id: 1 } });
  // Exists but did not match: the operation's evidence is (or was, before
  // its operation was finalised) on the document.
  return doc ? 'applied' : 'missing';
}

export function operationFencedError() {
  const err = new Error('The operation was fenced by recovery and must not write.');
  err.code = 'OPERATION_FENCED';
  return err;
}

// Removes finalised operations' evidence from a target document. Never
// removes the evidence of an operation whose CMS revision is still pending
// (recovery needs it); the periodic sweep removes that later.
export async function releaseOperationEvidence(collection, targetFilter, operationIds) {
  const ids = [...new Set((operationIds || []).filter((id) => typeof id === 'string' && id))];
  if (!ids.length) return;
  const stillPending = await ContentRevisionModel.distinct('operationId', { operationId: { $in: ids }, state: 'pending' });
  const releasable = ids.filter((id) => !stillPending.includes(id));
  if (!releasable.length) return;
  await collection.updateOne(targetFilter, { $pull: { recentOperationIds: { $in: releasable } } });
}

// Reserves a version, writes the revision as 'pending', then runs
// `applyContentWrite(operationId)`, which must include the operation id in
// its content update and return true only if that update matched.
// - matched: the revision is marked committed;
// - did not match (a definite no-op): our own pending row is removed and
//   null is returned so the caller can answer 409;
// - threw: the outcome is unknown (the write may have reached the database).
//   The evidence decides: present -> committed; absent -> the operation is
//   fenced (so it can never land later) and its revision abandoned before
//   the error is reported. If even that cannot be done, the revision stays
//   pending for recovery -- never deleted on a guess.
// The write callback receives (operationId, fence) and MUST spread `fence`
// (fenceEpochFilter of the captured epoch) into its filter.
// retainEvidence keeps the evidence after commit (approval operations).
// fenceEpoch: an epoch captured earlier (an approval claim); if the document
// has been fenced since, nothing is written and OPERATION_FENCED is thrown.
export async function publishWithRevision({ contentId, contentType, revisionFields, applyContentWrite, operationId = newOperationId(), retainEvidence = false, fenceEpoch }) {
  const slot = await reserveRevisionSlot(contentId, contentType);
  const { version } = slot;
  const epoch = fenceEpoch === undefined ? slot.fenceEpoch : fenceEpoch;
  if (epoch !== slot.fenceEpoch) throw operationFencedError();
  const revision = await ContentRevisionModel.create({
    ...revisionFields,
    contentType,
    version,
    state: 'pending',
    operationId,
    leaseExpiresAt: new Date(Date.now() + OPERATION_LEASE_MS),
  });
  let applied;
  try {
    applied = await applyContentWrite(operationId, fenceEpochFilter(epoch));
  } catch (err) {
    // Unknown outcome (for example a lost acknowledgement). Decide from the
    // durable evidence only, fencing the operation when it is absent.
    const fence = await fenceOperation(ContentModel.collection, { _id: contentId }, operationId).catch(() => null);
    if (fence !== 'applied') {
      if (fence === 'fenced' || fence === 'missing') {
        await ContentRevisionModel.updateOne(
          { _id: revision._id, state: 'pending' },
          { $set: { state: 'abandoned', abandonedAt: new Date() }, $unset: { leaseExpiresAt: '' } }
        ).catch(() => {});
      }
      throw err;
    }
    applied = true;
  }
  if (!applied) {
    await ContentRevisionModel.deleteOne({ _id: revision._id, state: 'pending' });
    return null;
  }
  // Only a pending revision is committed: an abandoned revision belongs to a
  // fenced operation, whose write can no longer match.
  await ContentRevisionModel.updateOne({ _id: revision._id, state: 'pending' }, { $set: { state: 'committed' }, $unset: { leaseExpiresAt: '' } });
  if (!retainEvidence) await releaseOperationEvidence(ContentModel.collection, { _id: contentId }, [operationId]);
  return { version, revision, operationId };
}

// Settles revisions left 'pending' by an interrupted operation whose lease
// has expired. Idempotent and safe to run concurrently (every change is
// conditional on the revision still being pending). Never changes content
// data: it only fences an operation whose write did not land (RCV-003), so
// that write can never land after its revision is abandoned. Evidence of a
// committed operation is left for its owner (an approval) or the sweep.
export async function recoverInterruptedRevisions({ now = new Date(), limit = 100, log = console } = {}) {
  const pending = await ContentRevisionModel.find({ state: 'pending', leaseExpiresAt: { $lte: now } }).sort({ leaseExpiresAt: 1 }).limit(limit).lean();
  const outcomes = [];
  for (const revision of pending) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const outcome = await recoverOneRevision(revision);
      if (outcome) outcomes.push(outcome);
    } catch (err) {
      log.error(`[revision-recovery] could not settle one revision (${err?.name || 'Error'}); it will be retried.`);
    }
  }
  return outcomes;
}

async function recoverOneRevision(revision) {
  if (typeof revision.operationId !== 'string' || !revision.operationId) return null;
  const fence = await fenceOperation(ContentModel.collection, { type: revision.contentType }, revision.operationId);
  const applied = fence === 'applied';
  const update = applied
    ? { $set: { state: 'committed' }, $unset: { leaseExpiresAt: '' } }
    : { $set: { state: 'abandoned', abandonedAt: new Date() }, $unset: { leaseExpiresAt: '' } };
  const result = await ContentRevisionModel.updateOne({ _id: revision._id, state: 'pending' }, update);
  if (result.matchedCount !== 1) return null;
  // A committed operation's content is live; make sure no cached copy from
  // before it is served (its own process may have stopped first).
  if (applied) {
    invalidatePublicContentCache(revision.contentType);
    invalidateOptimizationCache(`/public/${revision.contentType}`);
  }
  return { id: String(revision._id), contentType: revision.contentType, state: applied ? 'committed' : 'abandoned' };
}

// Commits the pending revision of ONE known operation as soon as its
// evidence is on the content (no lease wait) -- used when a caller has just
// confirmed that its own operation's content write landed. No-op otherwise.
export async function settleRevisionForOperation(contentType, operationId) {
  const content = await ContentModel.findOne({ type: contentType }, { recentOperationIds: 1 }).lean();
  if (!Array.isArray(content?.recentOperationIds) || !content.recentOperationIds.includes(operationId)) return false;
  const result = await ContentRevisionModel.updateOne(
    { contentType, operationId, state: 'pending' },
    { $set: { state: 'committed' }, $unset: { leaseExpiresAt: '' } }
  );
  return result.matchedCount === 1;
}

// --- Revision-bound restore confirmation (CMS-005) ---------------------------
//
// A restore discards the draft. When department changes are pending, the
// caller must send this token, computed from the exact document revision
// and pending department markers it reviewed. Any later change to the
// draft, published data, status or markers produces a different token.
export function pendingDraftsConfirmationToken(doc) {
  return crypto
    .createHash('sha256')
    .update(canonicalJson({ revision: documentRevision(doc), markers: isPlainObject(doc?.draftSectionMeta) ? doc.draftSectionMeta : {} }))
    .digest('hex');
}
