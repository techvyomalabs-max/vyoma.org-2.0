import crypto from 'node:crypto';
import { ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import { UserModel } from '../auth/user.model.js';
import { RoleModel } from '../auth/role.model.js';
import { sessionPermissions } from '../auth/departmentRollout.js';
import { analyticsAccessFor, canReceiveReports } from './analyticsAccess.js';
import { isValidTimeZone } from './analyticsConfig.js';
import { validateReportFilters, zonedTimeToUtc, COMPARISONS } from './analyticsQuery.js';
import { IMPLEMENTED_MODULES, MODULE_FILTERS, MODULE_TITLES } from './analyticsModules.js';
import { buildModuleReport } from './analyticsReports.js';
import { EXPORT_FORMATS, renderCsv, renderPdf, renderXlsx } from './analyticsExport.js';
import { AnalyticsReportScheduleModel, AnalyticsReportRunModel } from './analyticsSchedule.model.js';

// Scheduled analytics reports.
//
// Safety:
//   - Disabled by default: schedules are created disabled, and the runner
//     starts only when ANALYTICS_SCHEDULED_REPORTS is exactly 'enabled'.
//   - Recipients are administrator accounts chosen by id, never addresses.
//     Each must be active and hold analytics read AND export access under the
//     SAME rules as a session (department permission cap and rollout switch);
//     this is checked when saved, when enabled and again at every run before
//     the report is generated. A Marketing schedule only ever reaches
//     Marketing accounts, also re-checked at every run.
//   - Multi-instance: a schedule is claimed with an atomic lease; each
//     occurrence has a unique run record, so a retry, restart or second
//     instance can never deliver the same occurrence twice; the final update
//     is fenced on the lease owner.
//   - Report content is never logged or stored; audit entries hold metadata.

export const SCHEDULE_RANGES = Object.freeze(['yesterday', 'last7', 'last30', 'last90', 'month', 'year']);
export const SCHEDULE_FREQUENCIES = Object.freeze(['daily', 'weekly', 'monthly']);
export const MAX_RECIPIENTS = 10;
const LEASE_MS = 10 * 60 * 1000;
const MAX_CONSECUTIVE_FAILURES = 5;
const DAY = 86400000;

export function scheduledReportsEnabled(env = process.env) {
  return env.ANALYTICS_SCHEDULED_REPORTS === 'enabled';
}

export { isValidTimeZone };

function zonedParts(instant, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(instant)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, Number(p.value)])
  );
  return { year: parts.year, month: parts.month, day: parts.day };
}

// The first occurrence strictly after `after`, in the schedule's time zone.
export function computeNextRun({ frequency, dayOfWeek, dayOfMonth, timeOfDay, timeZone }, after) {
  const [hour, minute] = timeOfDay.split(':').map(Number);
  const start = zonedParts(after, timeZone);
  const base = Date.UTC(start.year, start.month - 1, start.day);
  for (let i = 0; i <= 62; i += 1) {
    const d = new Date(base + i * DAY);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    if (frequency === 'weekly' && d.getUTCDay() !== dayOfWeek) continue;
    if (frequency === 'monthly' && day !== dayOfMonth) continue;
    const instant = zonedTimeToUtc({ year, month, day, hour, minute }, timeZone);
    if (instant > after) return instant;
  }
  throw new Error('No next occurrence found');
}

// --- Validation --------------------------------------------------------------------------------

const bad = (message, details) => new ApiError(422, 'VALIDATION_ERROR', message, details);

