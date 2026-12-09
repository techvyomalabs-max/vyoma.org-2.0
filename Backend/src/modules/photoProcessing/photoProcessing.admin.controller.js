import mongoose from 'mongoose';
import { enqueueJob, getJob, isMongoProcessedImageStorageReady } from './backgroundRemoval.service.js';
import { isLocalDevStorageAllowed } from './localDev.storageAdapter.js';
import { isS3Configured, isBackgroundRemovalEnabled } from '../../config/env.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';

function actorOf(req) {
  return { _id: req.user.id, email: req.user.email };
}

function jobView(job) {
  return {
    id: job._id.toString(),
    status: job.status,
    sourceUrl: job.sourceUrl,
    resultUrl: job.resultUrl,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

// POST /api/v1/admin/photo-processing — { sourceUrl }. Returns immediately
// with a queued job; the actual removal runs asynchronously (see
// backgroundRemoval.service.js's sequential worker). Task 7D.2: previously
// development-only; now also available in staging/production once S3 is
// configured (persistProcessedImage() in backgroundRemoval.service.js
// stores the result there instead of local disk) -- same "no fake
// success" rule as every other not-yet-configured integration in this app
// (Razorpay, S3, SMTP): rejected upfront, before a job is even created, if
// neither storage path is available.
export async function enqueuePhotoProcessing(req, res, next) {
  try {
    // Incident response: Render confirmed an out-of-memory restart during a
    // real background-removal run on the TEST tier. Server-enforced kill
    // switch, default OFF (see isBackgroundRemovalEnabled()'s own comment in
    // env.js) -- checked first and fails the exact same way an unconfigured
    // storage backend already did, so the admin UI's existing
    // BACKGROUND_REMOVAL_NOT_CONFIGURED handling (ImageField.jsx) needs no
    // change at all. This is the single entry point both the manual
    // "Remove Background" button and the automatic post-upload trigger
    // call, so disabling it here disables both at once.
    //
    // QA Bug 7 Stage C: the Mongo-backed option is always available once
    // connected -- no AWS configuration required -- so this upfront gate
    // (fail fast, before a job is even created) must recognize it as a
    // third valid path, alongside the unchanged dev/S3 checks. Uses the
    // wider isMongoProcessedImageStorageReady() (not isMongoProcessedImageStorageAllowed()),
    // which also requires BACKEND_PUBLIC_URL -- a job that is already known
    // to be unable to ever succeed must be rejected here, not accepted and
    // left to fail asynchronously once the worker runs.
    // Same code either way (the admin UI keys off it), but a message that
    // says which of the two reasons applies, so the server log/response
    // points at the right fix.
    if (!isBackgroundRemovalEnabled()) {
      throw new ApiError(
        503,
        'BACKGROUND_REMOVAL_NOT_CONFIGURED',
        'Background removal is turned off on this server (set BACKGROUND_REMOVAL_ENABLED=true to enable it).'
      );
    }
    if (!isLocalDevStorageAllowed() && !isS3Configured() && !isMongoProcessedImageStorageReady()) {
      throw new ApiError(503, 'BACKGROUND_REMOVAL_NOT_CONFIGURED', 'Background removal storage is not configured on this server yet.');
    }
    const sourceUrl = (req.body?.sourceUrl || '').trim();
    if (!sourceUrl) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'sourceUrl is required.', { sourceUrl: 'Required.' });
    }

    const job = await enqueueJob({ sourceUrl, actor: actorOf(req) });

    await recordAudit({
      actor: actorOf(req),
      action: 'photoProcessing.enqueued',
      targetType: 'PhotoProcessingJob',
      targetId: job._id,
      details: { sourceUrl },
      req,
    });

    return sendSuccess(res, jobView(job), { status: 202 });
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/photo-processing/:id — polled by the admin UI.
export async function getPhotoProcessingStatus(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid job id.');
    }
    const job = await getJob(req.params.id);
    if (!job) throw new ApiError(404, 'JOB_NOT_FOUND', 'No matching processing job found.');
    return sendSuccess(res, jobView(job));
  } catch (err) {
    next(err);
  }
}
