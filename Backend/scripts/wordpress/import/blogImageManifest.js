// Task 7F.2 — shared, read-only helpers for the staged WordPress blog image
// manifest (Backend/.local-media/blog-image-manifest.json) and its backing
// files (Backend/.local-media/blog/). Both are gitignored (see
// Backend/.gitignore) and may be absent in a fresh checkout or CI — every
// function here is written to degrade gracefully (return null / empty) on
// absence rather than throw, EXCEPT when the manifest file exists but is
// malformed, which is always a real failure (see loadBlogImageManifest()).
//
// This module performs no network access, no database access, and never
// reads environment credentials — it only ever reads two local,
// already-committed-elsewhere-reviewed artifacts: the manifest JSON and the
// image files it names. The path-safety helpers below are the single
// source of truth used by both batch1-import.mjs (production code) and its
// regression tests (Task 7F.1's blogImageManifest.integrity.test.js),
// deliberately factored out here so neither ever drifts from the other.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const BLOG_MEDIA_DIR = path.resolve(__dirname, '../../../.local-media/blog');
export const MANIFEST_PATH = path.resolve(__dirname, '../../../.local-media/blog-image-manifest.json');

// Hosts the existing, unmodified sanitizer (Backend/src/modules/blog/
// sanitizeBody.js's IMAGE_ALLOWED_HOSTS) already accepts UNCONDITIONALLY —
// not gated by NODE_ENV, unlike its separate isLocalDevHost branch. An
// image whose original URL already resolves to one of these hosts needs no
// mapping or rewriting at all: it already survives sanitization, and
// already works, in every environment including production, with no S3
// and no dev-preview flag. This is a deliberately duplicated literal (not
// an import of a private constant from sanitizeBody.js, which exports no
// such list) — this module only ever needs to know whether a REWRITE is
// required at all; sanitizeBody.js's own allowlist remains the single,
// unmodified source of truth for what the sanitizer ultimately permits.
const ALREADY_SAFE_IMAGE_HOSTS = new Set(['vyoma.org', 'www.vyoma.org']);

export function isAlreadySafeImageHost(url) {
  try {
    return ALREADY_SAFE_IMAGE_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

// --- Path-safety helpers (shared with Task 7F.1's regression tests) --------
// Defense against path traversal: a manifest entry's localFilename must be
// a bare filename (no directory separators, no "..", identical to its own
// path.basename()) before it is ever joined with BLOG_MEDIA_DIR, and the
// final resolved absolute path must still live inside BLOG_MEDIA_DIR.
export function isSafeLocalFilename(name) {
  if (typeof name !== 'string' || !name) return false;
  if (name.includes('/') || name.includes('\\')) return false;
  if (name.includes('..')) return false;
  if (name !== path.basename(name)) return false;
  return true;
}

export function resolveWithinBlogMediaDir(filename) {
  if (!isSafeLocalFilename(filename)) return null;
  const resolved = path.resolve(BLOG_MEDIA_DIR, filename);
  const dirWithSep = BLOG_MEDIA_DIR + path.sep;
  if (resolved !== BLOG_MEDIA_DIR && !resolved.startsWith(dirWithSep)) return null;
  return resolved;
}

// Returns null (not an error) when the manifest file is simply absent —
// that's the expected, gitignored-asset state in CI/a fresh checkout.
// Throws if the file exists but is not valid JSON, or lacks the expected
// `rows` array shape: a malformed manifest is a real problem to surface
// loudly, never to silently treat the same as "no manifest at all".
export function loadBlogImageManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) return null;
  const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
  const manifest = JSON.parse(raw);
  if (!manifest || !Array.isArray(manifest.rows)) {
    throw new Error(`Blog image manifest at ${MANIFEST_PATH} is malformed: expected an object with a "rows" array.`);
  }
  return manifest;
}