export function validateScheduleInput(input, { partial = false, existing = null } = {}) {
  const src = input || {};
  const merged = { ...(existing || {}), ...src };
  const out = {};
  const has = (k) => !partial || Object.prototype.hasOwnProperty.call(src, k);
  if (has('name')) {
    const name = typeof merged.name === 'string' ? merged.name.trim() : '';
    if (!name || name.length > 100) throw bad('Give the schedule a name of at most 100 characters.', { name: 'Required.' });
    out.name = name;
  }
  if (has('module')) {
    if (!IMPLEMENTED_MODULES.includes(merged.module) || merged.module === 'real-time') throw bad('Choose an analytics module that can be scheduled.', { module: 'Invalid.' });
    out.module = merged.module;
  }
  if (has('range')) {
    if (!SCHEDULE_RANGES.includes(merged.range)) throw bad('Choose a relative report period.', { range: 'Invalid.' });
    out.range = merged.range;
  }
  if (has('compare')) {
    if (!COMPARISONS.includes(merged.compare)) throw bad('Choose a comparison.', { compare: 'Invalid.' });
    out.compare = merged.compare;
  }
  if (has('filters') || has('module')) {
    try {
      out.filters = validateReportFilters(merged.filters || {}, MODULE_FILTERS[merged.module] || []);
    } catch (err) {
      throw bad(err.message, { filters: 'Invalid.' });
    }
  }
  if (has('format')) {
    if (!EXPORT_FORMATS[merged.format]) throw bad('Choose PDF, CSV or Excel.', { format: 'Invalid.' });
    out.format = merged.format;
  }
  if (has('frequency') || has('dayOfWeek') || has('dayOfMonth')) {
    if (!SCHEDULE_FREQUENCIES.includes(merged.frequency)) throw bad('Choose daily, weekly or monthly.', { frequency: 'Invalid.' });
    out.frequency = merged.frequency;
    out.dayOfWeek = merged.frequency === 'weekly' ? Number(merged.dayOfWeek) : null;
    out.dayOfMonth = merged.frequency === 'monthly' ? Number(merged.dayOfMonth) : null;
    if (merged.frequency === 'weekly' && !(Number.isInteger(out.dayOfWeek) && out.dayOfWeek >= 0 && out.dayOfWeek <= 6)) throw bad('Choose a day of the week.', { dayOfWeek: 'Invalid.' });
    if (merged.frequency === 'monthly' && !(Number.isInteger(out.dayOfMonth) && out.dayOfMonth >= 1 && out.dayOfMonth <= 28)) throw bad('Choose a day of the month from 1 to 28.', { dayOfMonth: 'Invalid.' });
  }
  if (has('timeOfDay')) {
    if (typeof merged.timeOfDay !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(merged.timeOfDay)) throw bad('Give a time as HH:MM.', { timeOfDay: 'Invalid.' });
    out.timeOfDay = merged.timeOfDay;
  }
  if (has('timeZone')) {
    if (!isValidTimeZone(merged.timeZone)) throw bad('Give a valid time zone, for example Asia/Kolkata.', { timeZone: 'Invalid.' });
    out.timeZone = merged.timeZone;
  }
  if (has('recipients')) {
    const ids = Array.isArray(merged.recipients) ? [...new Set(merged.recipients.map(String))] : [];
    if (!ids.length || ids.length > MAX_RECIPIENTS || ids.some((id) => !/^[a-f0-9]{24}$/i.test(id))) {
      throw bad(`Choose between 1 and ${MAX_RECIPIENTS} administrator recipients.`, { recipients: 'Invalid.' });
    }
    out.recipients = ids;
  }
  return out;
}

// --- Recipient authorisation ----------------------------------------------------------------------

// Active administrator accounts that would themselves be allowed to read AND
// export analytics (same permission cap and rollout rules as a session). With
// `marketingOnly`, only Marketing accounts qualify.
export async function authorisedRecipients(ids, { env = process.env, marketingOnly = false } = {}) {
  const users = await UserModel.find({ _id: { $in: ids }, status: 'active' }, { email: 1, name: 1, roleKey: 1 }).lean();
  const roles = await RoleModel.find({ key: { $in: [...new Set(users.map((u) => u.roleKey))] } }, { key: 1, permissions: 1 }).lean();
  const roleByKey = new Map(roles.map((r) => [r.key, r]));
  const authorised = [];
  for (const user of users) {
    const role = roleByKey.get(user.roleKey);
    if (!role) continue;
    if (marketingOnly && user.roleKey !== 'marketing_admin') continue;
    const permissions = sessionPermissions(user.roleKey, role.permissions, env);
    if (canReceiveReports(analyticsAccessFor({ roleKey: user.roleKey, permissions }))) authorised.push({ id: String(user._id), email: user.email, name: user.name, roleKey: user.roleKey });
  }
  const ok = new Set(authorised.map((u) => u.id));
  return { authorised, rejected: ids.map(String).filter((id) => !ok.has(id)) };
}

// Who a manager may choose: Super Admin may choose any authorised
// administrator; a Marketing manager only authorised Marketing accounts.
export async function recipientOptions(access, { env = process.env } = {}) {
  const roleKeys = access.kind === 'admin' ? ['super_admin', 'marketing_admin'] : ['marketing_admin'];
  const users = await UserModel.find({ roleKey: { $in: roleKeys }, status: 'active' }, { _id: 1 }).limit(200).lean();
  const { authorised } = await authorisedRecipients(users.map((u) => String(u._id)), { env });
  return authorised.map(({ id, name, email, roleKey }) => ({ id, name, email, roleKey }));
}

// --- Runner --------------------------------------------------------------------------------

const auditActor = (user) => ({ _id: user?.id ?? null, email: user?.email ?? null });
const SYSTEM_ACTOR = Object.freeze({ _id: null, email: 'scheduled-analytics-reports' });

async function renderReport(body, format) {
  if (format === 'csv') return renderCsv(body);
  if (format === 'xlsx') return renderXlsx(body);
  return renderPdf(body);
}

