import mongoose from 'mongoose';
import { BlogInlineImageModel } from './blogInlineImage.model.js';

// GET /api/v1/public/blog-inline-images/:id -- Media Migration Stage 7
// Priority 2. Public, unauthenticated, read-only access to one stored Blog
// inline image's raw bytes. Mirrors
// photoProcessing/processedImage.controller.js's getProcessedImagePublic
// exactly (same invalid-id-is-a-404-never-a-500 guard, same explicit
// select() allowlist, same headers) -- deliberately not shared code, since
// the two collections are intentionally uncoupled (see the model's own
// header comment), but there is no reason for the two serving behaviors to
// differ, so they don't.
export async function getBlogInlineImagePublic(req, res) {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(404).end();
    return;
  }

  let doc;
  try {
    // Explicit allowlist projection -- originalUrl/postSlug/sha256/
    // timestamps are never read here, so they can never be exposed by this
    // route even by accident; only what the response actually needs leaves
    // the database. Deliberately NOT `.lean()` -- see
    // processedImage.controller.js's own comment: a lean query can hand
    // back the driver's raw BSON Binary wrapper instead of a plain Buffer
    // for `data`, corrupting the served bytes.
    doc = await BlogInlineImageModel.findById(id).select('data mimeType');
  } catch {
    // Never surfaces the underlying error -- a public image endpoint has
    // no internal detail worth revealing. Collapses to the same safe 404
    // as genuinely missing.
    res.status(404).end();
    return;
  }

  if (!doc) {
    res.status(404).end();
    return;
  }

  res.setHeader('Content-Type', doc.mimeType || 'image/png');
  // Browsers must never be allowed to sniff/reinterpret this response as a
  // different content type than the one explicitly set above.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Same CORP relaxation processedImage.controller.js already applies --
  // Helmet's default same-origin policy would otherwise make the Frontend
  // (a different origin) silently fail to render this in an <img> tag, a
  // 200 response that still shows as a broken image.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  // Safe to cache aggressively and immutably: every document gets a brand
  // new _id and is never updated in place (the seeding script only ever
  // inserts, never updates, an existing originalUrl's document -- see its
  // own header comment), so the same id can never later resolve to
  // different bytes.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(doc.data);
}
