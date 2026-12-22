import { ContentModel } from './content.model.js';
import { ContentRevisionModel } from './contentRevision.model.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import { validateTestimonialContent, isTestimonialContentType } from './validateTestimonialContent.js';
import { invalidatePublicContentCache } from './publicContentCache.js';
import { invalidateOptimizationCache } from '../../middleware/optimizationEngine.js';
import { notifySeoSyncForContentType } from '../seo/seoSync.service.js';
import { validateJoinUsContent, pruneOldRevisions } from './content.admin.controller.js';
import { publishWithRevision, operationPipelineSet, VISIBLE_REVISION_FILTER } from './contentConcurrency.js';
import { twinBaselineForPublish, twinBaselineSet } from './publicContentTwins.js';
import {
  departmentOf,
  cmsSectionsFor,
  cmsTypesFor,
  filterContentSections,
  planSectionDraft,
  planSectionPublish,
  sectionRevisionToken,
} from '../auth/departmentScopes.js';

// Section-level CMS access for department administrator roles.
//
// Core administrators (super_admin / admin) never reach this file: the
// route-level dispatcher below sends them to the existing handlers in
// content.admin.controller.js, which are unchanged. Department roles never
// reach the existing handlers. Unpublish and whole-document revision
// restore are not dispatched here at all -- they keep their existing
// content:write guard, so department roles are always refused.
//
// Department rules (definitions in ../auth/departmentScopes.js):
// - only page types with at least one owned section are visible;
// - every response contains only the role's own sections (published data,
//   draft, preview and revision snapshots), with no publisher metadata;
// - draft saves change only the role's own 'direct' sections, atomically,
//   never replacing the shared draft; any change to another section, an
//   unknown section or an approval-controlled section is refused;
// - stale edits are refused (409) via an optimistic-concurrency token that
//   covers only the role's own sections;
// - publishing copies only the role's own 'direct' sections into the live
//   data; it never publishes other departments' pending changes or
//   approval-controlled sections, and never changes the page's status.

const DEPARTMENT_PERMISSION_ACTIONS = Object.freeze({
  read: ['edit', 'publish'],
  write: ['edit'],
  publish: ['publish'],
});
const CORE_PERMISSION = Object.freeze({ read: 'content:read', write: 'content:write', publish: 'content:write' });

const DEPARTMENT_CMS_PERMISSIONS = Object.freeze(
  ['finance', 'marketing', 'hr'].flatMap((department) => [`cms:${department}:edit`, `cms:${department}:publish`])
);
export const CMS_READ_PERMISSIONS = Object.freeze(['content:read', ...DEPARTMENT_CMS_PERMISSIONS]);
export const CMS_DRAFT_PERMISSIONS = Object.freeze(['content:write', ...DEPARTMENT_CMS_PERMISSIONS.filter((p) => p.endsWith(':edit'))]);
export const CMS_PUBLISH_PERMISSIONS = Object.freeze(['content:write', ...DEPARTMENT_CMS_PERMISSIONS.filter((p) => p.endsWith(':publish'))]);

const MAX_WRITE_ATTEMPTS = 3;

// Decides who handles a request. A department role ALWAYS takes the
// department path (whatever else it holds) and needs its own department's
// cms permission; a non-department role takes the existing path only with
// '*' or the existing content permission. Everything else is refused.
export function cmsAccessFor(user, mode) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const department = departmentOf(user?.roleKey);
  if (department) {
    const permitted = DEPARTMENT_PERMISSION_ACTIONS[mode].some((action) => permissions.includes(`cms:${department}:${action}`));
    return permitted ? { kind: 'department', roleKey: user.roleKey, department } : { kind: 'denied' };
  }
  if (permissions.includes('*') || permissions.includes(CORE_PERMISSION[mode])) return { kind: 'core' };
  return { kind: 'denied' };
}

