import { ContentModel } from './content.model.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/apiResponse.js';
import { env } from '../../config/env.js';
import { sanitizePublicContent } from './sanitizePublicContent.js';
import {
  publicContentCacheKey,
  getCachedPublicContent,
  setCachedPublicContent,
  currentCacheGeneration,
} from './publicContentCache.js';
import { resolvePublicContentType } from './publicContentTwins.js';

// GET /api/v1/public/:type — LLD 7.2. `:type` can contain a slash (e.g.
// "pages/home"), so the route is registered on a wildcard and the full
// remainder is reassembled here.
//
// `?previewSecret=` (Phase B): the ONLY way this route ever returns
// draftData instead of the published data — gated on a server-only shared
// secret (Backend PREVIEW_SECRET / Frontend DRAFT_MODE_SECRET, same value),
// not on any admin session, since the caller is the Frontend's own Next.js
// server rendering a page in Draft Mode, not the browser directly. A wrong
// or missing secret is treated exactly like a normal public request.
export async function getPublicContentByType(req, res, next) {
  try {
    const type = req.params[0];
    const previewing = !!env.previewSecret && req.query.previewSecret === env.previewSecret;

    // PERF-01: only a genuinely published, non-preview request is ever
    // cached — a preview request always reads straight from the database,
    // so a draft is never at risk of being cached or served to anyone
    // else. The cache is checked/populated after this branch, never
    // inside it.
    // Review follow-up: captured BEFORE the DB read below, so the stale-
    // write guard in setCachedPublicContent can detect a publish/unpublish/
    // restore (which advances this) that happens while this request's own
    // DB read is still in flight -- see publicContentCache.js's own comment.
    const generationAtStart = currentCacheGeneration(type);

    if (!previewing) {
      const cacheKey = publicContentCacheKey(type);
      const cached = getCachedPublicContent(cacheKey);
      if (cached !== undefined) {
        return sendSuccess(res, cached);
      }
    }

    // status: { $ne: 'draft' } — every Phase 1 document predates the status
    // field entirely and must stay publicly visible (see content.model.js);
    // only a document explicitly in 'draft' status is hidden here. Preview
    // mode skips this filter entirely — it exists to show a draft.
    // CMS-006: a public twin ('media') is served from its authoritative
    // record ('pages/media') unless that would hide an independent edit.
    // The requested type keeps the cache key and sanitising rules, so the
    // response format is unchanged.
    const { type: sourceType } = await resolvePublicContentType(type, { previewing });
    const doc = previewing
      ? await ContentModel.findOne({ type: sourceType }).lean()
      : await ContentModel.findOne({ type: sourceType, status: { $ne: 'draft' } }).lean();

    const data = previewing ? doc?.draftData ?? doc?.data : doc?.data;
    if (!doc || data == null) {
      throw new ApiError(404, 'CONTENT_NOT_FOUND', `No published content for type "${type}"`);
    }
    const sanitized = sanitizePublicContent(type, data);
    if (!previewing) {
      setCachedPublicContent(publicContentCacheKey(type), sanitized, generationAtStart, type);
    }
    return sendSuccess(res, sanitized);
  } catch (err) {
    next(err);
  }
}
