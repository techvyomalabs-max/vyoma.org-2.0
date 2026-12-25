import { ContentModel } from '../modules/content/content.model.js';
import { ContentRevisionModel } from '../modules/content/contentRevision.model.js';
import { SiteSettingsModel } from '../modules/settings/setting.model.js';
import { DonationSchemeModel } from '../modules/donations/donationScheme.model.js';
import { ChangeRequestModel } from '../modules/approvals/changeRequest.model.js';
import { recoverInterruptedRevisions } from '../modules/content/contentConcurrency.js';
import { recoverInterruptedApprovals } from '../modules/approvals/approval.service.js';

// Periodic recovery of interrupted CMS revisions and approval requests
// (RCV-001), plus removal of operation evidence nothing needs any more
// (RCV-002).
//
// Safety:
// - Overlap: one cycle at a time per process (in-flight guard); a tick that
//   arrives while a cycle runs is skipped, not queued.
// - Several instances: every recovery change is conditional on the exact
//   record state (pending revision, exact approval attempt), so concurrent
//   cycles on different instances settle each record at most once and write
//   at most one audit entry for it.
// - Database errors: each step catches its own failure, logs only the error
//   name, and the next tick retries.
// - Shutdown: stop() clears the timer and waits for a running cycle, so the
//   database is never disconnected under it.

export const DEFAULT_RECOVERY_INTERVAL_MS = 60 * 1000;
export const MIN_RECOVERY_INTERVAL_MS = 10 * 1000;
export const MAX_RECOVERY_INTERVAL_MS = 60 * 60 * 1000;

// RECOVERY_INTERVAL_MS (milliseconds), clamped to 10 seconds .. 1 hour;
// absent or invalid -> 60 seconds.
export function resolveRecoveryIntervalMs(source = process.env) {
  const raw = source.RECOVERY_INTERVAL_MS;
  if (raw === undefined || raw === '') return DEFAULT_RECOVERY_INTERVAL_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value)) return DEFAULT_RECOVERY_INTERVAL_MS;
  return Math.min(MAX_RECOVERY_INTERVAL_MS, Math.max(MIN_RECOVERY_INTERVAL_MS, value));
}

// Removes evidence ids from content, settings and donation scheme documents
// once nothing references them: no pending revision carries the id and no
// pending or applying approval request lists it as an attempt. Evidence is always
// written after its referencing record exists (revision first; approval
// claim first), so an id in use is never removed.
export async function sweepOperationEvidence({ limit = 200 } = {}) {
  const targets = [
    ...(await ContentModel.collection
      .find({ 'recentOperationIds.0': { $exists: true } }, { projection: { recentOperationIds: 1 } })
      .limit(limit)
      .toArray()).map((doc) => ({ collection: ContentModel.collection, doc })),
    ...(await SiteSettingsModel.collection
      .find({ 'recentOperationIds.0': { $exists: true } }, { projection: { recentOperationIds: 1 } })
      .limit(limit)
      .toArray()).map((doc) => ({ collection: SiteSettingsModel.collection, doc })),
    ...(await DonationSchemeModel.collection
      .find({ 'recentOperationIds.0': { $exists: true } }, { projection: { recentOperationIds: 1 } })
      .limit(limit)
      .toArray()).map((doc) => ({ collection: DonationSchemeModel.collection, doc })),
  ];
  let removed = 0;
  for (const { collection, doc } of targets) {
    const ids = [...new Set(doc.recentOperationIds.filter((id) => typeof id === 'string'))];
    if (!ids.length) continue;
    // eslint-disable-next-line no-await-in-loop
    const [pendingRevisionIds, activeRequests] = await Promise.all([
      ContentRevisionModel.distinct('operationId', { operationId: { $in: ids }, state: 'pending' }),
      ChangeRequestModel.find(
        { status: { $in: ['pending', 'applying'] }, $or: [{ applyOperationId: { $in: ids } }, { priorOperationIds: { $in: ids } }] },
        { applyOperationId: 1, priorOperationIds: 1 }
      ).lean(),
    ]);
    const referenced = new Set(pendingRevisionIds);
    for (const request of activeRequests) {
      if (request.applyOperationId) referenced.add(request.applyOperationId);
      for (const id of request.priorOperationIds || []) referenced.add(id);
    }
    const releasable = ids.filter((id) => !referenced.has(id));
    if (!releasable.length) continue;
    // eslint-disable-next-line no-await-in-loop
    await collection.updateOne({ _id: doc._id }, { $pull: { recentOperationIds: { $in: releasable } } });
    removed += releasable.length;
  }
  return { removed };
}

// One recovery cycle. Steps run in order (revisions before approvals, so an
// approval sees its CMS revision already settled; the sweep last). A failed
// step is reported and does not stop the later ones.
export async function runRecoveryCycle({ now = new Date(), log = console } = {}) {
  const summary = { revisions: 0, approvals: 0, evidenceRemoved: 0, failedSteps: [] };
  const steps = [
    ['revisions', async () => { summary.revisions = (await recoverInterruptedRevisions({ now, log })).length; }],
    ['approvals', async () => { summary.approvals = (await recoverInterruptedApprovals({ now, log })).length; }],
    ['evidence', async () => { summary.evidenceRemoved = (await sweepOperationEvidence()).removed; }],
  ];
  for (const [name, step] of steps) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await step();
    } catch (err) {
      summary.failedSteps.push(name);
      log.error(`[recovery] ${name} step failed (${err?.name || 'Error'}); it will be retried on the next cycle.`);
    }
  }
  return summary;
}

export function startRecoveryScheduler({ intervalMs = resolveRecoveryIntervalMs(), log = console, run = runRecoveryCycle } = {}) {
  let inFlight = null;
  let stopped = false;
  let skipped = 0;

  const tick = () => {
    if (stopped) return null;
    if (inFlight) {
      skipped += 1;
      return inFlight;
    }
    inFlight = (async () => {
      try {
        const summary = await run({ log });
        if (summary && (summary.revisions || summary.approvals || summary.evidenceRemoved)) {
          log.log(
            `[recovery] settled ${summary.revisions} revision(s), ${summary.approvals} approval request(s); ` +
              `removed ${summary.evidenceRemoved} evidence entr${summary.evidenceRemoved === 1 ? 'y' : 'ies'}`
          );
        }
      } catch (err) {
        log.error(`[recovery] cycle failed (${err?.name || 'Error'}); it will be retried on the next cycle.`);
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  };

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();

  return {
    intervalMs,
    tick,
    get skippedTicks() {
      return skipped;
    },
    get running() {
      return Boolean(inFlight);
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      if (inFlight) await inFlight;
    },
  };
}
