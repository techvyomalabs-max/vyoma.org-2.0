import { Router } from 'express';
import { FormSubmissionModel } from '../forms/formSubmission.model.js';
import { NewsletterSubscriberStatusModel, OPT_OUT_SOURCES } from './newsletterSubscriberStatus.model.js';
import { departmentOf } from '../auth/departmentScopes.js';
import { parseSearchTerm, escapeRegex } from '../../utils/searchQuery.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { csvRow } from '../../utils/csv.js';
import { recordAudit } from '../audit/audit.service.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { makeRateLimiter } from '../../middleware/rateLimit.js';

// Newsletter subscriber management (Marketing).
//
// Design: the subscriber list is DERIVED ON READ from the original
// newsletter sign-up submissions (FormSubmission, formKey 'newsletter') by
// one aggregation that normalises each email (trimmed, lower-cased) and
// groups to one row per address. The submissions are only ever read here --
// never updated, deleted or re-written -- so no migration or sync job is
// needed and the list is always current. The only state this module writes
// is NewsletterSubscriberStatus (one document per normalised email, created
// by an explicit administrator action), which makes opt-outs durable.
//
// Status rules:
//   - no status document           -> active
//   - opted out                    -> unsubscribed, permanently, until an
//                                     administrator reactivates with an
//                                     explicit confirmation and a reason;
//   - a new public sign-up after an opt-out never reactivates: the row stays
//     unsubscribed and is flagged `signupAfterOptOut` for a person to review.
//
// Access: a department role may use this only if it is marketing_admin AND
// holds the specific newsletter-subscribers:* permission (all PROPOSED, not
// active); every other department role is refused even if the permission is
// misassigned. Core administrators follow the existing forms conventions:
// read with forms:read, status changes with forms:write, and -- like every
// other department-data export -- export with the '*' wildcard only.
//
// No email is ever sent from here, and nothing here touches the public
// subscription form or the public forms API.
//
// Privacy: every response carries Cache-Control: no-store; audit entries
// never contain subscriber addresses or the free-text opt-out/reactivation
// reason (only that one was supplied, its length and the source category);
// the export is rate limited per user and is delivered only after its audit
// entry has been recorded (fail closed).

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE = 10000;
export const MAX_EXPORT_ROWS = 5000;
export const MAX_REASON_LENGTH = 500;
export const MAX_EMAIL_LENGTH = 254;
const MAX_SOURCE_IDS = 20;
const QUERY_TIME_LIMIT_MS = 10000;
const LIST_FILTERS = Object.freeze(['active', 'unsubscribed', 'review']);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// --- Access ------------------------------------------------------------------------------------

const DEPARTMENT_PERMISSION = Object.freeze({
  read: 'newsletter-subscribers:read',
  manage: 'newsletter-subscribers:manage',
  export: 'newsletter-subscribers:export',
});
const CORE_PERMISSIONS = Object.freeze({ read: ['forms:read'], manage: ['forms:write'], export: [] });

export function subscriberAccessFor(user, mode) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const department = departmentOf(user?.roleKey);
  if (department) {
    return department === 'marketing' && permissions.includes(DEPARTMENT_PERMISSION[mode])
      ? { kind: 'department', department }
      : { kind: 'denied' };
  }
  if (permissions.includes('*') || CORE_PERMISSIONS[mode].some((p) => permissions.includes(p))) return { kind: 'core', department: null };
  return { kind: 'denied' };
}

function requireSubscriberAccess(mode) {
  return (req, _res, next) => {
    if (!req.user) return next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.'));
    const access = subscriberAccessFor(req.user, mode);
    if (access.kind === 'denied') return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
    req.subscriberAccess = access;
    return next();
  };
}

// --- Validation ---------------------------------------------------------------------------------

// The single normalised email identity (trimmed, lower-cased) used by
// subscriber management and by every opt-out suppression check.
// `normaliseEmail` applies it in JavaScript (request input);
// `normalisedEmailExpression` applies it inside the database (stored
// submissions). The two must stay in step.
export function normaliseEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function normalisedEmailExpression(fieldPath) {
  return { $toLower: { $trim: { input: fieldPath } } };
}