// Builds two lookup structures from a loaded manifest:
//   inlineMap:          Map<"postSlug|originalUrl", row>  — for rewriting a
//                        specific inline <img src> occurrence.
//   featuredByPostSlug: Map<postSlug, row>                — for resolving a
//                        post's single "featured"-type row, if any.
// A manifest with more than one "featured" row for the same postSlug is
// treated as ambiguous and ignored for that slug (ladder of caution: never
// guess which one is authoritative) — this has not occurred in the real,
// reviewed manifest (Task 7F.1 confirmed every postSlug has at most one
// featured row), but is handled explicitly rather than silently picking
// the first or last match.
export function buildImageUrlMap(manifest) {
  const inlineMap = new Map();
  const featuredByPostSlug = new Map();
  const ambiguousFeaturedSlugs = new Set();

  if (!manifest) return { inlineMap, featuredByPostSlug, ambiguousFeaturedSlugs };

  for (const row of manifest.rows) {
    if (row.type === 'inline') {
      inlineMap.set(`${row.postSlug}|${row.originalUrl}`, row);
    } else if (row.type === 'featured') {
      if (featuredByPostSlug.has(row.postSlug)) {
        ambiguousFeaturedSlugs.add(row.postSlug);
      } else {
        featuredByPostSlug.set(row.postSlug, row);
      }
    }
  }
  for (const slug of ambiguousFeaturedSlugs) featuredByPostSlug.delete(slug);

  return { inlineMap, featuredByPostSlug, ambiguousFeaturedSlugs };
}

// Resolves a manifest row to the local-media dev-preview URL. Returns null
// (never throws) if the row's filename is unsafe — the caller treats a
// null return as "no safe mapping available", identical to a missing row.
export function resolveLocalMediaUrl(row, devImagePreviewPort) {
  if (!row) return null;
  const resolved = resolveWithinBlogMediaDir(row.localFilename);
  if (!resolved) return null;
  return `http://localhost:${devImagePreviewPort}/local-media/blog/${row.localFilename}`;
}

// ---------------------------------------------------------------------------
// Task 7F.7 — production-safe image URL lookup.
//
// Deliberately a SEPARATE file/loader from blog-image-manifest.json above,
// not an extra field bolted onto it: the manifest above exists purely to
// drive the dev-preview local-media route (never safe to write to a real
// database — see resolveLocalMediaUrl()'s http://localhost URLs), while
// this lookup exists to hold the opposite — a real, publicly reachable URL
// (e.g. an S3 object URL, once Task 7F.6's audited upload actually happens)
// that IS safe to persist in any environment, including a real --commit
// run. Same .local-media/ gitignore convention as the manifest (absent in
// a fresh checkout / CI by default), and the same null-if-absent /
// throw-if-malformed contract as loadBlogImageManifest(). No entry is ever
// written here by this codebase itself — every row only ever comes from a
// human, after a real, verified upload; this module never fabricates one.
export const PRODUCTION_IMAGE_URL_MAP_PATH = path.resolve(__dirname, '../../../.local-media/blog-image-production-urls.json');

