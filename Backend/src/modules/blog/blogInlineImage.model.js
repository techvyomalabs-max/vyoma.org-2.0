import mongoose from 'mongoose';

// Media Migration Stage 7 Priority 2 (Blog inline-image preservation) —
// an independent, standalone collection for persistently-storing the 8
// original WordPress blog inline images that have no production-safe host
// available (Google-Docs-hosted, not vyoma.org, not S3). Modeled directly
// on ProcessedImageModel's own proven pattern (photoProcessing module) —
// MongoDB Atlas already survives Render restarts/redeploys, closing the
// same ephemeral-filesystem gap that model exists to close — but this is a
// genuinely separate collection with no coupling of any kind to that
// feature: nothing here is ever read or written by photoProcessing code,
// and nothing there is ever read or written by this one.
//
// `data` stores raw image bytes directly as a Buffer (BSON binary), never
// base64 — base64 would inflate size by roughly a third for no benefit,
// since this is only ever read back as raw bytes (see
// blogInlineImage.controller.js). `sha256` is the integrity fingerprint
// computed by the seeding script BEFORE insert and re-verified by it on
// every rerun; `originalUrl` has a unique index so the same source image
// can never be inserted twice, which is what makes the seeding script's
// own upsert-by-originalUrl idempotency check a real, DB-enforced
// guarantee rather than only an application-level convention.
const blogInlineImageSchema = new mongoose.Schema(
  {
    data: { type: Buffer, required: true },
    mimeType: { type: String, required: true, default: 'image/png' },
    byteLength: { type: Number, required: true },
    sha256: { type: String, required: true },
    originalUrl: { type: String, required: true, unique: true },
    postSlug: { type: String, required: true },
  },
  { timestamps: true }
);

export const BlogInlineImageModel = mongoose.model('BlogInlineImage', blogInlineImageSchema);
