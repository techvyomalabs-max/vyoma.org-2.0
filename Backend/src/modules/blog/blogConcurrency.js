import crypto from 'node:crypto';
import { documentRevision, unchangedStateConditions } from '../content/contentConcurrency.js';
import { ApiError } from '../../utils/apiResponse.js';
import { departmentOf } from '../auth/departmentScopes.js';

// Optimistic concurrency for the blog admin editor, following the same
// contract as the structured CMS (see ../content/contentConcurrency.js and
// content.admin.controller.js):
//
// - The admin read returns `revision`, a content-derived token of the post's
//   editable state. Writes may send it back as `baseRevision`; a stale value
//   is refused with 409 CONTENT_CONFLICT and the current token, and nothing
//   is written.
// - The token is a hash, not a stored field: it covers the published `data`,
//   the pending `draftData`, `status`, `slug` and `publishedAt`. It needs no
//   migration for existing posts, and the editorial `featured` flag (and
//   `updatedAt`) are deliberately outside it, so featuring or un-featuring a
//   post never invalidates an editor's pending token.
// - Every write is conditional on the exact state that was read (the same
//   fields as the token), so the check and the write are one atomic
//   operation: a change that lands between the read and the write makes the
//   write match nothing, and the request is retried against the new state
//   (and refused when the caller's token no longer matches).
// - `baseRevision` is optional for core administrators, as in the CMS:
//   without it the existing request contract is unchanged (the write still
//   applies atomically to the state it read, so it can never be interleaved
//   with another write).
// - Department sessions (the Blog Editor) must send it on every editor
//   write (draft save, slug change, publish, unpublish, restore): a missing
//   token is refused with 428 PRECONDITION_REQUIRED before anything is read
//   or written, the same status and code the department CMS uses for its
//   required baseRevision (content.department.controller.js). 428 rather
//   than 422 because the request is otherwise valid: what is missing is the
//   precondition that makes the write safe against concurrent edits. The
//   featured flag is outside the token and needs none.

export const MAX_WRITE_ATTEMPTS = 3;

export function postRevision(doc) {
  if (!doc) return documentRevision(null);
  const publishedAt = doc.publishedAt ? new Date(doc.publishedAt).toISOString() : null;
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([documentRevision(doc), doc.slug ?? null, publishedAt]))
    .digest('hex');
}

export function optionalBaseRevision(req) {
  const value = req.body?.baseRevision;
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value) throw new ApiError(422, 'VALIDATION_ERROR', 'baseRevision must be a non-empty string.');
  return value;
}

// The token an editor write is checked against: optional for core
// administrators, required (428) for any department session. An invalid
// value is a 422 for everyone.
export function writeBaseRevision(req) {
  const value = optionalBaseRevision(req);
  if (value === undefined && departmentOf(req.user?.roleKey)) {
    throw new ApiError(428, 'PRECONDITION_REQUIRED', 'baseRevision (from the last read) is required. Reload the post and try again.');
  }
  return value;
}

export function staleRevisionError(doc) {
  return new ApiError(409, 'CONTENT_CONFLICT', 'This post was changed since you loaded it. Reload and re-apply your edits.', {
    revision: postRevision(doc),
  });
}

export function concurrentChangeError(doc) {
  return new ApiError(409, 'CONTENT_CONFLICT', 'The post was changed concurrently. Reload and try again.', {
    revision: postRevision(doc),
  });
}

export function assertFreshRevision(doc, baseRevision) {
  if (baseRevision !== undefined && postRevision(doc) !== baseRevision) throw staleRevisionError(doc);
}

// Filter matching the post only while every field covered by the token is
// exactly as read.
export function unchangedPostFilter(doc) {
  return {
    _id: doc._id,
    $expr: {
      $and: [
        ...unchangedStateConditions(doc),
        { $eq: [{ $ifNull: ['$slug', null] }, { $literal: doc.slug ?? null }] },
        { $eq: [{ $ifNull: ['$publishedAt', null] }, { $literal: doc.publishedAt ?? null }] },
      ],
    },
  };
}

export function withRevision(doc) {
  return doc ? { ...doc, revision: postRevision(doc) } : doc;
}
