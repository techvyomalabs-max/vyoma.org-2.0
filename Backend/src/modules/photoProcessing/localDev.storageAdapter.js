import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../../config/env.js';

// LOCAL DEVELOPMENT ONLY. This is deliberately a separate file from
// s3.adapter.js, with a different name and a different (filesystem-backed)
// interface -- it must never be reached for real production traffic.
// Production storage for processed photos is a future task: either reuse
// s3.adapter.js's uploadObject() directly, or add the result as a new
// MediaModel row the same way a normal upload does. Nothing here is meant
// to survive that swap; it exists purely so this feature's full
// upload -> process -> preview -> accept -> Save Draft -> Publish loop can
// be exercised on a developer machine without AWS credentials.
//
// Files are written to a real directory on disk (not an in-memory map),
// specifically so a processed result is still reachable after a backend
// restart -- a plain blob: URL or an in-memory buffer would not survive
// that, which is exactly what was ruled out for this feature.
export const LOCAL_MEDIA_DIR = path.resolve(process.cwd(), '.local-media', 'processed');
export const LOCAL_UPLOAD_MEDIA_DIR = path.resolve(process.cwd(), '.local-media', 'uploads');

function ensureDir(dir = LOCAL_MEDIA_DIR) {
  fs.mkdirSync(dir, { recursive: true });
}

// Guards against ever being wired into a real deployment by accident --
// callers (the processing service) check this before using the adapter at
// all, and app.js only mounts the matching static route in development.
//
// Task 7T.3 (Fix 3): was `env.nodeEnv !== 'production'`, which permitted
// this on STAGING too -- a real, confirmed Render incompatibility: Render's
// filesystem is ephemeral (a redeploy/restart wipes anything
// saveProcessedImage() wrote, contradicting this very feature's own "still
// reachable after a backend restart" design intent below), and the returned
// URL is unconditionally hardcoded to `http://localhost:${env.port}` (see
// saveProcessedImage() below), which is meaningless to a real staging
// visitor's browser. Requiring exactly 'development' closes both problems:
// staging now gets the same clear "disabled outside development" refusal
// production already had. Existing S3 behavior (s3.adapter.js,
// isS3Configured()) is untouched by this change -- that adapter has its own,
// separate, environment-independent configuration check.
export function isLocalDevStorageAllowed() {
  return env.nodeEnv === 'development';
}

export function saveProcessedImage(buffer) {
  if (!isLocalDevStorageAllowed()) {
    throw new Error('Local filesystem storage is disabled outside development.');
  }
  ensureDir();
  const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.png`;
  fs.writeFileSync(path.join(LOCAL_MEDIA_DIR, filename), buffer);
  // Absolute URL to the Backend's own dev server -- the Frontend admin UI
  // renders this directly as an <img src>, same as any S3 URL would be.
  const base = `http://localhost:${env.port}`;
  return { url: `${base}/local-media/processed/${filename}` };
}

/**
 * Local-development-only media library storage fallback when AWS S3 is not configured.
 * Strictly gated behind isLocalDevStorageAllowed() (NODE_ENV === 'development').
 */
export function saveUploadedMedia({ originalFilename, buffer }) {
  if (!isLocalDevStorageAllowed()) {
    throw new Error('Local filesystem storage is disabled outside development.');
  }
  ensureDir(LOCAL_UPLOAD_MEDIA_DIR);
  const rawExt = path.extname(String(originalFilename || '')).toLowerCase();
  const safeExt = /^[.a-z0-9]{1,10}$/i.test(rawExt) ? rawExt : '';
  const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
  fs.writeFileSync(path.join(LOCAL_UPLOAD_MEDIA_DIR, filename), buffer);
  const base = `http://localhost:${env.port}`;
  return {
    key: `local-uploads/${filename}`,
    url: `${base}/local-media/uploads/${filename}`,
  };
}
