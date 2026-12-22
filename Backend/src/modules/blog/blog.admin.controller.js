import mongoose from 'mongoose';
import { BlogPostModel } from './blogPost.model.js';
import { BlogPostRevisionModel } from './blogPostRevision.model.js';
import { BlogCategoryModel } from './blogCategory.model.js';
import { sanitizeBlogBody } from './sanitizeBody.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { recordAudit } from '../audit/audit.service.js';
import { invalidateOptimizationCache } from '../../middleware/optimizationEngine.js';
import { notifySeoSyncForBlog } from '../seo/seoSync.service.js';
import {
  MAX_WRITE_ATTEMPTS,
  assertFreshRevision,
  concurrentChangeError,
  unchangedPostFilter,
  withRevision,
  writeBaseRevision,
} from './blogConcurrency.js';

const MAX_REVISIONS_PER_POST = 20;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const EDITABLE_FIELDS = ['title', 'excerpt', 'body', 'featuredImage', 'author', 'categories', 'tags', 'seo'];

function actorOf(req) {
  return { _id: req.user.id, email: req.user.email };
}

function validateId(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid post id format.');
}

// Structural-content-loss guard (WordPress migration): the editor's schema
// and the sanitizer's allowlist are both kept in sync with real content
// today, but a schema-based rich-text editor is only ever as safe as its
// last audit -- a future post using some new HTML pattern neither side
// recognizes would otherwise be silently dropped the next time anyone
// saves a draft, exactly like the bug this whole feature was built to fix.
// This counts each structural (non-decorative) tag before and after a
// body edit and refuses the save outright if any of them decreased,
// instead of trusting the client to have noticed.
const STRUCTURAL_TAGS = ['table', 'tr', 'td', 'img', 'h1', 'h2', 'h3', 'h4', 'h6', 'hr', 'sup', 'u', 'ins', 'mark', 'figure', 'div', 'blockquote', 'ul', 'ol', 'li', 'a'];

function structuralTagCounts(html) {
  const counts = {};
  for (const raw of String(html || '').match(/<[a-zA-Z][a-zA-Z0-9]*[^>]*>/g) || []) {
    const name = (raw.match(/^<\s*([a-zA-Z0-9]+)/) || [])[1]?.toLowerCase();
    if (name && STRUCTURAL_TAGS.includes(name)) counts[name] = (counts[name] || 0) + 1;
  }
  return counts;
}

// `confirmStructuralChange: true` is the save's own explicit, same-request
// acknowledgment that a structural decrease is intentional -- not a
// separate permission or role. The action is still gated by the route's
// existing `blog:write` requirement; this flag only distinguishes "the
// admin meant to remove this" from "something silently dropped it,"
// which is the one thing a tag-count comparison can't tell apart on its
// own. See blog.admin.controller.structuralGuard.test.js for the exact
// behavior this enables and blocks.
function assertNoStructuralLoss(previousBody, nextBody, confirmed) {
  if (confirmed === true) return;
  const before = structuralTagCounts(previousBody);
  const after = structuralTagCounts(nextBody);
  const regressions = [];
  for (const tag of Object.keys(before)) {
    const b = before[tag];
    const a = after[tag] || 0;
    if (a < b) regressions.push({ tag, before: b, after: a });
  }
  if (regressions.length) {
    throw new ApiError(
      409,
      'STRUCTURAL_CONTENT_LOSS',
      'This save would remove existing content (tables, images, headings, or other structural elements) compared to the current draft. If this is intentional, resend the request with confirmStructuralChange: true.',
      { regressions }
    );
  }
}

// Only the known content fields ever reach draftData — status/slug/
// publishedAt each have their own dedicated operation below, so a client
// can never smuggle a status flip or slug change through the draft-save
// body. `body` is sanitized here, at the single point where rich-text HTML
// ever enters the database — publish/restore only ever promote already-
// sanitized draftData, never re-accept raw client input.
function sanitizeDraftInput(input) {
  const out = {};
  for (const key of EDITABLE_FIELDS) {
    if (input[key] === undefined) continue;
    out[key] = input[key];
  }
  if (out.categories !== undefined && (!Array.isArray(out.categories) || !out.categories.every((c) => typeof c === 'string'))) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'categories must be an array of strings.', { categories: 'Invalid.' });
  }
  if (out.tags !== undefined && (!Array.isArray(out.tags) || !out.tags.every((t) => typeof t === 'string'))) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'tags must be an array of strings.', { tags: 'Invalid.' });
  }
  if (out.body !== undefined) out.body = sanitizeBlogBody(out.body);
  return out;
}