// Aggregation stages that drop every document whose email (at `fieldPath`,
// e.g. '$values.email') belongs to an opted-out subscriber, using the same
// identity as the subscriber list. Read-only: the temporary fields exist
// only on the pipeline documents and are removed again.
export function optedOutSuppressionStages(fieldPath) {
  return [
    {
      $set: {
        _suppressionEmailKey: { $cond: [{ $eq: [{ $type: fieldPath }, 'string'] }, normalisedEmailExpression(fieldPath), null] },
      },
    },
    {
      $lookup: {
        from: NewsletterSubscriberStatusModel.collection.collectionName,
        localField: '_suppressionEmailKey',
        foreignField: 'emailKey',
        as: '_suppressionState',
      },
    },
    { $match: { '_suppressionState.status': { $ne: 'unsubscribed' } } },
    { $unset: ['_suppressionEmailKey', '_suppressionState'] },
  ];
}

function refuseUnexpected(source, allowed, where) {
  const unexpected = Object.keys(source || {}).filter((key) => !allowed.includes(key)).sort();
  if (unexpected.length) {
    throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported ${where}: ${unexpected.join(', ')}.`, { unexpectedFields: unexpected });
  }
}

function boundedInteger(raw, name, { min, max, fallback }) {
  const value = expectScalarQueryParam(raw, name);
  if (value === undefined || value === '') return fallback;
  if (!/^\d{1,6}$/.test(value)) throw new ApiError(422, 'VALIDATION_ERROR', `${name} must be a whole number.`);
  const number = Number(value);
  if (number < min || number > max) throw new ApiError(422, 'VALIDATION_ERROR', `${name} must be between ${min} and ${max}.`);
  return number;
}

export function parseListQuery(query) {
  refuseUnexpected(query, ['page', 'limit', 'q', 'status'], 'query parameters');
  const page = boundedInteger(query.page, 'page', { min: 1, max: MAX_PAGE, fallback: 1 });
  const limit = boundedInteger(query.limit, 'limit', { min: 1, max: MAX_PAGE_SIZE, fallback: DEFAULT_PAGE_SIZE });
  const term = parseSearchTerm(query.q);
  const status = expectScalarQueryParam(query.status, 'status') || undefined;
  if (status !== undefined && !LIST_FILTERS.includes(status)) {
    throw new ApiError(422, 'VALIDATION_ERROR', `status must be one of: ${LIST_FILTERS.join(', ')}.`);
  }
  return { page, limit, term: term ? term.toLowerCase() : undefined, status };
}

function plainBody(req) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(422, 'VALIDATION_ERROR', 'A JSON object body is required.');
  return body;
}

function requiredEmail(value) {
  if (typeof value !== 'string') throw new ApiError(422, 'VALIDATION_ERROR', 'email is required.', { email: 'Required.' });
  const email = normaliseEmail(value);
  if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'email is not a valid address.', { email: 'Invalid email.' });
  }
  return email;
}

function requiredReason(value) {
  const reason = typeof value === 'string' ? value.trim() : '';
  if (!reason) throw new ApiError(422, 'VALIDATION_ERROR', 'reason is required.', { reason: 'Required.' });
  if (reason.length > MAX_REASON_LENGTH) throw new ApiError(422, 'VALIDATION_ERROR', `reason must be at most ${MAX_REASON_LENGTH} characters.`, { reason: 'Too long.' });
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(reason)) throw new ApiError(422, 'VALIDATION_ERROR', 'reason contains unsupported characters.', { reason: 'Invalid.' });
  return reason;
}

// --- Derivation ---------------------------------------------------------------------------------

// Builds the read-only aggregation over the original newsletter submissions.
// `match` filters the derived rows (after status is resolved).
export function buildSubscriberPipeline({ term, statusFilter, emailKey } = {}) {
  const pipeline = [
    { $match: { formKey: 'newsletter', 'values.email': { $type: 'string' } } },
    { $project: { submittedAt: 1, emailKey: normalisedEmailExpression('$values.email') } },
    { $match: { emailKey: emailKey !== undefined ? emailKey : { $ne: '' } } },
  ];
  if (term) pipeline.push({ $match: { emailKey: { $regex: escapeRegex(term) } } });
  pipeline.push(
    { $sort: { submittedAt: 1, _id: 1 } },
    {
      $group: {
        _id: '$emailKey',
        firstSubscribedAt: { $min: '$submittedAt' },
        lastSubscribedAt: { $max: '$submittedAt' },
        submissionCount: { $sum: 1 },
        sourceSubmissionIds: { $push: '$_id' },
      },
    },
    { $lookup: { from: NewsletterSubscriberStatusModel.collection.collectionName, localField: '_id', foreignField: 'emailKey', as: 'state' } },
    { $set: { state: { $arrayElemAt: ['$state', 0] } } },
    { $set: { status: { $ifNull: ['$state.status', 'active'] } } },
    {
      $set: {
        signupAfterOptOut: {
          $and: [{ $eq: ['$status', 'unsubscribed'] }, { $gt: ['$lastSubscribedAt', { $ifNull: ['$state.optOut.at', '$lastSubscribedAt'] }] }],
        },
      },
    }
  );
  if (statusFilter === 'active') pipeline.push({ $match: { status: 'active' } });
  if (statusFilter === 'unsubscribed') pipeline.push({ $match: { status: 'unsubscribed' } });
  if (statusFilter === 'review') pipeline.push({ $match: { signupAfterOptOut: true } });
  return pipeline;
}

const ITEM_PROJECTION = Object.freeze({
  _id: 0,
  email: '$_id',
  status: 1,
  signupAfterOptOut: 1,
  firstSubscribedAt: 1,
  lastSubscribedAt: 1,
  submissionCount: 1,
  sourceSubmissionIds: { $slice: ['$sourceSubmissionIds', MAX_SOURCE_IDS] },
  optOut: { $cond: [{ $ifNull: ['$state.optOut.at', false] }, '$state.optOut', null] },
  reactivated: { $cond: [{ $ifNull: ['$state.reactivated.at', false] }, '$state.reactivated', null] },
  history: { $ifNull: ['$state.events', []] },
});

export async function listSubscribers({ page, limit, term, status }) {
  const pipeline = [
    ...buildSubscriberPipeline({ term, statusFilter: status }),
    { $sort: { lastSubscribedAt: -1, _id: 1 } },
    { $facet: { items: [{ $skip: (page - 1) * limit }, { $limit: limit }, { $project: ITEM_PROJECTION }], total: [{ $count: 'n' }] } },
  ];
  const [result] = await FormSubmissionModel.aggregate(pipeline).option({ maxTimeMS: QUERY_TIME_LIMIT_MS });
  return { items: result?.items || [], total: result?.total?.[0]?.n || 0 };
}

async function findSubscriber(emailKey) {
  const [row] = await FormSubmissionModel.aggregate([...buildSubscriberPipeline({ emailKey }), { $project: ITEM_PROJECTION }]).option({ maxTimeMS: QUERY_TIME_LIMIT_MS });
  return row || null;
}

// --- Handlers -----------------------------------------------------------------------------------

const actorOf = (req) => ({ id: String(req.user.id), email: req.user.email || null });
const NOT_FOUND = () => new ApiError(404, 'SUBSCRIBER_NOT_FOUND', 'No newsletter sign-up exists for this email.');

async function audit(req, action, targetId, details) {
  await recordAudit({
    actor: { _id: req.user.id, email: req.user.email },
    action,
    targetType: 'NewsletterSubscriber',
    targetId,
    details: { ...details, access: req.subscriberAccess.kind, department: req.subscriberAccess.department },
    req,
  });
}

// Required audit: unlike recordAudit (best effort), a failure here is an
// error, so the caller sends nothing. Logs no personal data.
async function requiredAudit(req, action, details) {
  try {
    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email || null,
      action,
      targetType: 'NewsletterSubscriber',
      targetId: null,
      details: { ...details, access: req.subscriberAccess.kind, department: req.subscriberAccess.department },
      ip: req.ip || null,
    });
  } catch (err) {
    console.error('[newsletter] could not record a required audit entry:', action, err?.name || 'Error');
    throw new ApiError(503, 'AUDIT_UNAVAILABLE', 'The export could not be audited, so nothing was exported. Please try again later.');
  }
}

// Audit details for a free-text reason: never the text itself.
const reasonSummary = (reason) => ({ reasonProvided: Boolean(reason), reasonLength: reason ? reason.length : 0 });

// GET /api/v1/admin/newsletter-subscribers?page=&limit=&q=&status=
export async function listSubscribersHandler(req, res, next) {
  try {
    const query = parseListQuery(req.query);
    const { items, total } = await listSubscribers(query);
    return sendSuccess(res, items, { meta: { page: query.page, limit: query.limit, total } });
  } catch (err) {
    return next(err);
  }
}

// POST /api/v1/admin/newsletter-subscribers/opt-out  { email, reason, source }
export async function optOutHandler(req, res, next) {
  try {
    const body = plainBody(req);
    refuseUnexpected(body, ['email', 'reason', 'source'], 'fields');
    const emailKey = requiredEmail(body.email);
    const reason = requiredReason(body.reason);
    if (!OPT_OUT_SOURCES.includes(body.source)) {
      throw new ApiError(422, 'VALIDATION_ERROR', `source must be one of: ${OPT_OUT_SOURCES.join(', ')}.`, { source: 'Invalid.' });
    }
    const subscriber = await findSubscriber(emailKey);
    if (!subscriber) throw NOT_FOUND();
    if (subscriber.status === 'unsubscribed') throw new ApiError(409, 'ALREADY_UNSUBSCRIBED', 'This subscriber has already opted out.');

    const at = new Date();
    const by = actorOf(req);
    const optOut = { at, by, reason, source: body.source };
    let doc;
    try {
      // Conditional on the current state: a concurrent opt-out cannot be
      // recorded twice (the unique emailKey index refuses a second insert).
      doc = await NewsletterSubscriberStatusModel.findOneAndUpdate(
        { emailKey, status: { $ne: 'unsubscribed' } },
        { $set: { status: 'unsubscribed', optOut }, $push: { events: { action: 'opted_out', ...optOut } } },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
      );
    } catch (err) {
      if (err?.code === 11000) throw new ApiError(409, 'ALREADY_UNSUBSCRIBED', 'This subscriber has already opted out.');
      throw err;
    }
    await audit(req, 'newsletter_subscribers.opted_out', doc._id, { previousStatus: subscriber.status, newStatus: 'unsubscribed', source: body.source, ...reasonSummary(reason) });
    return sendSuccess(res, await findSubscriber(emailKey));
  } catch (err) {
    return next(err);
  }
}

// POST /api/v1/admin/newsletter-subscribers/reactivate  { email, reason, confirmReactivation: true }
export async function reactivateHandler(req, res, next) {
  try {
    const body = plainBody(req);
    refuseUnexpected(body, ['email', 'reason', 'confirmReactivation'], 'fields');
    const emailKey = requiredEmail(body.email);
    if (body.confirmReactivation !== true) {
      throw new ApiError(422, 'CONFIRMATION_REQUIRED', 'This subscriber opted out. Reactivating needs explicit confirmation (confirmReactivation: true).', {
        confirmReactivation: 'Required.',
      });
    }
    const reason = requiredReason(body.reason);
    const subscriber = await findSubscriber(emailKey);
    if (!subscriber) throw NOT_FOUND();
    if (subscriber.status !== 'unsubscribed') throw new ApiError(409, 'NOT_UNSUBSCRIBED', 'Only an opted-out subscriber can be reactivated.');

    const reactivated = { at: new Date(), by: actorOf(req), reason };
    const doc = await NewsletterSubscriberStatusModel.findOneAndUpdate(
      { emailKey, status: 'unsubscribed' },
      { $set: { status: 'active', reactivated }, $push: { events: { action: 'reactivated', ...reactivated } } },
      { new: true, runValidators: true }
    );
    if (!doc) throw new ApiError(409, 'NOT_UNSUBSCRIBED', 'Only an opted-out subscriber can be reactivated.');
    await audit(req, 'newsletter_subscribers.reactivated', doc._id, {
      previousStatus: 'unsubscribed',
      newStatus: 'active',
      ...reasonSummary(reason),
      optedOutAt: subscriber.optOut?.at ?? null,
      signupAfterOptOut: Boolean(subscriber.signupAfterOptOut),
    });
    return sendSuccess(res, await findSubscriber(emailKey));
  } catch (err) {
    return next(err);
  }
}

const EXPORT_COLUMNS = Object.freeze([
  ['email', (row) => row.email],
  ['firstSubscribedAt', (row) => row.firstSubscribedAt],
  ['lastSubscribedAt', (row) => row.lastSubscribedAt],
  ['signUpCount', (row) => row.submissionCount],
]);

// GET /api/v1/admin/newsletter-subscribers/export -- ACTIVE subscribers only.
export async function exportActiveHandler(req, res, next) {
  try {
    refuseUnexpected(req.query, [], 'query parameters');
    const rows = await FormSubmissionModel.aggregate([
      ...buildSubscriberPipeline({ statusFilter: 'active' }),
      { $sort: { _id: 1 } },
      { $limit: MAX_EXPORT_ROWS + 1 },
      { $project: { _id: 0, email: '$_id', firstSubscribedAt: 1, lastSubscribedAt: 1, submissionCount: 1 } },
    ]).option({ maxTimeMS: QUERY_TIME_LIMIT_MS });
    if (rows.length > MAX_EXPORT_ROWS) {
      throw new ApiError(422, 'EXPORT_TOO_LARGE', `More than ${MAX_EXPORT_ROWS} active subscribers match; the export was refused rather than truncated.`, {
        matched: `>${MAX_EXPORT_ROWS}`,
        maxRows: MAX_EXPORT_ROWS,
      });
    }
    // Counts only -- never the exported addresses. Recorded before any data
    // is sent: if it cannot be recorded, nothing is exported.
    await requiredAudit(req, 'newsletter_subscribers.exported', { status: 'active', rowCount: rows.length });
    const day = new Date().toISOString().slice(0, 10);
    res.status(200).set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="newsletter-active-subscribers-${day}.csv"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    const body = ['﻿', csvRow(EXPORT_COLUMNS.map(([name]) => name)), ...rows.map((row) => csvRow(EXPORT_COLUMNS.map(([, value]) => value(row))))].join('');
    res.end(body);
    return undefined;
  } catch (err) {
    return next(err);
  }
}

export const EXPORT_RATE_LIMIT = Object.freeze({ windowMs: 15 * 60 * 1000, max: 30 });

// Every response of this router may carry subscriber personal data.
function noStore(_req, res, next) {
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  next();
}

// Access is checked before the export limiter, so a refused caller never
// reaches (or consumes) it. The limiter is keyed per authenticated user.
export function createNewsletterSubscribersRouter({ exportLimiter } = {}) {
  const limiter =
    exportLimiter ??
    makeRateLimiter({ ...EXPORT_RATE_LIMIT, keyGenerator: (req) => `newsletter-subscribers-export:${req.user?.id ?? 'anonymous'}` });
  const router = Router();
  router.use(noStore);
  router.get('/', requireSubscriberAccess('read'), listSubscribersHandler);
  router.get('/export', requireSubscriberAccess('export'), limiter, exportActiveHandler);
  router.post('/opt-out', requireSubscriberAccess('manage'), optOutHandler);
  router.post('/reactivate', requireSubscriberAccess('manage'), reactivateHandler);
  return router;
}

// Mounted under /api/v1/admin (requireAuth already applied there).
export const newsletterSubscribersRouter = createNewsletterSubscribersRouter();
