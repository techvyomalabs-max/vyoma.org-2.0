import { ContentModel } from './content.model.js';
import { twinBaselineForPublish } from './publicContentTwins.js';
import { ContentRevisionModel } from './contentRevision.model.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import { sanitizeLegalBody } from './sanitizeLegalBody.js';
import { validateTestimonialContent, isTestimonialContentType } from './validateTestimonialContent.js';
import { invalidatePublicContentCache } from './publicContentCache.js';
import { invalidateOptimizationCache } from '../../middleware/optimizationEngine.js';
import { notifySeoSyncForContentType } from '../seo/seoSync.service.js';
import {
  documentRevision,
  conflictingPendingSections,
  pendingDepartmentSections,
  publishWithRevision,
  operationPushUpdate,
  pendingDraftsConfirmationToken,
  VISIBLE_REVISION_FILTER,
  remainingPendingMeta,
  unchangedStateConditions,
} from './contentConcurrency.js';

const MAX_REVISIONS_PER_TYPE = 20;
const MAX_WRITE_ATTEMPTS = 3;

// Optional optimistic-concurrency token on core writes (CMS-001). Absent:
// the existing request contract, with pending department sections protected.
function optionalBaseRevision(req) {
  const value = req.body?.baseRevision;
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value) throw new ApiError(422, 'VALIDATION_ERROR', 'baseRevision must be a non-empty string.');
  return value;
}

function staleRevisionError(doc) {
  return new ApiError(409, 'CONTENT_CONFLICT', 'This content was changed since you loaded it. Reload and re-apply your edits.', {
    revision: documentRevision(doc),
  });
}

function pendingDepartmentError(doc, sections) {
  return new ApiError(
    409,
    'DEPARTMENT_DRAFT_PENDING',
    'A department has pending changes in these sections. Reload the latest draft before changing or removing them.',
    { sections, revision: documentRevision(doc), confirmationToken: pendingDraftsConfirmationToken(doc) }
  );
}

// Every other Content type's fields are plain text/arrays rendered as text,
// never as raw HTML — this generic draft-save path never needed a
// sanitization step. Batch 2 (Privacy/Terms) introduces `data.BODY` as
// trusted-HTML rendered via dangerouslySetInnerHTML (see the Frontend's
// blog-post-detail page for the existing precedent), so those two types
// specifically must be sanitized at the one point where client input ever
// reaches the database — matching how blog's own dedicated admin controller
// already sanitizes `body` at draft-save time, never re-sanitizing on
// publish/restore.
const LEGAL_BODY_TYPES = new Set(['pages/privacy', 'pages/terms']);

// Internship Role/Skill required validation -- narrowly scoped to
// 'pages/join-us', the only type this check applies to. Mirrors (but does
// not import/share code with) the Frontend's own validateJoinUs() in
// Frontend/app/admin/content/join-us/page.js -- this is the server-side
// enforcement that closes the gap where a direct API request could bypass
// that frontend-only check entirely (the generic PUT/publish handlers
// below previously performed no per-type/per-field validation at all).
const JOIN_US_TYPE = 'pages/join-us';

function isBlankRequiredField(value) {
  return typeof value !== 'string' || value.trim().length === 0;
}