async function settle(schedule, owner, now, outcome) {
  const failures = outcome.status === 'failed' ? (schedule.consecutiveFailures || 0) + 1 : 0;
  const disable = failures >= MAX_CONSECUTIVE_FAILURES;
  const updated = await AnalyticsReportScheduleModel.updateOne(
    { _id: schedule._id, 'lease.owner': owner },
    {
      $set: {
        lastRun: { status: outcome.status, occurrence: outcome.occurrence, finishedAt: now(), errorCode: outcome.errorCode || null },
        consecutiveFailures: failures,
        nextRunAt: computeNextRun(schedule, now()),
        lease: { owner: null, expiresAt: null },
        ...(disable ? { enabled: false } : {}),
      },
    }
  );
  if (disable && updated.modifiedCount) {
    await recordAudit({ actor: SYSTEM_ACTOR, action: 'analytics.schedule.auto_disabled', targetType: 'AnalyticsReportSchedule', targetId: schedule._id, details: { consecutiveFailures: failures } });
  }
}

// Runs every due, enabled schedule once. `deliver` sends the rendered report
// ({ to, subject, text, attachments }); it is injected so that nothing is
// sent unless the server wires a real mailer AND enables scheduled reports.
export async function runDueSchedules({ deps, deliver, owner = crypto.randomUUID(), now = () => new Date(), env = process.env, limit = 10 }) {
  const results = [];
  for (let i = 0; i < limit; i += 1) {
    const at = now();
    // eslint-disable-next-line no-await-in-loop
    const schedule = await AnalyticsReportScheduleModel.findOneAndUpdate(
      { enabled: true, nextRunAt: { $lte: at }, $or: [{ 'lease.expiresAt': null }, { 'lease.expiresAt': { $lte: at } }] },
      { $set: { lease: { owner, expiresAt: new Date(at.getTime() + LEASE_MS) } } },
      { sort: { nextRunAt: 1 }, new: true }
    ).lean();
    if (!schedule) break;
    const occurrence = schedule.nextRunAt;
    try {
      // eslint-disable-next-line no-await-in-loop
      await AnalyticsReportRunModel.create({ scheduleId: schedule._id, occurrence, status: 'running', leaseOwner: owner, startedAt: at });
    } catch (err) {
      if (err?.code !== 11000) throw err;
      // This occurrence was already handled (another instance or a retry):
      // never deliver it twice; just move the schedule on.
      // eslint-disable-next-line no-await-in-loop
      await AnalyticsReportScheduleModel.updateOne({ _id: schedule._id, 'lease.owner': owner }, { $set: { nextRunAt: computeNextRun(schedule, now()), lease: { owner: null, expiresAt: null } } });
      results.push({ scheduleId: String(schedule._id), status: 'duplicate-skipped' });
      continue;
    }
    let outcome;
    try {
      // eslint-disable-next-line no-await-in-loop
      // Permissions are re-validated at every run, before anything is
      // generated: recipients who lost read or export access (or left
      // Marketing, for a Marketing schedule) are dropped.
      const { authorised, rejected } = await authorisedRecipients(schedule.recipients.map(String), { env, marketingOnly: schedule.department === 'marketing' });
      if (!authorised.length) throw Object.assign(new Error('no authorised recipients'), { code: 'NO_AUTHORISED_RECIPIENTS' });
      // eslint-disable-next-line no-await-in-loop
      const body = await buildModuleReport({ deps, moduleKey: schedule.module, rawQuery: { range: schedule.range, compare: schedule.compare, ...(schedule.filters || {}) }, access: { kind: 'viewer' } });
      if (body.state !== 'ok') throw Object.assign(new Error('not connected'), { code: 'ANALYTICS_NOT_CONNECTED' });
      // eslint-disable-next-line no-await-in-loop
      const file = await renderReport(body, schedule.format);
      const period = `${body.range.current.startDate} to ${body.range.current.endDate}`;
      // eslint-disable-next-line no-await-in-loop
      await deliver({
        to: authorised.map((u) => u.email),
        subject: `Website analytics: ${MODULE_TITLES[schedule.module]} (${period})`,
        text: `The scheduled website analytics report "${schedule.name}" for ${period} is attached.\n\nYou receive it as an administrator with analytics access. A Super Admin or the Marketing team can change or stop this schedule in the admin area.`,
        attachments: [{ filename: `analytics-${schedule.module}-${body.range.current.startDate}-${body.range.current.endDate}.${EXPORT_FORMATS[schedule.format].extension}`, content: file, contentType: EXPORT_FORMATS[schedule.format].contentType }],
      });
      // eslint-disable-next-line no-await-in-loop
      await AnalyticsReportRunModel.updateOne({ scheduleId: schedule._id, occurrence }, { $set: { status: 'succeeded', finishedAt: now(), format: schedule.format, recipientCount: authorised.length, bytes: file.length } });
      // eslint-disable-next-line no-await-in-loop
      await recordAudit({ actor: SYSTEM_ACTOR, action: 'analytics.schedule.delivered', targetType: 'AnalyticsReportSchedule', targetId: schedule._id, details: { module: schedule.module, format: schedule.format, recipientCount: authorised.length, recipientsDropped: rejected.length, occurrence } });
      outcome = { status: 'succeeded', occurrence };
    } catch (err) {
      const errorCode = typeof err?.code === 'string' && /^[A-Z_]{3,40}$/.test(err.code) ? err.code : 'REPORT_FAILED';
      // A partial delivery reports how many recipients were reached (a count only).
      const delivered = Number.isInteger(err?.deliveredCount) && err.deliveredCount >= 0 ? { recipientCount: err.deliveredCount } : {};
      // eslint-disable-next-line no-await-in-loop
      await AnalyticsReportRunModel.updateOne({ scheduleId: schedule._id, occurrence }, { $set: { status: 'failed', finishedAt: now(), errorCode, ...delivered } });
      // eslint-disable-next-line no-await-in-loop
      await recordAudit({ actor: SYSTEM_ACTOR, action: 'analytics.schedule.failed', targetType: 'AnalyticsReportSchedule', targetId: schedule._id, details: { module: schedule.module, errorCode, occurrence, ...delivered } });
      outcome = { status: 'failed', occurrence, errorCode };
    }
    // eslint-disable-next-line no-await-in-loop
    await settle(schedule, owner, now, outcome);
    results.push({ scheduleId: String(schedule._id), ...outcome });
  }
  return results;
}