async function pruneOldRevisions(postId) {
  const excessIds = await BlogPostRevisionModel.find({ postId })
    .sort({ version: -1 })
    .skip(MAX_REVISIONS_PER_POST)
    .select('_id')
    .lean();
  if (excessIds.length) {
    await BlogPostRevisionModel.deleteMany({ _id: { $in: excessIds.map((d) => d._id) } });
  }
}

// GET /api/v1/admin/blog — every post, any status (the public list only
// ever shows status: 'published').
export async function listPostsAdmin(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const category = expectScalarQueryParam(req.query.category, 'category');
    const tag = expectScalarQueryParam(req.query.tag, 'tag');
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (category) filter['data.categories'] = category;
    if (tag) filter['data.tags'] = tag;

    const [items, total] = await Promise.all([
      BlogPostModel.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      BlogPostModel.countDocuments(filter),
    ]);
    return sendSuccess(res, items, { meta: { page, limit, total } });
  } catch (err) {
    next(err);
  }
}

// Runs one optimistic-concurrency write against a post (see
// blogConcurrency.js). Each attempt reads the post, refuses a stale
// `baseRevision`, lets `plan(current)` validate and build the update, then
// applies it only while the post is exactly as read. A write that loses a
// race is retried against the new state; with a token that retry is refused
// as stale, so a concurrent change is never silently overwritten.
async function conditionalPostWrite(id, baseRevision, plan) {
  for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    const current = await BlogPostModel.findById(id).lean();
    if (!current) throw new ApiError(404, 'POST_NOT_FOUND', 'Blog post not found.');
    assertFreshRevision(current, baseRevision);
    // eslint-disable-next-line no-await-in-loop
    const planned = await plan(current);
    // eslint-disable-next-line no-await-in-loop
    const updated = await BlogPostModel.collection.findOneAndUpdate(unchangedPostFilter(current), planned.update, { returnDocument: 'after' });
    if (updated) return { before: current, after: updated, planned };
  }
  throw concurrentChangeError(await BlogPostModel.findById(id).lean());
}

// GET /api/v1/admin/blog/:id — full admin view (published + pending draft +
// status), same shape as content.admin.controller.js's getAdminContent,
// including the `revision` token an editor sends back as `baseRevision`.
export async function getPostAdmin(req, res, next) {
  try {
    validateId(req.params.id);
    const doc = await BlogPostModel.findById(req.params.id).lean();
    if (!doc) throw new ApiError(404, 'POST_NOT_FOUND', 'Blog post not found.');
    return sendSuccess(res, withRevision(doc));
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/blog — body { slug, title }. Slug uniqueness is
// enforced now, while it's still free to fix; format/uniqueness is the only
// thing checked immediately — everything else can stay blank in the
// draft until the admin fills it in and publishes.
export async function createPostAdmin(req, res, next) {
  try {
    const { slug, title } = req.body || {};
    const fieldErrors = {};
    if (!slug || typeof slug !== 'string' || !SLUG_RE.test(slug)) {
      fieldErrors.slug = 'Required, lowercase letters/numbers/hyphens only (e.g. "my-first-post").';
    }
    if (!title || typeof title !== 'string' || !title.trim()) fieldErrors.title = 'Title is required.';
    if (Object.keys(fieldErrors).length) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fieldErrors);
    }

    let doc;
    try {
      doc = await BlogPostModel.create({
        slug: slug.trim(),
        status: 'draft',
        data: null,
        draftData: { title: title.trim(), excerpt: '', body: '', featuredImage: null, author: '', categories: [], tags: [], seo: {} },
      });
    } catch (err) {
      if (err.code === 11000) throw new ApiError(409, 'SLUG_IN_USE', `A post with slug "${slug}" already exists.`);
      throw err;
    }

    await recordAudit({ actor: actorOf(req), action: 'blogPost.created', targetType: 'BlogPost', targetId: doc._id, details: { slug: doc.slug }, req });
    return sendSuccess(res, withRevision(doc.toObject()), { status: 201 });
  } catch (err) {
    next(err);
  }
}

