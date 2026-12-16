import multer from 'multer';
import mongoose from 'mongoose';
import { MediaModel } from './media.model.js';
import { uploadObject, deleteObject, buildStorageKey, buildContentDisposition } from './s3.adapter.js';
import { isLocalDevStorageAllowed, saveUploadedMedia } from '../photoProcessing/localDev.storageAdapter.js';
import { isS3Configured } from '../../config/env.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import { matchesDeclaredFileType } from './fileSignature.js';

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15MB -- images and other files
// PDFs (annual reports, newsletters) and audio (press/radio clips) are often
// larger than 15MB, so they get a higher limit. Multer itself stops at the
// highest limit; createMedia() then applies the per-type one.
const LARGE_FILE_BYTES = 40 * 1024 * 1024; // 40MB -- PDF and audio only
const LARGE_FILE_MIME = new Set(['application/pdf', 'audio/mpeg']);

export function maxBytesFor(mimeType) {
  return LARGE_FILE_MIME.has(mimeType) ? LARGE_FILE_BYTES : MAX_FILE_BYTES;
}
// Extended for the CMS redesign's Document/Excel-resource field types
// (Credibility reports/collaterals/compliances, Resources page) — images/PDF/
// text were sufficient for the original Media page alone.
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  // image/svg+xml intentionally excluded: an SVG can embed <script>/event
  // handlers that execute when the file is navigated to directly (not when
  // rendered via <img>, which browsers already treat as an inert image
  // context) -- nothing in this upload path sanitizes SVG content, and
  // this feature has no confirmed need for SVG support today.
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
  'application/vnd.ms-excel', // .xls
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
  'application/msword', // .doc
  'audio/mpeg', // .mp3 (press/radio clips); content-checked in fileSignature.js
]);

function kindOf(mimeType) {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType === 'text/plain' || mimeType === 'text/csv') return 'document';
  if (mimeType.includes('spreadsheet') || mimeType === 'application/vnd.ms-excel') return 'document';
  if (mimeType.includes('wordprocessingml') || mimeType === 'application/msword') return 'document';
  return 'other';
}

function actorOf(req) {
  return { _id: req.user.id, email: req.user.email };
}

const rawUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LARGE_FILE_BYTES } }).single('file');

// Wraps multer so a too-large/malformed upload becomes the same
// { success: false, code, message } shape as every other error in this API,
// instead of falling through to errorHandler.js's generic 500.
export function uploadMiddleware(req, res, next) {
  rawUpload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new ApiError(413, 'FILE_TOO_LARGE', `File exceeds the ${LARGE_FILE_BYTES / (1024 * 1024)}MB limit.`));
    }
    return next(new ApiError(422, 'UPLOAD_ERROR', err.message || 'Upload failed.'));
  });
}

// GET /api/v1/admin/media
export async function listMedia(req, res, next) {
  try {
    const items = await MediaModel.find().sort({ createdAt: -1 }).lean();
    return sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/media — multipart, field name "file". Returns a clear
// "not configured" error until AWS_* env vars are set — no fake success,
// same rule as Razorpay order creation.
export async function createMedia(req, res, next) {
  // Takes ownership of the concurrency slot mediaUploadConcurrencyGuard
  // acquired (see concurrencyLimit.js) -- called synchronously, before any
  // `await` below, so there is no window in which a client disconnect could
  // race this handoff. From this point on, only the `finally` block's
  // req.releaseUploadSlot() may release the slot; the guard's own
  // 'close'-based safety net stands down once ownership transfers, so a
  // disconnect during the S3/Mongo work below no longer frees the slot
  // while that work is still genuinely running.
  req.takeUploadSlotOwnership?.();
  try {
    if (!req.file) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'A file is required.', { file: 'Required.' });
    }
    const limit = maxBytesFor(req.file.mimetype);
    if (req.file.size > limit) {
      throw new ApiError(413, 'FILE_TOO_LARGE', `File exceeds the ${limit / (1024 * 1024)}MB limit for this file type.`);
    }
    if (!ALLOWED_MIME.has(req.file.mimetype)) {
      throw new ApiError(422, 'UNSUPPORTED_FILE_TYPE', `Unsupported file type "${req.file.mimetype}".`);
    }
    if (!matchesDeclaredFileType(req.file.mimetype, req.file.buffer)) {
      throw new ApiError(422, 'FILE_CONTENT_MISMATCH', `File content does not match the declared type "${req.file.mimetype}".`);
    }

    let key;
    let url;
    if (isS3Configured()) {
      key = buildStorageKey(req.file.originalname);
      const contentDisposition = buildContentDisposition(req.file.mimetype, req.file.originalname);
      const result = await uploadObject({ key, buffer: req.file.buffer, mimeType: req.file.mimetype, contentDisposition });
      if (!result) {
        throw new ApiError(503, 'MEDIA_NOT_CONFIGURED', 'File storage is not configured on this server yet.');
      }
      url = result.url;
    } else if (isLocalDevStorageAllowed() && !process.env.NODE_TEST_CONTEXT) {
      const saved = saveUploadedMedia({ originalFilename: req.file.originalname, buffer: req.file.buffer });
      key = saved.key;
      url = saved.url;
    } else {
      throw new ApiError(
        503,
        'MEDIA_NOT_CONFIGURED',
        'File storage is not configured on this server yet (AWS_REGION/AWS_S3_BUCKET/AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY). No file was uploaded.'
      );
    }

    const doc = await MediaModel.create({
      filename: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
      kind: kindOf(req.file.mimetype),
      storageKey: key,
      url,
      altText: (req.body?.altText || '').trim(),
      uploadedBy: req.user.id,
      uploadedByEmail: req.user.email,
    });

    await recordAudit({
      actor: actorOf(req),
      action: 'media.uploaded',
      targetType: 'Media',
      targetId: doc._id,
      details: { filename: doc.filename, mimeType: doc.mimeType },
      req,
    });
    return sendSuccess(res, doc, { status: 201 });
  } catch (err) {
    next(err);
  } finally {
    // Runs once this function's own work has genuinely settled -- success,
    // a thrown ApiError, or an unexpected downstream exception -- regardless
    // of whether the client is still connected to receive the result. This
    // is what keeps the slot correctly occupied for the full duration of a
    // real S3/Mongo operation even if the client disconnects mid-request.
    req.releaseUploadSlot?.();
  }
}

// DELETE /api/v1/admin/media/:id
export async function deleteMedia(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid media id.');
    }
    const doc = await MediaModel.findById(req.params.id);
    if (!doc) throw new ApiError(404, 'MEDIA_NOT_FOUND', 'No matching media item found.');

    if (isS3Configured()) {
      await deleteObject({ key: doc.storageKey });
    }
    await doc.deleteOne();

    await recordAudit({
      actor: actorOf(req),
      action: 'media.deleted',
      targetType: 'Media',
      targetId: doc._id,
      details: { filename: doc.filename },
      req,
    });
    return sendSuccess(res, { deleted: true });
  } catch (err) {
    next(err);
  }
}
