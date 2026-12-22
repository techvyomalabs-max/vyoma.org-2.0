import mongoose from 'mongoose';
import { MediaModel } from './media.model.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';

// Additive core-administrator media endpoints introduced with department
// media access. Department roles are refused before these run (see
// denyDepartmentRoles / resolveMediaAccess in media.admin.routes.js).

const SHAREABLE_DEPARTMENTS = Object.freeze(['blog']);

function parseObjectId(id) {
  if (typeof id !== 'string' || !/^[0-9a-fA-F]{24}$/.test(id)) return null;
  return new mongoose.Types.ObjectId(id);
}

// GET /api/v1/admin/media/:id -- core detail view (full record).
export async function getMediaById(req, res, next) {
  try {
    const id = parseObjectId(req.params.id);
    if (!id) throw new ApiError(404, 'MEDIA_NOT_FOUND', 'No matching media item found.');
    const doc = await MediaModel.findById(id).lean();
    if (!doc) throw new ApiError(404, 'MEDIA_NOT_FOUND', 'No matching media item found.');
    return sendSuccess(res, doc);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/v1/admin/media/:id/sharing -- body { sharedWithDepartments }.
// Explicitly shares a public image with a department that may read shared
// images (today: the Blog Editor), or removes sharing with []. Core
// administrators only. Only images can be shared.
export async function updateMediaSharing(req, res, next) {
  try {
    const id = parseObjectId(req.params.id);
    if (!id) throw new ApiError(404, 'MEDIA_NOT_FOUND', 'No matching media item found.');
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const extra = Object.keys(body).filter((key) => key !== 'sharedWithDepartments');
    if (extra.length) throw new ApiError(422, 'VALIDATION_ERROR', `Unexpected fields: ${extra.sort().join(', ')}.`);
    const { sharedWithDepartments } = body;
    if (
      !Array.isArray(sharedWithDepartments) ||
      sharedWithDepartments.some((d) => typeof d !== 'string' || !SHAREABLE_DEPARTMENTS.includes(d)) ||
      new Set(sharedWithDepartments).size !== sharedWithDepartments.length
    ) {
      throw new ApiError(422, 'VALIDATION_ERROR', `sharedWithDepartments must be a list drawn from: ${SHAREABLE_DEPARTMENTS.join(', ')}.`);
    }

    const doc = await MediaModel.findById(id).lean();
    if (!doc) throw new ApiError(404, 'MEDIA_NOT_FOUND', 'No matching media item found.');
    if (sharedWithDepartments.length && !(doc.kind === 'image' && String(doc.mimeType).startsWith('image/'))) {
      throw new ApiError(422, 'ONLY_IMAGES_SHAREABLE', 'Only images can be shared with departments.');
    }

    const update = sharedWithDepartments.length
      ? { $set: { sharedWithDepartments, sharedBy: req.user.email, sharedAt: new Date(), visibility: 'public' } }
      : { $unset: { sharedWithDepartments: '', sharedBy: '', sharedAt: '' } };
    const updated = await MediaModel.findByIdAndUpdate(id, update, { new: true }).lean();

    await recordAudit({
      actor: { _id: req.user.id, email: req.user.email },
      action: 'media.sharing_updated',
      targetType: 'Media',
      targetId: doc._id,
      details: { sharedWithDepartments },
      req,
    });
    return sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}
