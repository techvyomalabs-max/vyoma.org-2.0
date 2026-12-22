import { uploadObject, buildStorageKey, buildContentDisposition } from './s3.adapter.js';
import { isLocalDevStorageAllowed, saveUploadedMedia } from '../photoProcessing/localDev.storageAdapter.js';
import { isS3Configured } from '../../config/env.js';
import { ApiError } from '../../utils/apiResponse.js';

// The single storage step of a media upload, shared by the core and the
// department upload handlers. Moved unchanged out of createMedia() so both
// paths use exactly the same S3 / local-development / not-configured logic,
// and so tests can replace `mediaStorage.storeUpload` without any real
// storage call (the S3 adapter's functions are module bindings and cannot be
// mocked directly).
export const mediaStorage = {
  async storeUpload({ originalname, buffer, mimetype }) {
    if (isS3Configured()) {
      const key = buildStorageKey(originalname);
      const contentDisposition = buildContentDisposition(mimetype, originalname);
      const result = await uploadObject({ key, buffer, mimeType: mimetype, contentDisposition });
      if (!result) {
        throw new ApiError(503, 'MEDIA_NOT_CONFIGURED', 'File storage is not configured on this server yet.');
      }
      return { key, url: result.url };
    }
    if (isLocalDevStorageAllowed() && !process.env.NODE_TEST_CONTEXT) {
      const saved = saveUploadedMedia({ originalFilename: originalname, buffer });
      return { key: saved.key, url: saved.url };
    }
    throw new ApiError(
      503,
      'MEDIA_NOT_CONFIGURED',
      'File storage is not configured on this server yet (AWS_REGION/AWS_S3_BUCKET/AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY). No file was uploaded.'
    );
  },
};
