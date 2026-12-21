import mongoose from 'mongoose';
import { MediaModel } from './media.model.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { parseSearchTerm, buildSearchClause } from '../../utils/searchQuery.js';
import { recordAudit } from '../audit/audit.service.js';
import { matchesDeclaredFileType } from './fileSignature.js';
import { ALLOWED_MIME, maxBytesFor, kindOf } from './media.admin.controller.js';
import { mediaStorage } from './mediaStorage.js';
import {
  departmentOf,
  buildMediaListFilter,
  isMediaUploadPermitted,
  mediaUploadAttributes,
} from '../auth/departmentScopes.js';
import { sanitizeUploadFilename } from './mediaFilename.js';

// Department-scoped media access.
//
// Core administrators never reach this file's department handlers: the
// access is resolved BEFORE the upload body is parsed (resolveMediaAccess)
// and core requests go to the existing handlers (unchanged apart from the
// storage step moving to mediaStorage.js). Department roles never reach the
// existing handlers, and are refused outright on core-only endpoints
// (delete, sharing, photo processing) whatever permissions they carry.
//
// Department scope (departmentScopes.js MEDIA_SCOPES) is applied inside the
// database query before pagination and counting: the role's own department
// media, plus -- for the Blog Editor only -- images a core administrator
// has explicitly shared with it. Historical media without a department is
// never included. Ownership and visibility are stamped by the server; any
// client-supplied department, visibility, sharing or ownership field is
// refused. There is no metadata-update, replacement, bulk or search
// endpoint in the media API, and department roles get none.

export const MEDIA_READ_PERMISSIONS = Object.freeze(['media:read', 'media:department:read']);
export const MEDIA_UPLOAD_PERMISSIONS = Object.freeze(['media:write', 'media:department:upload']);

const DEPARTMENT_PERMISSION = Object.freeze({ read: 'media:department:read', upload: 'media:department:upload' });
const CORE_PERMISSION = Object.freeze({ read: 'media:read', upload: 'media:write' });
const LIST_QUERY_PARAMS = Object.freeze(['page', 'limit', 'kind', 'q']);
// Fields a department media search may match.
export const MEDIA_SEARCH_FIELDS = Object.freeze(['filename', 'altText']);
const LISTABLE_KINDS = Object.freeze(['image', 'pdf']);
const MAX_ALT_TEXT = 500;

const notFound = () => new ApiError(404, 'MEDIA_NOT_FOUND', 'No matching media item found.');

export function mediaAccessFor(user, mode) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const department = departmentOf(user?.roleKey);
  if (department) {
    return permissions.includes(DEPARTMENT_PERMISSION[mode]) ? { kind: 'department', roleKey: user.roleKey, department } : { kind: 'denied' };
  }
  if (permissions.includes('*') || permissions.includes(CORE_PERMISSION[mode])) return { kind: 'core' };
  return { kind: 'denied' };
}

// Runs before rate limiting and before the multipart body is parsed, so a
// refused request never consumes a quota slot or has its file buffered.
export function resolveMediaAccess(mode) {
  return (req, res, next) => {
    const access = mediaAccessFor(req.user, mode);
    if (access.kind === 'denied') return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
    req.mediaAccess = access;
    return next();
  };
}

export function byMediaAccess(coreHandler, departmentHandler) {
  return (req, res, next) => (req.mediaAccess?.kind === 'core' ? coreHandler(req, res, next) : departmentHandler(req, res, next));
}

// Core-only media endpoints: department roles are refused regardless of
// any permission in their session.
export function denyDepartmentRoles(req, res, next) {
  if (departmentOf(req.user?.roleKey)) {
    return next(new ApiError(403, 'FORBIDDEN', 'This media operation is not available to department administrator roles.'));
  }
  return next();
}

function parseObjectId(id) {
  if (typeof id !== 'string' || !/^[0-9a-fA-F]{24}$/.test(id)) return null;
  return new mongoose.Types.ObjectId(id);
}