// PUT /api/v1/admin/blog/:id — body is a partial patch of the editable
// content fields, plus `baseRevision` (required for department sessions). Mirrors
// content.admin.controller.js's upsertDraftContent: only ever writes
// draftData, never the live `data` — editing never affects what the public
// API serves until an explicit publish. The patch is merged onto the state
// the write is conditional on, so no concurrent change is lost in between.
export async function updateDraftAdmin(req, res, next) {
  try {
    validateId(req.params.id);
    const baseRevision = writeBaseRevision(req);
    const patch = sanitizeDraftInput(req.body || {});
    const { after } = await conditionalPostWrite(req.params.id, baseRevision, (current) => {
      const base = current.draftData ?? current.data ?? {};
      if (patch.body !== undefined) {
        assertNoStructuralLoss(base.body, patch.body, req.body?.confirmStructuralChange);
      }
      return { update: { $set: { draftData: { ...base, ...patch }, updatedAt: new Date() } } };
    });

    await recordAudit({ actor: actorOf(req), action: 'blogPost.draft_saved', targetType: 'BlogPost', targetId: after._id, req });
    return sendSuccess(res, withRevision(after));
  } catch (err) {
    next(err);
  }
}

// PATCH /api/v1/admin/blog/:id/slug — Decision D-BLOG3: allowed only before
// the first publish (publishedAt still null). Once published, there is
// deliberately no code path that can change it — a rename after real
// traffic/links exist needs a separate, redirect-aware operation, not a
// silent edit here. The write is conditional on publishedAt still being
// null, so a publish that lands meanwhile always wins.
export async function updateSlugAdmin(req, res, next) {
  try {
    validateId(req.params.id);
    const baseRevision = writeBaseRevision(req);
    const { slug } = req.body || {};
    let after;
    try {
      ({ after } = await conditionalPostWrite(req.params.id, baseRevision, (current) => {
        if (current.publishedAt) {
          throw new ApiError(409, 'SLUG_LOCKED', 'This post has already been published once — its slug can no longer be changed here.');
        }
        if (!slug || typeof slug !== 'string' || !SLUG_RE.test(slug)) {
          throw new ApiError(422, 'VALIDATION_ERROR', 'Slug must be lowercase letters/numbers/hyphens only.', { slug: 'Invalid.' });
        }
        return { update: { $set: { slug: slug.trim(), updatedAt: new Date() } } };
      }));
    } catch (err) {
      if (err.code === 11000) throw new ApiError(409, 'SLUG_IN_USE', `A post with slug "${slug}" already exists.`);
      throw err;
    }

    await recordAudit({ actor: actorOf(req), action: 'blogPost.slug_changed', targetType: 'BlogPost', targetId: after._id, details: { slug: after.slug }, req });
    return sendSuccess(res, withRevision(after));
  } catch (err) {
    next(err);
  }
}

// Highest existing revision version of a post (posts created before the
// per-post counter existed have no counter yet).
async function highestRevisionVersion(postId) {
  const last = await BlogPostRevisionModel.findOne({ postId }).sort({ version: -1 }).select('version').lean();
  return Number.isFinite(last?.version) ? last.version : 0;
}

// Pipeline stage value reserving the next revision version atomically with
// the content write: one more than both the post's counter and the highest
// existing revision, so concurrent publishes can never reuse a number.
function nextRevisionCounter(highestExisting) {
  return { $add: [{ $max: [{ $ifNull: ['$revisionCounter', 0] }, highestExisting] }, 1] };
}

