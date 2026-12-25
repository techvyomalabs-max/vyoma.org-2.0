import { Router } from 'express';
import mongoose from 'mongoose';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { AnalyticsReportScheduleModel, AnalyticsReportRunModel } from './analyticsSchedule.model.js';
import {
  validateScheduleInput, authorisedRecipients, recipientOptions, computeNextRun, scheduleScope, serialiseSchedule,
  auditSchedule, scheduledReportsEnabled, SCHEDULE_RANGES, SCHEDULE_FREQUENCIES, MAX_RECIPIENTS,
} from './analyticsSchedules.js';
import { canManageSchedules } from './analyticsAccess.js';

// /api/v1/admin/analytics/schedules -- scheduled report management. Needs
// read, export AND schedules capability (Super Admin, or Marketing with
// analytics:read + analytics:export + analytics:schedules:manage): a
// schedule delivers exported files, so it can never be used to obtain
// exports without the export permission. Marketing sees and manages
// Marketing schedules only. Recipients are checked on every save and every
// enable. Every change is audited; concurrent edits are refused (version).

const requireVersion = (body) => {
  const v = body?.version;
  if (!Number.isInteger(v) || v < 1) throw new ApiError(422, 'VALIDATION_ERROR', 'The schedule version is required.', { version: 'Required.' });
  return v;
};
const conflict = () => new ApiError(409, 'SCHEDULE_CONFLICT', 'This schedule was changed by someone else. Reload it and try again.');
const notFound = () => new ApiError(404, 'NOT_FOUND', 'Schedule not found.');

// Recipients must be active administrators with analytics access; a
// Marketing manager may address Marketing accounts only (as offered by
// /options), Super Admin any authorised administrator.
async function requireAuthorisedRecipients(ids, env, access) {
  const { authorised } = await authorisedRecipients(ids, { env, marketingOnly: access.kind !== 'admin' });
  const allowed = new Set(authorised.map((u) => u.id));
  const rejected = ids.map(String).filter((id) => !allowed.has(id));
  if (rejected.length) {
    throw new ApiError(422, 'RECIPIENT_NOT_AUTHORISED', 'Every recipient must be an active administrator with analytics read and export access.', { recipients: rejected });
  }
}

async function withRecipients(schedules) {
  const ids = [...new Set(schedules.flatMap((s) => s.recipients.map(String)))];
  const users = ids.length ? await mongoose.model('User').find({ _id: { $in: ids } }, { email: 1, name: 1 }).lean() : [];
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return schedules.map((s) => serialiseSchedule(s, s.recipients.map((id) => ({ id: String(id), email: byId.get(String(id))?.email ?? null, name: byId.get(String(id))?.name ?? null }))));
}