// Validates exactly the one field this task is scoped to
// (`data.INTERNSHIP_OPENINGS`) within a pages/join-us content payload.
// Returns the first problem found, or null. Deliberately mirrors the
// frontend's own validateJoinUs() wording/position convention (one-based
// opening number, naming the missing field(s)) so an admin sees the same
// kind of message whether the rejection came from the browser or a direct
// API call.
//
// `undefined` (the key absent entirely) is accepted as "zero openings" --
// required for compatibility with content documents saved before this
// field, or this validation, existed. An explicitly present `null`, a
// string, a number, or a plain object is rejected outright, exactly like
// a malformed array entry -- none of those are things any current save
// path (frontend or otherwise) legitimately produces, so there is no
// compatibility concern in treating them as invalid rather than as "no
// openings". Every opening is validated regardless of its own `active`
// flag -- an inactive opening is not publicly visible today, but it can
// be flipped visible later without being re-edited, so invalid content
// must never be allowed to exist in the array at all, active or not.
export function validateJoinUsContent(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return null;

  const openings = data.INTERNSHIP_OPENINGS;
  if (openings === undefined) return null;
  if (!Array.isArray(openings)) {
    return 'INTERNSHIP_OPENINGS must be an array of internship openings.';
  }

  for (let i = 0; i < openings.length; i += 1) {
    const opening = openings[i];
    if (opening === null || typeof opening !== 'object' || Array.isArray(opening)) {
      return `Internship opening ${i + 1} is malformed.`;
    }
    const roleMissing = isBlankRequiredField(opening.role);
    const skillMissing = isBlankRequiredField(opening.skill);
    if (roleMissing && skillMissing) return `Internship opening ${i + 1}: Role and Skill are required.`;
    if (roleMissing) return `Internship opening ${i + 1}: Role is required.`;
    if (skillMissing) return `Internship opening ${i + 1}: Skill is required.`;
  }

  return null;
}

function faqCanonicalValue(value) {
  if (Array.isArray(value)) {
    return value.map(faqCanonicalValue);
  }

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map(
        (key) => [key, faqCanonicalValue(value[key])]
      )
    );
  }

  return value;
}

function faqLegacyKey(group, item) {
  return JSON.stringify(faqCanonicalValue({
    group: group.group,
    item
  }));
}

function validateFaqContent(data, baselineData) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return 'FAQ content must be an object.';
  }

  const groups = data.FAQ_GROUPS;
  if (groups === undefined) return null;

  if (!Array.isArray(groups)) {
    return 'FAQ groups must be an array.';
  }

  const legacyPool = new Map();
  const baselineGroups = baselineData?.FAQ_GROUPS;

  if (Array.isArray(baselineGroups)) {
    for (const group of baselineGroups) {
      if (!group || group.active === false || !Array.isArray(group.items)) {
        continue;
      }

      for (const item of group.items) {
        if (!item || typeof item !== 'object' ||
            Array.isArray(item) || item.active === false) {
          continue;
        }

        if (isBlankRequiredField(item.q) || isBlankRequiredField(item.a)) {
          const key = faqLegacyKey(group, item);
          legacyPool.set(key, (legacyPool.get(key) || 0) + 1);
        }
      }
    }
  }

  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i];

    if (!group || typeof group !== 'object' || Array.isArray(group)) {
      return `FAQ group ${i + 1} is malformed.`;
    }

    if (group.active === false) continue;
    if (group.items === undefined) continue;

    if (!Array.isArray(group.items)) {
      return `FAQ group ${i + 1}: items must be an array.`;
    }

    for (let j = 0; j < group.items.length; j += 1) {
      const item = group.items[j];
      const label = `FAQ group ${i + 1}, item ${j + 1}`;

      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return `${label} is malformed.`;
      }

      if (item.active === false) continue;

      const questionMissing = isBlankRequiredField(item.q);
      const answerMissing = isBlankRequiredField(item.a);

      if (!questionMissing && !answerMissing) continue;

      const key = faqLegacyKey(group, item);
      const remaining = legacyPool.get(key) || 0;

      if (remaining > 0) {
        legacyPool.set(key, remaining - 1);
        continue;
      }

      if (questionMissing) {
        return `${label}: Question is required.`;
      }

      if (answerMissing) {
        return `${label}: Answer is required.`;
      }
    }
  }

  return null;
}

function actorOf(req) {
  return { _id: req.user.id, email: req.user.email };
}

function requireType(req) {
  const type = req.query?.type || req.body?.type;
  if (!type || typeof type !== 'string' || !type.trim()) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'type is required.', { type: 'Required.' });
  }
  return type.trim();
}