// POST /api/v1/admin/blog/:id/publish — body { baseRevision } (required for department sessions). Moves
// draftData -> the live `data`, flips status, sets publishedAt only the
// first time, and snapshots a bounded revision row. The revision is written
// only after the conditional content write succeeded, so a refused or
// losing publish never leaves a revision behind.
export async function publishPostAdmin(req, res, next) {
  try {
    validateId(req.params.id);
    const baseRevision = writeBaseRevision(req);
    const { after, planned } = await conditionalPostWrite(req.params.id, baseRevision, async (current) => {
      if (current.draftData == null && current.data == null) {
        throw new ApiError(400, 'NOTHING_TO_PUBLISH', 'There is no draft or existing content to publish.');
      }
      const nextData = current.draftData != null ? current.draftData : current.data;
      const fieldErrors = {};
      if (!nextData.title || !String(nextData.title).trim()) fieldErrors.title = 'Title is required to publish.';
      if (!nextData.body || !String(nextData.body).trim()) fieldErrors.body = 'Body is required to publish.';
      if (Object.keys(fieldErrors).length) {
        throw new ApiError(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fieldErrors);
      }
      const highestExisting = await highestRevisionVersion(current._id);
      const now = new Date();
      return {
        nextData,
        update: [
          {
            $set: {
              data: { $literal: nextData },
              draftData: null,
              status: 'published',
              publishedAt: { $literal: current.publishedAt ?? now },
              updatedAt: { $literal: now },
              revisionCounter: nextRevisionCounter(highestExisting),
            },
          },
        ],
      };
    });
    const version = after.revisionCounter;

    await BlogPostRevisionModel.create({
      postId: after._id,
      version,
      data: planned.nextData,
      action: 'publish',
      publishedBy: req.user.id,
      publishedByEmail: req.user.email,
    });
    await pruneOldRevisions(after._id);

    await recordAudit({ actor: actorOf(req), action: 'blogPost.published', targetType: 'BlogPost', targetId: after._id, details: { version }, req });
    invalidateOptimizationCache('/public/blog');
    notifySeoSyncForBlog(after.slug, 'published');
    return sendSuccess(res, withRevision(after));
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/blog/:id/unpublish — body { baseRevision } (required for department sessions). Hides the
// post from the public API (status: 'draft') without discarding `data` or
// `publishedAt`.
export async function unpublishPostAdmin(req, res, next) {
  try {
    validateId(req.params.id);
    const baseRevision = writeBaseRevision(req);
    const { after } = await conditionalPostWrite(req.params.id, baseRevision, () => ({
      update: { $set: { status: 'draft', updatedAt: new Date() } },
    }));
    await recordAudit({ actor: actorOf(req), action: 'blogPost.unpublished', targetType: 'BlogPost', targetId: after._id, req });
    invalidateOptimizationCache('/public/blog');
    notifySeoSyncForBlog(after.slug, 'unpublished');
    return sendSuccess(res, withRevision(after));
  } catch (err) {
    next(err);
  }
}

// PATCH /api/v1/admin/blog/:id/featured — body { featured: boolean }.
// An editorial flag outside the post's content: it never touches `data`,
// `draftData`, `status`, `publishedAt`, revisions or `updatedAt` (the admin
// list order is unchanged). Only a published post can be featured; removing
// the flag is always allowed. The public blog does not use the flag yet.
export async function setFeaturedAdmin(req, res, next) {
  try {
    validateId(req.params.id);
    const body = req.body || {};
    const unexpected = Object.keys(body).filter((key) => key !== 'featured');
    if (unexpected.length) throw new ApiError(422, 'VALIDATION_ERROR', `Unexpected fields: ${unexpected.sort().join(', ')}.`);
    if (typeof body.featured !== 'boolean') throw new ApiError(422, 'VALIDATION_ERROR', 'featured must be true or false.', { featured: 'Required.' });
    const existing = await BlogPostModel.findById(req.params.id, { status: 1 }).lean();
    if (!existing) throw new ApiError(404, 'POST_NOT_FOUND', 'Blog post not found.');
    if (body.featured && existing.status !== 'published') {
      throw new ApiError(409, 'NOT_PUBLISHED', 'Only a published post can be featured.');
    }
    const update = body.featured
      ? { featured: true, featuredAt: new Date(), featuredBy: req.user?.email ?? null }
      : { featured: false, featuredAt: null, featuredBy: null };
    // Conditional on the status read above, so a post unpublished meanwhile is never featured.
    const doc = await BlogPostModel.findOneAndUpdate(
      { _id: req.params.id, ...(body.featured ? { status: 'published' } : {}) },
      { $set: update },
      { new: true, timestamps: false }
    ).lean();
    if (!doc) throw new ApiError(409, 'NOT_PUBLISHED', 'Only a published post can be featured.');
    await recordAudit({ actor: actorOf(req), action: 'blogPost.featured_changed', targetType: 'BlogPost', targetId: doc._id, details: { slug: doc.slug, featured: body.featured }, req });
    return sendSuccess(res, doc);
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/blog/:id/revisions
export async function listRevisionsAdmin(req, res, next) {
  try {
    validateId(req.params.id);
    const revisions = await BlogPostRevisionModel.find({ postId: req.params.id }).sort({ version: -1 }).lean();
    return sendSuccess(res, revisions);
  } catch (err) {
    next(err);
  }
}

// POST /api/v1/admin/blog/:id/revisions/restore — body { revisionId,
// baseRevision } (required for department sessions). Adds a NEW revision (action: 'restore') rather than
// rewriting history. Like publish, the content write is conditional on the
// state that was read and the revision is written only after it succeeded.
export async function restoreRevisionAdmin(req, res, next) {
  try {
    validateId(req.params.id);
    const { revisionId } = req.body || {};
    if (!revisionId) throw new ApiError(422, 'VALIDATION_ERROR', 'revisionId is required.', { revisionId: 'Required.' });
    const baseRevision = writeBaseRevision(req);

    const revision = await BlogPostRevisionModel.findOne({ _id: revisionId, postId: req.params.id }).lean();
    if (!revision) throw new ApiError(404, 'REVISION_NOT_FOUND', 'No matching revision for this post.');

    const { after } = await conditionalPostWrite(req.params.id, baseRevision, async (current) => {
      const highestExisting = await highestRevisionVersion(current._id);
      return {
        update: [
          {
            $set: {
              data: { $literal: revision.data },
              draftData: null,
              status: 'published',
              updatedAt: { $literal: new Date() },
              revisionCounter: nextRevisionCounter(highestExisting),
            },
          },
        ],
      };
    });
    const nextVersion = after.revisionCounter;

    await BlogPostRevisionModel.create({
      postId: after._id,
      version: nextVersion,
      data: revision.data,
      action: 'restore',
      publishedBy: req.user.id,
      publishedByEmail: req.user.email,
      details: { restoredFromRevisionId: String(revision._id), restoredFromVersion: revision.version },
    });
    await pruneOldRevisions(after._id);

    await recordAudit({
      actor: actorOf(req),
      action: 'blogPost.restored',
      targetType: 'BlogPost',
      targetId: after._id,
      details: { restoredFromVersion: revision.version, newVersion: nextVersion },
      req,
    });
    invalidateOptimizationCache('/public/blog');
    notifySeoSyncForBlog(after.slug, 'restored');
    return sendSuccess(res, withRevision(after));
  } catch (err) {
    next(err);
  }
}

// ---------------------------------------------------------------------------
// Categories (Decision D-BLOG5): small admin-managed list. No delete
// endpoint, ever — same convention as DonationSchemeModel.
// ---------------------------------------------------------------------------

export async function listCategoriesAdmin(req, res, next) {
  try {
    const categories = await BlogCategoryModel.find().sort({ name: 1 }).lean();
    return sendSuccess(res, categories);
  } catch (err) {
    next(err);
  }
}

export async function createCategoryAdmin(req, res, next) {
  try {
    const { name } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Name is required.', { name: 'Required.' });
    }
    let doc;
    try {
      doc = await BlogCategoryModel.create({ name: name.trim() });
    } catch (err) {
      if (err.code === 11000) throw new ApiError(409, 'CATEGORY_IN_USE', `A category named "${name}" already exists.`);
      throw err;
    }
    await recordAudit({ actor: actorOf(req), action: 'blogCategory.created', targetType: 'BlogCategory', targetId: doc._id, details: { name: doc.name }, req });
    return sendSuccess(res, doc, { status: 201 });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/v1/admin/blog/categories/:id — renames the managed entry AND
// cascades the new name onto every post (published `data` and any pending
// `draftData`) currently tagged with the old one, so no post is ever left
// pointing at a category name that no longer appears in the managed list.
export async function renameCategoryAdmin(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid category id format.');
    const category = await BlogCategoryModel.findById(req.params.id);
    if (!category) throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');

    const { name } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Name is required.', { name: 'Required.' });
    }
    const nextName = name.trim();
    const oldName = category.name;
    if (nextName === oldName) return sendSuccess(res, category);

    category.name = nextName;
    try {
      await category.save();
    } catch (err) {
      if (err.code === 11000) throw new ApiError(409, 'CATEGORY_IN_USE', `A category named "${nextName}" already exists.`);
      throw err;
    }

    await BlogPostModel.updateMany(
      { 'data.categories': oldName },
      { $set: { 'data.categories.$[elem]': nextName } },
      { arrayFilters: [{ elem: oldName }] }
    );
    await BlogPostModel.updateMany(
      { 'draftData.categories': oldName },
      { $set: { 'draftData.categories.$[elem]': nextName } },
      { arrayFilters: [{ elem: oldName }] }
    );

    await recordAudit({
      actor: actorOf(req),
      action: 'blogCategory.renamed',
      targetType: 'BlogCategory',
      targetId: category._id,
      details: { from: oldName, to: nextName },
      req,
    });
    invalidateOptimizationCache('/public/blog');
    return sendSuccess(res, category);
  } catch (err) {
    next(err);
  }
}