// A production URL must be absolute https. This is a structural guarantee
// (independent of --dev-image-preview / NODE_ENV / Task 7F.2A's
// assertCommitDevPreviewNotCombined, which all guard the UNRELATED
// dev-preview path) that a localhost/http URL — or any other malformed
// value — could never reach rewriteInlineImages()/resolveFeaturedImage()'s
// production-URL branch, even if this file were ever hand-edited incorrectly.
export function isSafeProductionImageUrl(url) {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

// Same null-if-absent / throw-if-malformed contract as
// loadBlogImageManifest() above. `mapPath` defaults to the real, shared,
// gitignored location every real caller relies on (never pass anything
// here in application code) -- it exists as a parameter only so tests can
// point this at an isolated, disposable path instead of asserting against
// the real file, which may legitimately already contain genuine migration
// output from a real prior run and must never be treated as test
// contamination.
export function loadProductionImageUrlMap(mapPath = PRODUCTION_IMAGE_URL_MAP_PATH) {
  if (!fs.existsSync(mapPath)) return null;
  const raw = fs.readFileSync(mapPath, 'utf8');
  const manifest = JSON.parse(raw);
  if (!manifest || !Array.isArray(manifest.rows)) {
    throw new Error(`Production image URL map at ${mapPath} is malformed: expected an object with a "rows" array.`);
  }
  return manifest;
}

// BLOG-MIG-08 — the two known migration methods that ever legitimately
// generate this mapping file. Used both to tag a fresh write with its own
// identity (writeProductionUrlMapAtomic()) and to recognize a pre-existing
// file's provenance before ever overwriting it
// (assertCompatibleExistingProductionUrlMap()).
export const KNOWN_PRODUCTION_URL_MAP_SOURCES = new Set(['uploadBlogImagesToS3', 'seedBlogInlineImages']);

// Builds Map<"postSlug|originalUrl", productionUrl> — the same composite
// key shape as buildImageUrlMap()'s inlineMap/featuredByPostSlug lookups
// above, so rewriteInlineImages() and resolveFeaturedImage() can look up
// both maps identically. A row missing postSlug/originalUrl, or whose
// productionUrl fails isSafeProductionImageUrl(), is never included in the
// map — callers then treat it exactly like "no mapping exists at all"
// (never throws, never silently accepts an unsafe value). Returned
// separately as `invalidRows` only so a caller (main()) can log a loud,
// explicit warning rather than fail completely silently.
//
// BLOG-MIG-07 — fail-closed freshness/provenance gate: a mapping is only
// ever trusted if its own top level carries an affirmative
// `status: "verified"` from a recognized `source` (see
// writeProductionUrlMapAtomic() below, the only place that ever sets
// these). A legacy file predating this field, a hand-edited one, or any
// other shape that doesn't carry it is never silently treated as fresh or
// verified -- the entire mapping is rejected (reported as a single
// invalidRows entry) rather than any of its individual rows ever being
// trusted. This closes the gap where a mapping that was never actually
// regenerated by a successful, fully-verified run could otherwise still be
// consumed as if it had been. Existing callers (e.g. batch1-import.mjs)
// need no changes: they already treat a non-empty invalidRows as "log a
// warning, continue with whatever valid entries remain" (zero here),
// identical to today's "no mapping configured yet" safe default.
export function buildProductionImageUrlMap(manifest) {
  const productionUrlMap = new Map();
  const invalidRows = [];
  if (!manifest) return { productionUrlMap, invalidRows };

  if (manifest.status !== 'verified' || !KNOWN_PRODUCTION_URL_MAP_SOURCES.has(manifest.source)) {
    invalidRows.push({
      reason:
        'production URL mapping file has unknown or missing provenance (no verified "status"/"source") -- the entire mapping is ignored, not just individual rows',
      status: manifest.status ?? null,
      source: manifest.source ?? null,
    });
    return { productionUrlMap, invalidRows };
  }

  for (const row of manifest.rows) {
    if (!row || typeof row.postSlug !== 'string' || typeof row.originalUrl !== 'string' || !isSafeProductionImageUrl(row.productionUrl)) {
      invalidRows.push(row);
      continue;
    }
    productionUrlMap.set(`${row.postSlug}|${row.originalUrl}`, row.productionUrl);
  }
  return { productionUrlMap, invalidRows };
}

// ---------------------------------------------------------------------------
// BLOG-MIG-08 — shared, single-chokepoint safety for writing the production
// URL mapping file. Both migration methods (uploadBlogImagesToS3.mjs,
// seedBlogInlineImages.mjs) import and use these instead of each
// independently declaring their own path constant / writeFileSync call, so
// the two can never silently clobber each other's output, and a crash
// mid-write can never corrupt or lose the previous, still-valid file.
// ---------------------------------------------------------------------------

export const PRODUCTION_IMAGE_URL_MAP_LOCK_PATH = path.resolve(__dirname, '../../../.local-media/blog-image-production-urls.json.lock');

// An exclusive, fail-closed lock: `wx` atomically fails (EEXIST) if the
// lock file already exists, so two concurrent invocations (of the same
// script, or of the two different migration methods) can never both
// proceed into a real write. Deliberately never auto-removes a pre-existing
// lock -- a leftover lock could mean either a genuinely-concurrent run or a
// previous run that crashed without releasing it, and this module has no
// safe way to distinguish those; forcing a human to look is the point.
export function acquireProductionUrlMapLock(lockPath = PRODUCTION_IMAGE_URL_MAP_LOCK_PATH) {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  try {
    fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }, null, 2), { flag: 'wx' });
  } catch (err) {
    if (err.code === 'EEXIST') {
      throw new Error(
        `Refusing to proceed: a migration lock already exists at ${lockPath}. This means either another migration is genuinely running right now, or a previous run crashed without releasing it -- this module cannot safely tell which. Investigate and manually remove the lock file yourself before retrying; it is never removed automatically.`
      );
    }
    throw err;
  }
}