export function dispatchCms(mode, coreHandler, departmentHandler) {
  return (req, res, next) => {
    const access = cmsAccessFor(req.user, mode);
    if (access.kind === 'core') return coreHandler(req, res, next);
    if (access.kind === 'department') {
      req.cmsAccess = access;
      return departmentHandler(req, res, next);
    }
    return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function rejectUnexpectedBodyFields(body, allowed) {
  const unexpected = Object.keys(isPlainObject(body) ? body : {}).filter((key) => !allowed.includes(key));
  if (unexpected.length) {
    throw new ApiError(422, 'VALIDATION_ERROR', `Unexpected fields: ${unexpected.sort().join(', ')}.`, { unexpectedFields: unexpected.sort() });
  }
}

// The content type may arrive as ?type= or body.type. For department roles
// both must be single strings and, if both are present, identical; the
// resolved type must be one the role owns sections in.
function resolveDepartmentType(req, roleKey) {
  const candidates = [];
  for (const value of [req.query?.type, req.body?.type]) {
    if (value === undefined) continue;
    if (typeof value !== 'string') throw new ApiError(422, 'VALIDATION_ERROR', 'type must be a single string.', { type: 'Invalid.' });
    candidates.push(value.trim());
  }
  if (!candidates.length || !candidates[0]) throw new ApiError(422, 'VALIDATION_ERROR', 'type is required.', { type: 'Required.' });
  if (candidates.length === 2 && candidates[0] !== candidates[1]) {
    throw new ApiError(400, 'TYPE_MISMATCH', 'The query and body content types do not match.');
  }
  const type = candidates[0];
  if (!cmsTypesFor(roleKey).includes(type)) {
    throw new ApiError(403, 'CONTENT_TYPE_FORBIDDEN', 'Your role has no access to this content type.');
  }
  return type;
}

function workingData(doc) {
  if (doc && doc.draftData != null) return isPlainObject(doc.draftData) ? doc.draftData : {};
  return isPlainObject(doc?.data) ? doc.data : {};
}

function departmentView(roleKey, type, doc) {
  const sections = cmsSectionsFor(roleKey, type);
  return {
    type,
    exists: Boolean(doc),
    status: doc?.status ?? 'draft',
    data: doc ? filterContentSections(roleKey, type, doc.data ?? null) : null,
    draftData: doc && doc.draftData != null ? filterContentSections(roleKey, type, doc.draftData) : null,
    editableSections: sections.direct,
    approvalSections: sections.approval,
    baseRevision: sectionRevisionToken(roleKey, type, workingData(doc)),
  };
}

// $expr equality on a field path against an exact literal value (missing
// fields compared by type, so "absent" and "null" stay distinct).
function fieldEquals(path, value) {
  if (value === undefined) return { $eq: [{ $type: `$${path}` }, 'missing'] };
  return { $eq: [`$${path}`, { $literal: value }] };
}

function isNullOrMissing(path) {
  return { $eq: [{ $ifNull: [`$${path}`, null] }, null] };
}

function afterWrite(type) {
  invalidatePublicContentCache(type);
  invalidateOptimizationCache(`/public/${type}`);
  notifySeoSyncForContentType(type);
}

function actorOf(req) {
  return { _id: req.user.id, email: req.user.email };
}

// GET /api/v1/admin/content/types
export async function listContentTypesForDepartment(req, res, next) {
  try {
    const owned = new Set(cmsTypesFor(req.cmsAccess.roleKey));
    const types = (await ContentModel.distinct('type')).filter((type) => owned.has(type)).sort();
    return sendSuccess(res, types);
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/content/types/coverage
//
// Configured ownership (CMS_SECTION_OWNERSHIP, the same source the
// department dashboard counts) set against the page documents that actually
// exist. /types above lists only existing, editable pages; this lists every
// configured page with `available: false` where its document is missing, so
// a missing document is reported as such rather than as "owns nothing".
// Read-only: nothing is created, seeded or changed.
export async function listContentCoverageForDepartment(req, res, next) {
  try {
    const { roleKey } = req.cmsAccess;
    const configured = cmsTypesFor(roleKey).sort();
    const existing = new Set(
      (await ContentModel.find({ type: { $in: configured } }, { type: 1, _id: 0 }).lean()).map((doc) => doc.type)
    );
    const pages = configured.map((type) => {
      const sections = cmsSectionsFor(roleKey, type);
      return {
        type,
        available: existing.has(type),
        editableSections: [...sections.direct],
        approvalSections: [...sections.approval],
      };
    });
    const count = (list) => list.reduce((sum, page) => sum + page.editableSections.length + page.approvalSections.length, 0);
    return sendSuccess(res, {
      pages,
      configuredSections: count(pages),
      availableSections: count(pages.filter((page) => page.available)),
    });
  } catch (err) {
    next(err);
  }
}

// Core administrators already see every page through /types and the core
// editor; coverage is a department view only.
export function contentCoverageNotApplicable(_req, _res, next) {
  next(new ApiError(404, 'NOT_APPLICABLE', 'Content coverage applies to department roles only.'));
}

// GET /api/v1/admin/content?type=
export async function getContentForDepartment(req, res, next) {
  try {
    const { roleKey } = req.cmsAccess;
    const type = resolveDepartmentType(req, roleKey);
    const doc = await ContentModel.findOne({ type }).lean();
    return sendSuccess(res, departmentView(roleKey, type, doc));
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/content/preview?type=
export async function previewContentForDepartment(req, res, next) {
  try {
    const { roleKey } = req.cmsAccess;
    const type = resolveDepartmentType(req, roleKey);
    const doc = await ContentModel.findOne({ type }).lean();
    if (!doc) throw new ApiError(404, 'CONTENT_NOT_FOUND', `No content record for type "${type}".`);
    const hasDraft = doc.draftData != null;
    return sendSuccess(res, {
      type,
      previewing: hasDraft ? 'draft' : 'published',
      data: filterContentSections(roleKey, type, hasDraft ? doc.draftData : doc.data),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/content/revisions?type=
export async function listRevisionsForDepartment(req, res, next) {
  try {
    const { roleKey } = req.cmsAccess;
    const type = resolveDepartmentType(req, roleKey);
    const revisions = await ContentRevisionModel.find({ contentType: type, ...VISIBLE_REVISION_FILTER }).sort({ version: -1 }).lean();
    return sendSuccess(
      res,
      revisions.map((revision) => ({
        _id: revision._id,
        contentType: revision.contentType,
        version: revision.version,
        action: revision.action,
        createdAt: revision.createdAt,
        data: filterContentSections(roleKey, type, revision.data),
      }))
    );
  } catch (err) {
    next(err);
  }
}

// PUT /api/v1/admin/content -- body { type, data, baseRevision }
export async function saveDraftSectionsForDepartment(req, res, next) {
  try {
    const { roleKey, department } = req.cmsAccess;
    rejectUnexpectedBodyFields(req.body, ['type', 'data', 'baseRevision']);
    const type = resolveDepartmentType(req, roleKey);
    const { data, baseRevision } = req.body || {};
    if (!isPlainObject(data)) throw new ApiError(422, 'VALIDATION_ERROR', 'data (an object) is required.', { data: 'Required.' });
    if (typeof baseRevision !== 'string' || !baseRevision) {
      throw new ApiError(428, 'PRECONDITION_REQUIRED', 'baseRevision (from the last read) is required.');
    }

    for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt += 1) {
      // eslint-disable-next-line no-await-in-loop
      const doc = await ContentModel.findOne({ type }).lean();
      if (!doc) throw new ApiError(404, 'CONTENT_NOT_FOUND', `No content record for type "${type}".`);

      const draftExists = doc.draftData != null;
      const base = workingData(doc);
      const plan = planSectionDraft(roleKey, type, base, data);
      if (!plan.allowed) {
        throw new ApiError(403, 'SECTION_FORBIDDEN', 'The request changes sections your role does not own.', { forbiddenSections: plan.forbidden });
      }
      if (plan.changedApproval.length) {
        throw new ApiError(403, 'APPROVAL_REQUIRED', 'These sections can only change through an approved change request.', {
          approvalSections: plan.changedApproval,
        });
      }
      const currentRevision = sectionRevisionToken(roleKey, type, base);
      if (currentRevision !== baseRevision) {
        throw new ApiError(409, 'CONTENT_CONFLICT', 'Your sections were changed since you loaded them. Reload and re-apply your edits.', {
          baseRevision: currentRevision,
        });
      }
      if (!plan.changedDirect.length) return sendSuccess(res, departmentView(roleKey, type, doc));

      if (type === 'pages/join-us') {
        const validationError = validateJoinUsContent(plan.merged);
        if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
      }
      if (isTestimonialContentType(type)) {
        const validationError = validateTestimonialContent(type, plan.merged, base);
        if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
      }

      // Conditional, section-only write. Matches only while every changed
      // section still holds the value just read (and the draft is still in
      // the same exists/absent state), so a concurrent change is never
      // overwritten. Other sections are never touched.
      const sourceRoot = draftExists ? 'draftData' : 'data';
      const conditions = [draftExists ? { $ne: [{ $ifNull: ['$draftData', null] }, null] } : isNullOrMissing('draftData')];
      for (const section of plan.changedDirect) conditions.push(fieldEquals(`${sourceRoot}.${section}`, base[section]));
      const sectionSets = Object.fromEntries(plan.changedDirect.map((section) => [`draftData.${section}`, { $literal: data[section] }]));
      // CMS-001: mark these sections as pending department changes so a
      // stale core whole-document save cannot overwrite or drop them.
      const pendingMarkers = Object.fromEntries(
        plan.changedDirect.map((section) => [`draftSectionMeta.${section}`, { department: { $literal: department }, updatedAt: '$$NOW' }])
      );

      // eslint-disable-next-line no-await-in-loop
      const result = await ContentModel.collection.updateOne({ _id: doc._id, $expr: { $and: conditions } }, [
        { $set: { draftData: { $ifNull: ['$draftData', { $ifNull: ['$data', {}] }] } } },
        { $set: { ...sectionSets, ...pendingMarkers, updatedAt: '$$NOW' } },
      ]);
      if (result.matchedCount === 1) {
        // eslint-disable-next-line no-await-in-loop
        const fresh = await ContentModel.findOne({ type }).lean();
        // eslint-disable-next-line no-await-in-loop
        await recordAudit({
          actor: actorOf(req),
          action: 'content.draft_saved',
          targetType: 'Content',
          targetId: type,
          details: { scope: 'sections', department, sections: plan.changedDirect },
          req,
        });
        return sendSuccess(res, departmentView(roleKey, type, fresh));
      }
      // Something changed between the read and the write: re-read and
      // re-check. A change to another department's sections is retried; a
      // change to this role's own sections is reported as a conflict.
    }
    throw new ApiError(409, 'CONTENT_CONFLICT', 'The content was changed concurrently. Reload and try again.');
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/content/publish -- body { type }
export async function publishSectionsForDepartment(req, res, next) {
  try {
    const { roleKey, department } = req.cmsAccess;
    rejectUnexpectedBodyFields(req.body, ['type']);
    const type = resolveDepartmentType(req, roleKey);
    const doc = await ContentModel.findOne({ type }).lean();
    if (!doc) throw new ApiError(404, 'CONTENT_NOT_FOUND', `No content record for type "${type}".`);

    const plan = planSectionPublish(roleKey, type, doc.data, doc.draftData);
    if (!plan.publishedSections.length) {
      throw new ApiError(400, 'NOTHING_TO_PUBLISH', 'None of your sections has unpublished changes.');
    }
    if (type === 'pages/join-us') {
      const validationError = validateJoinUsContent(plan.next);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }
    if (isTestimonialContentType(type)) {
      const validationError = validateTestimonialContent(type, plan.next, doc.data);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }

    // CMS-001/CMS-002: the published data must be exactly as read (so the
    // revision snapshot equals what goes live), the page status unchanged,
    // and this role's draft sections unchanged. The revision is written
    // first with a concurrency-safe version and removed if the content
    // write loses a race.
    const conditions = [
      { $eq: [{ $ifNull: ['$data', null] }, { $literal: doc.data ?? null }] },
      { $eq: [{ $ifNull: ['$status', null] }, { $literal: doc.status ?? null }] },
      ...plan.publishedSections.map((section) => fieldEquals(`draftData.${section}`, doc.draftData[section])),
    ];
    const clearedMarkers = Object.fromEntries(plan.publishedSections.map((section) => [`draftSectionMeta.${section}`, '$$REMOVE']));
    // CMS-006: recorded atomically with this publish (null when the public
    // twin is in conflict -- then nothing is recorded).
    const twinBaseline = await twinBaselineForPublish(type);
    const outcome = await publishWithRevision({
      contentId: doc._id,
      contentType: type,
      revisionFields: {
        data: plan.next,
        action: 'publish',
        publishedBy: req.user.id,
        publishedByEmail: req.user.email,
        details: { scope: 'sections', department, sections: plan.publishedSections },
      },
      applyContentWrite: async (operationId, fence) =>
        (
          await ContentModel.collection.updateOne({ _id: doc._id, ...fence, $expr: { $and: conditions } }, [
            { $set: { data: { $literal: plan.next }, updatedAt: '$$NOW', ...clearedMarkers, ...twinBaselineSet(twinBaseline), ...operationPipelineSet(operationId) } },
          ])
        ).matchedCount === 1,
    });
    if (!outcome) throw new ApiError(409, 'CONTENT_CONFLICT', 'The content was changed concurrently. Reload and try again.');
    const nextVersion = outcome.version;
    const fresh = await ContentModel.findOne({ type }).lean();
    await pruneOldRevisions(type);
    await recordAudit({
      actor: actorOf(req),
      action: 'content.sections_published',
      targetType: 'Content',
      targetId: type,
      details: { department, sections: plan.publishedSections, version: nextVersion },
      req,
    });
    afterWrite(type);
    return sendSuccess(res, { ...departmentView(roleKey, type, fresh), publishedSections: plan.publishedSections });
  } catch (err) {
    next(err);
  }
}