export function createScheduleRouter({ resolveDeps }) {
  const router = Router();
  router.use((req, _res, next) => (canManageSchedules(req.analyticsAccess) ? next() : next(new ApiError(403, 'FORBIDDEN', 'You do not have permission to manage scheduled analytics reports.'))));
  router.param('id', (req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(notFound())));

  const findScoped = async (req) => {
    const doc = await AnalyticsReportScheduleModel.findOne({ _id: req.params.id, ...scheduleScope(req.analyticsAccess) }).lean();
    if (!doc) throw notFound();
    return doc;
  };
  const env = () => resolveDeps().env || process.env;

  router.get('/options', async (req, res, next) => {
    try {
      return sendSuccess(res, { ranges: SCHEDULE_RANGES, frequencies: SCHEDULE_FREQUENCIES, maxRecipients: MAX_RECIPIENTS, recipients: await recipientOptions(req.analyticsAccess, { env: env() }) });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const docs = await AnalyticsReportScheduleModel.find(scheduleScope(req.analyticsAccess)).sort({ createdAt: -1 }).limit(100).lean();
      return sendSuccess(res, { deliveryEnabled: scheduledReportsEnabled(env()), schedules: await withRecipients(docs) });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const input = validateScheduleInput(req.body);
      await requireAuthorisedRecipients(input.recipients, env(), req.analyticsAccess);
      const doc = await AnalyticsReportScheduleModel.create({
        ...input,
        enabled: false,
        department: req.analyticsAccess.kind === 'admin' ? 'core' : 'marketing',
        createdBy: req.user?.id ?? null,
        createdByEmail: req.user?.email ?? null,
        updatedBy: req.user?.id ?? null,
        updatedByEmail: req.user?.email ?? null,
        nextRunAt: computeNextRun(input, new Date()),
      });
      await auditSchedule(req, 'analytics.schedule.created', doc, { frequency: input.frequency, format: input.format, recipientCount: input.recipients.length });
      return sendSuccess(res, (await withRecipients([doc.toObject()]))[0], { status: 201 });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const version = requireVersion(req.body);
      const existing = await findScoped(req);
      const { version: _v, ...changes } = req.body || {};
      if ('enabled' in changes) throw new ApiError(422, 'VALIDATION_ERROR', 'Use the enable or disable action to switch a schedule on or off.', { enabled: 'Not editable here.' });
      if ('department' in changes) throw new ApiError(422, 'VALIDATION_ERROR', 'The owning department cannot be changed.', { department: 'Not editable.' });
      const input = validateScheduleInput(changes, { partial: true, existing: { ...existing, recipients: existing.recipients.map(String) } });
      if (!Object.keys(input).length) throw new ApiError(422, 'VALIDATION_ERROR', 'Nothing to change.');
      // Every save re-checks the full recipient list (changed or not), so an
      // edit can never keep delivering to someone who has lost access.
      await requireAuthorisedRecipients(input.recipients || existing.recipients.map(String), env(), req.analyticsAccess);
      const merged = { ...existing, ...input };
      const updated = await AnalyticsReportScheduleModel.findOneAndUpdate(
        { _id: existing._id, version },
        { $set: { ...input, nextRunAt: computeNextRun(merged, new Date()), updatedBy: req.user?.id ?? null, updatedByEmail: req.user?.email ?? null }, $inc: { version: 1 } },
        { new: true }
      ).lean();
      if (!updated) throw conflict();
      await auditSchedule(req, 'analytics.schedule.updated', updated, { fields: Object.keys(input).sort() });
      return sendSuccess(res, (await withRecipients([updated]))[0]);
    } catch (err) {
      return next(err);
    }
  });

  const toggle = (enabled) => async (req, res, next) => {
    try {
      const version = requireVersion(req.body);
      const existing = await findScoped(req);
      if (enabled) await requireAuthorisedRecipients(existing.recipients.map(String), env(), req.analyticsAccess);
      const updated = await AnalyticsReportScheduleModel.findOneAndUpdate(
        { _id: existing._id, version },
        { $set: { enabled, ...(enabled ? { nextRunAt: computeNextRun(existing, new Date()), consecutiveFailures: 0 } : {}), updatedBy: req.user?.id ?? null, updatedByEmail: req.user?.email ?? null }, $inc: { version: 1 } },
        { new: true }
      ).lean();
      if (!updated) throw conflict();
      await auditSchedule(req, enabled ? 'analytics.schedule.enabled' : 'analytics.schedule.disabled', updated);
      return sendSuccess(res, (await withRecipients([updated]))[0]);
    } catch (err) {
      return next(err);
    }
  };
  router.post('/:id/enable', toggle(true));
  router.post('/:id/disable', toggle(false));

  router.delete('/:id', async (req, res, next) => {
    try {
      const version = requireVersion(req.body);
      const existing = await findScoped(req);
      const removed = await AnalyticsReportScheduleModel.findOneAndDelete({ _id: existing._id, version }).lean();
      if (!removed) throw conflict();
      await auditSchedule(req, 'analytics.schedule.deleted', removed);
      return sendSuccess(res, { id: String(removed._id), deleted: true });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id/runs', async (req, res, next) => {
    try {
      const existing = await findScoped(req);
      const runs = await AnalyticsReportRunModel.find({ scheduleId: existing._id }, { status: 1, occurrence: 1, startedAt: 1, finishedAt: 1, errorCode: 1, format: 1, recipientCount: 1, bytes: 1 }).sort({ startedAt: -1 }).limit(20).lean();
      return sendSuccess(res, runs.map(({ _id, ...r }) => ({ id: String(_id), ...r })));
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