function departmentMediaView(doc, department) {
  const view = {
    _id: doc._id,
    filename: doc.filename,
    mimeType: doc.mimeType,
    size: doc.size,
    kind: doc.kind,
    url: doc.url,
    altText: doc.altText,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
  if (doc.department === department) {
    return { ...view, department: doc.department, visibility: doc.visibility, uploadedByEmail: doc.uploadedByEmail, shared: false };
  }
  // Explicitly shared item owned elsewhere: no ownership or sharing metadata.
  return { ...view, shared: true };
}

function actorOf(req) {
  return { _id: req.user.id, email: req.user.email };
}

// GET /api/v1/admin/media
export async function listMediaForDepartment(req, res, next) {
  try {
    const { roleKey, department } = req.mediaAccess;
    const unexpected = Object.keys(req.query || {}).filter((key) => !LIST_QUERY_PARAMS.includes(key));
    if (unexpected.length) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.sort().join(', ')}.`, { unexpectedParameters: unexpected.sort() });
    }
    const kind = expectScalarQueryParam(req.query.kind, 'kind');
    if (kind !== undefined && kind !== null && kind !== '' && !LISTABLE_KINDS.includes(kind)) {
      throw new ApiError(422, 'VALIDATION_ERROR', `kind must be one of: ${LISTABLE_KINDS.join(', ')}.`);
    }
    const page = Math.max(1, Number(expectScalarQueryParam(req.query.page, 'page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(expectScalarQueryParam(req.query.limit, 'limit')) || 50));

    // The search term only narrows: it is one more $and term after the
    // department / explicit-sharing scope, applied before count and paging.
    const search = buildSearchClause(parseSearchTerm(req.query.q), MEDIA_SEARCH_FIELDS);
    const filter = { $and: [buildMediaListFilter(roleKey, req.user?.permissions), ...(kind ? [{ kind }] : []), ...(search ? [search] : [])] };
    const [items, total] = await Promise.all([
      MediaModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      MediaModel.countDocuments(filter),
    ]);
    return sendSuccess(res, items.map((doc) => departmentMediaView(doc, department)), { meta: { page, limit, total } });
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/media/:id
export async function getMediaForDepartment(req, res, next) {
  try {
    const { roleKey, department } = req.mediaAccess;
    const id = parseObjectId(req.params.id);
    if (!id) throw notFound();
    const doc = await MediaModel.findOne({ $and: [{ _id: id }, buildMediaListFilter(roleKey, req.user?.permissions)] }).lean();
    if (!doc) throw notFound();
    return sendSuccess(res, departmentMediaView(doc, department));
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/media -- multipart: "file" and optional "altText" only.
export async function createMediaForDepartment(req, res, next) {
  req.takeUploadSlotOwnership?.();
  try {
    const { roleKey, department } = req.mediaAccess;

    // Ownership, visibility and sharing are never accepted from the client.
    const forbiddenFields = Object.keys(req.body || {}).filter((field) => field !== 'altText').sort();
    if (forbiddenFields.length) {
      throw new ApiError(403, 'FIELD_FORBIDDEN', 'Only the file and its alt text can be supplied.', { forbiddenFields });
    }
    const unexpectedQuery = Object.keys(req.query || {});
    if (unexpectedQuery.length) throw new ApiError(422, 'VALIDATION_ERROR', 'Query parameters are not accepted on upload.');

    if (!req.file) throw new ApiError(422, 'VALIDATION_ERROR', 'A file is required.', { file: 'Required.' });
    const { mimetype, size, buffer, originalname } = req.file;

    // Existing upload pipeline checks, unchanged and in the same order.
    const limit = maxBytesFor(mimetype);
    if (size > limit) throw new ApiError(413, 'FILE_TOO_LARGE', `File exceeds the ${limit / (1024 * 1024)}MB limit for this file type.`);
    if (!ALLOWED_MIME.has(mimetype)) throw new ApiError(422, 'UNSUPPORTED_FILE_TYPE', `Unsupported file type "${mimetype}".`);

    // Department restrictions on top of the existing pipeline.
    if (!isMediaUploadPermitted(roleKey, mimetype)) {
      if (department === 'hr' && !mimetype.startsWith('image/')) {
        throw new ApiError(
          403,
          'CONFIDENTIAL_UPLOAD_BLOCKED',
          'Documents cannot be uploaded to the public media library. Secure private HR storage is not available yet.'
        );
      }
      throw new ApiError(403, 'FILE_TYPE_NOT_PERMITTED', `Your role cannot upload "${mimetype}" files.`);
    }
    const name = sanitizeUploadFilename(originalname, mimetype);
    if (!name.ok) throw new ApiError(422, 'INVALID_FILENAME', `Invalid file name: ${name.reason}.`);
    if (!matchesDeclaredFileType(mimetype, buffer)) {
      throw new ApiError(422, 'FILE_CONTENT_MISMATCH', `File content does not match the declared type "${mimetype}".`);
    }
    const rawAlt = req.body?.altText;
    if (rawAlt !== undefined && typeof rawAlt !== 'string') throw new ApiError(422, 'VALIDATION_ERROR', 'altText must be text.');
    const altText = (rawAlt || '').trim();
    if (altText.length > MAX_ALT_TEXT) throw new ApiError(422, 'VALIDATION_ERROR', `altText must be ${MAX_ALT_TEXT} characters or fewer.`);

    const { key, url } = await mediaStorage.storeUpload({ originalname: name.filename, buffer, mimetype });
    const doc = await MediaModel.create({
      filename: name.filename,
      mimeType: mimetype,
      size,
      kind: kindOf(mimetype),
      storageKey: key,
      url,
      altText,
      uploadedBy: req.user.id,
      uploadedByEmail: req.user.email,
      ...mediaUploadAttributes(roleKey),
    });

    await recordAudit({
      actor: actorOf(req),
      action: 'media.uploaded',
      targetType: 'Media',
      targetId: doc._id,
      details: { filename: doc.filename, mimeType: doc.mimeType, department },
      req,
    });
    return sendSuccess(res, departmentMediaView(doc.toObject(), department), { status: 201 });
  } catch (err) {
    next(err);
  } finally {
    req.releaseUploadSlot?.();
  }
}