// Keeps only the MAX_REVISIONS_PER_TYPE most recent revisions for a type —
// the bounded-retention half of the separate-revision-model design (see
// contentRevision.model.js). Runs right after a new revision is inserted.
// Task 7D.33 — exported (previously module-private) so
// scripts/wordpress/import/migrationRevision.mjs can reuse this exact same
// bounded-retention logic for migration-sourced revisions, instead of a
// second, independently-maintained copy.
export async function pruneOldRevisions(contentType) {
  // CMS-004: in-flight ('pending') and 'abandoned' rows are never counted or
  // pruned; historical rows without a state are treated as committed.
  const excessIds = await ContentRevisionModel.find({ contentType, ...VISIBLE_REVISION_FILTER })
    .sort({ version: -1 })
    .skip(MAX_REVISIONS_PER_TYPE)
    .select('_id')
    .lean();
  if (excessIds.length) {
    await ContentRevisionModel.deleteMany({ _id: { $in: excessIds.map((d) => d._id) } });
  }
}

// GET /api/v1/admin/content/types — Week 4 Decision W4-1: the authoritative
// list of content types is whatever actually exists as a Content document
// (ContentModel.distinct), not a second hardcoded list maintained in
// parallel — a type only ever appears here because upsertDraftContent
// already created it. Returns type strings only, never any `data`/
// `draftData` — this is a discovery endpoint, not a content-read endpoint.
export async function listContentTypes(req, res, next) {
  try {
    const types = await ContentModel.distinct('type');
    types.sort();
    return sendSuccess(res, types);
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/content?type=pages/home — full admin view (published +
// pending draft + status), so an editor UI can load both without guessing.
export async function getAdminContent(req, res, next) {
  try {
    const type = requireType(req);
    const doc = await ContentModel.findOne({ type }).lean();
    if (!doc) {
      return sendSuccess(res, { type, status: 'draft', data: null, draftData: null, exists: false, revision: documentRevision(null) });
    }
    return sendSuccess(res, {
      ...doc,
      exists: true,
      revision: documentRevision(doc),
      // CMS-005: what a destructive restore would discard, and the token that
      // confirms exactly this state.
      pendingDepartmentDrafts: { sections: pendingDepartmentSections(doc), confirmationToken: pendingDraftsConfirmationToken(doc) },
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/v1/admin/content — body { type, data }. Upserts the DRAFT only —
// never touches the live published `data`, so editing never affects what the
// public API serves until an explicit publish (CMS-002: draft must not leak).
export async function upsertDraftContent(req, res, next) {
  try {
    const type = requireType(req);
    const baseRevision = optionalBaseRevision(req);
    let { data } = req.body || {};
    if (data === undefined || data === null || typeof data !== 'object') {
      throw new ApiError(422, 'VALIDATION_ERROR', 'data (an object) is required.', { data: 'Required.' });
    }
    if (LEGAL_BODY_TYPES.has(type) && typeof data.BODY === 'string') {
      data = { ...data, BODY: sanitizeLegalBody(data.BODY) };
    }
    if (type === JOIN_US_TYPE) {
      const validationError = validateJoinUsContent(data);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }
    if (isTestimonialContentType(type)) {
      // Baseline is whatever this draft save is actually replacing (the
      // pending draft if one exists, else the already-published data) --
      // the same `draftData ?? data` fallback the editor itself loads from
      // (see useContentEditor.js's own load()), so an item that is
      // completely unchanged from what the admin started editing is never
      // blocked by Tier B's completeness check, no matter how old it is.
      const existing = await ContentModel.findOne({ type }).lean();
      const baseline = existing?.draftData ?? existing?.data ?? null;
      const validationError = validateTestimonialContent(type, data, baseline);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }

    // CMS-001: the whole draft is still replaced (existing semantics), but
    // only while the document is exactly as read, and never by overwriting
    // or dropping a section holding a pending department change unless the
    // caller sends a fresh baseRevision (then a deliberate change is allowed;
    // dropping such a section still is not).
    let saved = false;
    for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS && !saved; attempt += 1) {
      // eslint-disable-next-line no-await-in-loop
      const current = await ContentModel.findOne({ type }).lean();
      if (baseRevision !== undefined && documentRevision(current) !== baseRevision) throw staleRevisionError(current);
      const now = new Date();
      if (!current) {
        // eslint-disable-next-line no-await-in-loop
        const created = await ContentModel.collection.updateOne(
          { type },
          { $setOnInsert: { type, status: 'draft', data: null, draftData: data, createdAt: now, updatedAt: now } },
          { upsert: true }
        );
        saved = created.upsertedCount === 1;
        continue;
      }
      const conflicts =
        baseRevision === undefined
          ? conflictingPendingSections(current, data)
          : pendingDepartmentSections(current).filter((section) => !Object.prototype.hasOwnProperty.call(data, section));
      if (conflicts.length) throw pendingDepartmentError(current, conflicts);

      const meta = baseRevision === undefined ? current.draftSectionMeta : remainingPendingMeta(current, data);
      const update = { $set: { draftData: data, updatedAt: now } };
      if (meta && Object.keys(meta).length) update.$set.draftSectionMeta = meta;
      else update.$unset = { draftSectionMeta: '' };
      // eslint-disable-next-line no-await-in-loop
      const result = await ContentModel.collection.updateOne({ _id: current._id, $expr: { $and: unchangedStateConditions(current) } }, update);
      saved = result.matchedCount === 1;
    }
    if (!saved) throw new ApiError(409, 'CONTENT_CONFLICT', 'The content was changed concurrently. Reload and try again.');

    const doc = await ContentModel.findOne({ type }).lean();
    await recordAudit({ actor: actorOf(req), action: 'content.draft_saved', targetType: 'Content', targetId: type, req });
    return sendSuccess(res, { ...doc, revision: documentRevision(doc) });
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/content/preview?type=... — what publishing right now
// would make public: the pending draft if one exists, else the live data.
export async function previewContent(req, res, next) {
  try {
    const type = requireType(req);
    const doc = await ContentModel.findOne({ type }).lean();
    if (!doc) throw new ApiError(404, 'CONTENT_NOT_FOUND', `No content record for type "${type}".`);

    const hasDraft = doc.draftData != null;
    return sendSuccess(res, { type, previewing: hasDraft ? 'draft' : 'published', data: hasDraft ? doc.draftData : doc.data });
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/content/publish — body { type }. Moves draftData -> the
// live `data`, flips status to 'published', and snapshots a bounded revision
// row (separate collection, see contentRevision.model.js — not an array on
// this document).
export async function publishContent(req, res, next) {
  try {
    const type = requireType(req);
    const baseRevision = optionalBaseRevision(req);
    const doc = await ContentModel.findOne({ type }).lean();
    if (!doc) throw new ApiError(404, 'CONTENT_NOT_FOUND', `No content record for type "${type}".`);
    if (baseRevision !== undefined && documentRevision(doc) !== baseRevision) throw staleRevisionError(doc);
    if (doc.draftData == null && doc.data == null) {
      throw new ApiError(400, 'NOTHING_TO_PUBLISH', 'There is no draft or existing data to publish.');
    }

    const nextData = doc.draftData != null ? doc.draftData : doc.data;

    if (type === 'pages/faq') {
      const validationError = validateFaqContent(nextData, doc.data);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }

    if (type === JOIN_US_TYPE) {
      // Validates whichever value is ACTUALLY about to go live -- the
      // pending draft if one exists, else the already-published data being
      // re-promoted with no new edits (the same fallback publishContent
      // itself already uses for `nextData`). This catches both a draft
      // saved before this validation existed and a currently-published
      // document that predates it, in addition to the ordinary case of a
      // draft that was already rejected at save time.
      const validationError = validateJoinUsContent(nextData);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }
    if (isTestimonialContentType(type)) {
      // Baseline is `doc.data` -- whatever is ACTUALLY still live right
      // before this publish overwrites it -- so Tier B's completeness
      // check never blocks re-publishing an item that is already public
      // and unchanged, while still catching a genuinely new/modified
      // incomplete entry in `nextData`.
      const validationError = validateTestimonialContent(type, nextData, doc.data);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }

    // CMS-001/CMS-002: revision written first with a concurrency-safe
    // version; the content write matches only if the document is unchanged
    // since it was read (otherwise the revision is removed and 409 returned).
    // CMS-006: see publicContentTwins.js (null unless this is a twin source in sync).
    const twinBaseline = await twinBaselineForPublish(type);
    const outcome = await publishWithRevision({
      contentId: doc._id,
      contentType: type,
      revisionFields: { data: nextData, action: 'publish', publishedBy: req.user.id, publishedByEmail: req.user.email },
      applyContentWrite: async (operationId, fence) =>
        (
          await ContentModel.collection.updateOne(
            { _id: doc._id, ...fence, $expr: { $and: unchangedStateConditions(doc) } },
            {
              $set: { data: nextData, draftData: null, status: 'published', updatedAt: new Date(), ...(twinBaseline ? { publicTwinBaseline: twinBaseline } : {}) },
              $unset: { draftSectionMeta: '' },
              ...operationPushUpdate(operationId),
            }
          )
        ).matchedCount === 1,
    });
    if (!outcome) throw new ApiError(409, 'CONTENT_CONFLICT', 'The content was changed while publishing. Reload and try again.');
    const nextVersion = outcome.version;
    await pruneOldRevisions(type);

    await recordAudit({ actor: actorOf(req), action: 'content.published', targetType: 'Content', targetId: type, details: { version: nextVersion }, req });
    invalidatePublicContentCache(type);
    invalidateOptimizationCache(`/public/${type}`);
    notifySeoSyncForContentType(type);
    return sendSuccess(res, await ContentModel.findOne({ type }).lean());
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/content/unpublish — body { type }. Hides the type from
// the public API (status: 'draft') without discarding `data` — a later
// publish (with no new draft edits) simply re-shows the same data.
export async function unpublishContent(req, res, next) {
  try {
    const type = requireType(req);
    const doc = await ContentModel.findOne({ type });
    if (!doc) throw new ApiError(404, 'CONTENT_NOT_FOUND', `No content record for type "${type}".`);

    doc.status = 'draft';
    await doc.save();

    await recordAudit({ actor: actorOf(req), action: 'content.unpublished', targetType: 'Content', targetId: type, req });
    invalidatePublicContentCache(type);
    invalidateOptimizationCache(`/public/${type}`);
    notifySeoSyncForContentType(type);
    return sendSuccess(res, doc);
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/content/revisions?type=... — bounded history (at most
// MAX_REVISIONS_PER_TYPE rows exist per type by construction).
export async function listRevisions(req, res, next) {
  try {
    const type = requireType(req);
    // CMS-004: in-flight or abandoned operations never appear as published revisions.
    const revisions = await ContentRevisionModel.find({ contentType: type, ...VISIBLE_REVISION_FILTER }).sort({ version: -1 }).lean();
    return sendSuccess(res, revisions);
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/content/revisions/restore — body { type, revisionId }.
// Re-publishes a past revision's snapshot as the new live data. This itself
// creates a NEW revision (action: 'restore') rather than rewriting history,
// so the revision log stays an honest append-only account of what went live
// and when.
export async function restoreRevision(req, res, next) {
  try {
    const type = requireType(req);
    const { revisionId } = req.body || {};
    if (!revisionId) throw new ApiError(422, 'VALIDATION_ERROR', 'revisionId is required.', { revisionId: 'Required.' });

    const revision = await ContentRevisionModel.findOne({ _id: revisionId, contentType: type }).lean();
    if (!revision) throw new ApiError(404, 'REVISION_NOT_FOUND', 'No matching revision for this type.');
    if (revision.state === 'pending' || revision.state === 'abandoned') {
      throw new ApiError(409, 'REVISION_NOT_RESTORABLE', 'This revision belongs to an operation that did not complete and cannot be restored.');
    }

    const baseRevision = optionalBaseRevision(req);
    const doc = await ContentModel.findOne({ type }).lean();
    if (!doc) throw new ApiError(404, 'CONTENT_NOT_FOUND', `No content record for type "${type}".`);
    if (baseRevision !== undefined && documentRevision(doc) !== baseRevision) throw staleRevisionError(doc);
    // A restore clears the draft (existing semantics). It never silently
    // discards a pending department change. CMS-005: the confirmation must be
    // the token for the exact state the administrator reviewed (draft,
    // published data, status and pending markers); a boolean, an old token or
    // a token from before any later change is refused with 409, which
    // returns the current pending sections and token for re-review.
    const pending = pendingDepartmentSections(doc);
    if (pending.length && req.body?.discardPendingDepartmentDrafts !== pendingDraftsConfirmationToken(doc)) {
      throw pendingDepartmentError(doc, pending);
    }
    const markerCondition = { $eq: [{ $ifNull: ['$draftSectionMeta', null] }, { $literal: doc.draftSectionMeta ?? null }] };

    // Closes the one remaining path that could make pages/join-us content
    // public without going through the draft-save/publish validation above:
    // an OLD revision snapshot, taken before this validation existed, could
    // otherwise be restored (re-published) with no check at all. Validates
    // the exact revision.data that is about to become the new live `doc.data`
    // -- after the existence checks above, but before any mutation, save,
    // new revision row, or audit write, so a rejected restore leaves
    // everything (current doc, draft, status, revision history, audit log)
    // completely untouched. Never attempts to repair/modify the historical
    // revision record itself -- an invalid old revision simply cannot be
    // restored, exactly like an invalid draft cannot be published.
    if (type === 'pages/faq') {
      const validationError = validateFaqContent(revision.data, doc.data);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }

    if (type === JOIN_US_TYPE) {
      const validationError = validateJoinUsContent(revision.data);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }
    if (isTestimonialContentType(type)) {
      // Baseline is `doc.data` -- whatever is ACTUALLY still live right
      // before this restore overwrites it -- the exact same baseline and
      // the exact same two tiers publishContent uses above. An item in the
      // revision being restored is exempt from Tier B's completeness check
      // only if it is genuinely unchanged from what's live right now, never
      // merely because it appears somewhere in history. An older revision
      // whose incomplete item has since been removed/changed in the
      // current published data is correctly rejected here, with a clear
      // validation error, rather than silently restored. See
      // validateTestimonialContent.js's own header comment for the full
      // baseline policy and why restore intentionally diverges from
      // pages/join-us's restore behavior (no baseline/exemption at all).
      const validationError = validateTestimonialContent(type, revision.data, doc.data);
      if (validationError) throw new ApiError(422, 'VALIDATION_ERROR', validationError);
    }

    // CMS-006: see publicContentTwins.js (null unless this is a twin source in sync).
    const twinBaseline = await twinBaselineForPublish(type);
    const outcome = await publishWithRevision({
      contentId: doc._id,
      contentType: type,
      revisionFields: {
        data: revision.data,
        action: 'restore',
        publishedBy: req.user.id,
        publishedByEmail: req.user.email,
        details: { restoredFromRevisionId: String(revision._id), restoredFromVersion: revision.version },
      },
      applyContentWrite: async (operationId, fence) =>
        (
          await ContentModel.collection.updateOne(
            // The pending markers must also be unchanged since confirmation.
            { _id: doc._id, ...fence, $expr: { $and: [...unchangedStateConditions(doc), markerCondition] } },
            {
              $set: { data: revision.data, draftData: null, status: 'published', updatedAt: new Date(), ...(twinBaseline ? { publicTwinBaseline: twinBaseline } : {}) },
              $unset: { draftSectionMeta: '' },
              ...operationPushUpdate(operationId),
            }
          )
        ).matchedCount === 1,
    });
    if (!outcome) throw new ApiError(409, 'CONTENT_CONFLICT', 'The content was changed while restoring. Reload and try again.');
    const nextVersion = outcome.version;
    await pruneOldRevisions(type);

    await recordAudit({
      actor: actorOf(req),
      action: 'content.restored',
      targetType: 'Content',
      targetId: type,
      details: { restoredFromVersion: revision.version, newVersion: nextVersion },
      req,
    });
    invalidatePublicContentCache(type);
    invalidateOptimizationCache(`/public/${type}`);
    notifySeoSyncForContentType(type);
    return sendSuccess(res, await ContentModel.findOne({ type }).lean());
  } catch (err) {
    next(err);
  }
}