// In-process scheduler: one run at a time per instance (in-flight guard);
// cross-instance safety comes from the lease and the unique run records.
// Nothing is scheduled (no timer, no database access, no delivery) unless
// ANALYTICS_SCHEDULED_REPORTS is exactly 'enabled' AND a delivery function is
// supplied. stop() clears the timer and waits for a run in progress, so the
// server can stop it before disconnecting the database.
export function startAnalyticsReportScheduler({ deps, deliver, intervalMs = 60000, env = process.env, logger = console }) {
  if (!scheduledReportsEnabled(env) || typeof deliver !== 'function' || typeof deps !== 'function') return { stop: async () => {}, enabled: false };
  let inFlight = null;
  let stopped = false;
  const tick = () => {
    if (inFlight || stopped) return;
    inFlight = Promise.resolve()
      .then(() => runDueSchedules({ deps: deps(), deliver, env }))
      // A code or error class name only: never a message that could carry
      // report contents, addresses or credentials.
      .catch((err) => logger.error(`[analytics] scheduled report run failed (${safeErrorLabel(err)})`))
      .finally(() => {
        inFlight = null;
      });
  };
  const timer = setInterval(tick, Math.max(10000, intervalMs));
  timer.unref?.();
  return {
    enabled: true,
    // Runs one cycle now (or joins the one in progress); used by tests.
    async runOnce() {
      tick();
      await inFlight;
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      await inFlight;
    },
  };
}

function safeErrorLabel(err) {
  if (typeof err?.code === 'string' && /^[A-Z_]{3,40}$/.test(err.code)) return err.code;
  if (typeof err?.name === 'string' && /^[A-Za-z]{1,40}$/.test(err.name)) return err.name;
  return 'error';
}

// --- Management (used by the routes) -------------------------------------------------------------

export function scheduleScope(access) {
  return access.kind === 'admin' ? {} : { department: 'marketing' };
}

export function serialiseSchedule(s, recipients = null) {
  return {
    id: String(s._id),
    name: s.name,
    module: s.module,
    moduleTitle: MODULE_TITLES[s.module] || s.module,
    range: s.range,
    compare: s.compare,
    filters: s.filters || {},
    format: s.format,
    frequency: s.frequency,
    dayOfWeek: s.dayOfWeek,
    dayOfMonth: s.dayOfMonth,
    timeOfDay: s.timeOfDay,
    timeZone: s.timeZone,
    recipients: recipients || s.recipients.map((id) => ({ id: String(id) })),
    enabled: s.enabled,
    department: s.department,
    version: s.version,
    nextRunAt: s.nextRunAt,
    lastRun: s.lastRun,
    consecutiveFailures: s.consecutiveFailures,
    createdByEmail: s.createdByEmail,
    updatedByEmail: s.updatedByEmail,
    updatedAt: s.updatedAt,
  };
}

export async function auditSchedule(req, action, schedule, details = {}) {
  await recordAudit({ actor: auditActor(req.user), action, targetType: 'AnalyticsReportSchedule', targetId: schedule._id ?? schedule.id, details: { module: schedule.module, ...details }, req });
}

export { auditActor };