// Normal, successful release -- always called from the writer's own
// finally block, on every exit path (success or failure) of a run that
// successfully acquired the lock. A lock only ever survives this if the
// process itself terminated uncleanly (crash, kill), which is exactly the
// "unexplained existing lock" case acquireProductionUrlMapLock() above
// refuses to paper over.
export function releaseProductionUrlMapLock(lockPath = PRODUCTION_IMAGE_URL_MAP_LOCK_PATH) {
  try {
    fs.unlinkSync(lockPath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

// Throws if `mapPath` already contains a mapping file whose own `source` is
// missing, unrecognized, or different from `source` -- "unknown provenance"
// (a legacy file predating this field, or a hand-edited/malformed one) is
// refused exactly like "known, different provenance", never silently
// trusted or overwritten. Never deletes, moves, or modifies the existing
// file itself; only reports and refuses. No entry point exists to override
// this check (no --force flag) -- an operator who needs to proceed must
// resolve the conflict by hand first.
export function assertCompatibleExistingProductionUrlMap(source, mapPath = PRODUCTION_IMAGE_URL_MAP_PATH) {
  if (!fs.existsSync(mapPath)) return;
  let existing;
  try {
    existing = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  } catch {
    throw new Error(
      `Refusing to proceed: an existing production URL mapping file at ${mapPath} is not valid JSON. Investigate and resolve it manually before retrying -- it has not been modified.`
    );
  }
  const existingSource = existing && typeof existing === 'object' ? existing.source : undefined;
  if (!existingSource || !KNOWN_PRODUCTION_URL_MAP_SOURCES.has(existingSource)) {
    throw new Error(
      `Refusing to proceed: an existing production URL mapping file at ${mapPath} has an unknown or missing "source" (a legacy or hand-edited file whose provenance cannot be confirmed). Investigate and resolve it manually before retrying -- it has not been modified.`
    );
  }
  if (existingSource !== source) {
    throw new Error(
      `Refusing to proceed: an existing production URL mapping file at ${mapPath} was generated by a different method ("${existingSource}"), not this one ("${source}"). Investigate and resolve the conflict manually before retrying -- it has not been modified.`
    );
  }
}

// Atomic same-directory replace: writes to a temp file in the same
// directory, then renames it over `mapPath` -- rename is a single
// filesystem operation, so a concurrent reader never observes a
// partially-written file, and a crash between the write and the rename
// leaves the ORIGINAL file at `mapPath` completely untouched (the temp
// file is simply orphaned, never the thing readers look at). Always
// stamps the written payload with `source`/`status: 'verified'`/
// `generatedAt` -- only ever called by a caller that has already confirmed
// every row is independently verified (see BLOG-MIG-05).
export function writeProductionUrlMapAtomic(rows, { source, mapPath = PRODUCTION_IMAGE_URL_MAP_PATH } = {}) {
  const payload = { source, status: 'verified', generatedAt: new Date().toISOString(), rows };
  const serialized = JSON.stringify(payload, null, 2);
  const dir = path.dirname(mapPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.${path.basename(mapPath)}.tmp-${process.pid}-${Date.now()}`);
  fs.writeFileSync(tmpPath, serialized);
  fs.renameSync(tmpPath, mapPath);
}
