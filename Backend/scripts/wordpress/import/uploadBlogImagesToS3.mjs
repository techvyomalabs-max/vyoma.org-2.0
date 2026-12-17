// Task 7F.8A — a narrowly-scoped, ONE-TIME script to upload the 8 Google-
// hosted blog images (identified in Task 7F.6's audit; the only non-
// already-safe-host inline images across the 19 real WordPress posts) to
// S3, and -- ONLY once every one of them is both uploaded AND
// independently read back and byte-for-byte verified -- generate
// Backend/.local-media/blog-image-production-urls.json in the exact shape
// Task 7F.7's loadProductionImageUrlMap()/buildProductionImageUrlMap()
// already expect and batch1-import.mjs already knows how to consume.
//
// Explicitly OUT of scope for this script: the ~54 already-safe-host
// (vyoma.org) inline images, any featured image, MongoDB, MediaModel, the
// admin media API, and any S3 object outside the media/blog/<slug>/
// key prefix this script owns exclusively (see OBJECT_KEY_RE below) --
// nothing here ever touches a key outside that namespace, so it can never
// collide with, or overwrite, an object created by the interactive admin
// upload flow (media.admin.controller.js), which always uses
// s3.adapter.js's own buildStorageKey() -- a DIFFERENT, randomized,
// non-nested key shape (media/<timestamp>-<hex><ext>) that can never
// produce a path under media/blog/.
//
// Reuses, UNMODIFIED: s3.adapter.js's deleteObject()/isS3Configured() for
// every delete/configuration check, and fileSignature.js's
// matchesDeclaredFileType() for the same magic-byte check the admin
// upload API itself relies on. Two capabilities the existing adapter does
// not expose -- a read-back (GetObject) and a conditional, race-proof
// write (PutObject with IfNoneMatch: '*', added in Task 7F.8C -- see the
// "Task 7F.8C hardening" comment above) -- are added narrowly, here only,
// in createRealS3Ops() below, strictly for this script's own atomic
// upload-then-verify flow; s3.adapter.js's own uploadObject() (used by the
// unrelated admin media upload workflow, which writes unique, randomly
// generated keys and has no analogous overwrite-race concern) is left
// completely untouched by this script, both still and as of Task 7F.8C.
//
// Modes:
//   node uploadBlogImagesToS3.mjs                 -> dry-run (default):
//                                                     makes ZERO network
//                                                     requests and writes
//                                                     NO file (not even
//                                                     the local run-state
//                                                     file) -- only reads
//                                                     the manifest and the
//                                                     8 local images, and
//                                                     prints the plan.
//   node uploadBlogImagesToS3.mjs --commit        -> performs the real
//                                                     uploads (requires
//                                                     AWS_REGION/
//                                                     AWS_S3_BUCKET/
//                                                     AWS_ACCESS_KEY_ID/
//                                                     AWS_SECRET_ACCESS_KEY
//                                                     to already be
//                                                     configured -- see
//                                                     isS3Configured()).
//                                                     Only writes
//                                                     blog-image-
//                                                     production-urls.json
//                                                     if ALL 8 images end
//                                                     THIS run's live,
//                                                     freshly-checked
//                                                     result as uploaded-
//                                                     and-verified or
//                                                     already-present-and-
//                                                     verified (never on
//                                                     trust in a prior
//                                                     run's recorded state
//                                                     alone) -- see the
//                                                     "never a partial/
//                                                     misleading mapping"
//                                                     gate in main().
//   node uploadBlogImagesToS3.mjs --commit
//        --cleanup-failed                         -> BLOG-MIG-03: this flag
//                                                     is currently DISABLED
//                                                     (rejected immediately,
//                                                     before any network
//                                                     operation). It
//                                                     previously deleted any
//                                                     object whose PUT
//                                                     succeeded but whose
//                                                     read-back verification
//                                                     failed; that delete
//                                                     could not be made
//                                                     atomic against a
//                                                     concurrent overwrite
//                                                     without confirmed S3
//                                                     object versioning,
//                                                     which is not
//                                                     guaranteed here. An
//                                                     orphaned object must,
//                                                     for now, be removed
//                                                     manually after
//                                                     independent
//                                                     confirmation.
//
// Overwrite protection / anti-staleness: EVERY commit run, for EVERY
// planned item, always makes a live, authenticated S3 read of that exact
// key BEFORE ever considering a write -- the local run-state file below is
// never, by itself, sufficient grounds to skip an upload. If that read
// finds nothing, the upload proceeds normally. If it finds an object whose
// content matches the local file exactly, no PUT is issued (it is already
// correct) but it is still re-verified live. If it finds an object whose
// content DIFFERS from the local file, this script refuses to proceed for
// that item -- PutObject is never even called -- rather than silently
// overwriting whatever is actually there. This is what makes it impossible
// for a stale or since-changed/deleted local state record to cause a later
// run to trust an S3 object it never actually re-checked, and impossible
// for this script to blindly overwrite a pre-existing, unrelated object
// that happens to already occupy one of its deterministic keys.
//
// Task 7F.8C hardening -- closing the preflight-to-upload race: the
// live preflight read above only proves the key was absent AT THE MOMENT
// OF THAT READ. Nothing stops another process (a second, accidentally
// concurrent invocation of this same script; anything else) from writing
// to that exact key in the window between the preflight read returning and
// the subsequent PutObject call. To close this window atomically on S3's
// own side rather than relying on any client-side timing, every PutObject
// this script issues (see createRealS3Ops().putObject() below) sets the
// conditional-write header `IfNoneMatch: '*'`, which tells S3 to reject the
// write with a 412 Precondition Failed if an object already exists at that
// key, and to reply 409 ConditionalRequestConflict (safe to retry -- see
// withRetries()) if a conflicting write was racing it. A 412 is never
// retried blindly: instead the key is read back live and compared against
// the local file -- identical content means a concurrent run of this exact
// upload already won the race harmlessly (treated as already-present, and
// still carried through every verification gate below); different content
// means a genuine conflict, and this script refuses to proceed for that
// item, exactly as the plain preflight-conflict case above already does.
// Since our own PUT was rejected in either sub-case, putSucceeded is always
// false here too, so rollbackFailedUploads() -- which only ever deletes
// putSucceeded:true items -- can never delete an object this script did not
// itself just write (see that function's own comment for the full
// invariant). No new IAM permission is required: IfNoneMatch is a request
// header on the existing s3:PutObject action, not a separate permission,
// and conditional writes work on any standard S3 bucket with no special
// bucket-level configuration needed to USE them (AWS additionally lets a
// bucket OWNER optionally require them via bucket policy, which is an
// unrelated, opt-in enforcement feature this script neither needs nor
// assumes).
//
// Local run-state file (Backend/.local-media/blog-image-upload-state.json,
// gitignored -- .local-media/, same as the manifest and production URL
// map): kept purely as a durable audit record of each key's last known
// outcome -- it is written after every commit run, but never trusted on
// its own to decide whether to skip a live check.
//
// Public-retrievability gate: before any URL is trusted enough to end a
// run as 'uploaded-and-verified'/'already-present-and-verified', this
// script performs a genuine, UNAUTHENTICATED HTTPS GET of that exact URL
// (see verifyPubliclyRetrievable()) and confirms the bytes it returns
// match the local file byte-for-byte. An authenticated S3 GetObject only
// proves this script's own AWS credentials can read an object back -- it
// proves nothing about whether an anonymous site visitor (the real
// audience for a URL embedded in a public blog post body) can. A bucket
// that is not actually configured for public read access on the
// media/blog/* prefix is therefore caught here, loudly, never silently
// recorded into blog-image-production-urls.json as if it were fine.
//
// ---------------------------------------------------------------------------
// AWS prerequisites (infrastructure, NOT created or modified by this script
// or this task -- documented here for the operator who will provision
// them before a real --commit run; see Task 7F.6's audit for the fuller
// comparison of hosting options):
//
//   - An S3 bucket (any region), with AWS_REGION/AWS_S3_BUCKET set to it.
//   - An IAM principal (user or role) with AWS_ACCESS_KEY_ID/
//     AWS_SECRET_ACCESS_KEY configured for this script's own execution
//     environment, scoped to LEAST PRIVILEGE:
//       - s3:PutObject   on arn:aws:s3:::<bucket>/media/blog/*   (uploads)
//       - s3:GetObject   on arn:aws:s3:::<bucket>/media/blog/*   (the
//                        upload-then-verify read-back this script adds)
//       - s3:DeleteObject on arn:aws:s3:::<bucket>/media/blog/*  (only
//                        needed if --cleanup-failed is ever used)
//     No s3:PutBucketPolicy, s3:PutObjectAcl, s3:*Tagging, or any
//     bucket-level/account-level permission is required. This script
//     never needs, and must never be granted, public-WRITE access of any
//     kind -- s3:PutObject with the principal's own credentials is
//     sufficient; a public-write bucket policy would let anyone on the
//     internet overwrite these objects and must never be used.
//   - Public READ access to the uploaded objects, since
//     s3.adapter.js's uploadObject() returns a plain
//     https://<bucket>.s3.<region>.amazonaws.com/<key> URL with no
//     signing -- i.e. the URL this script will persist into
//     blog-image-production-urls.json, and from there into a public
//     BlogPost body, must be reachable by anonymous site visitors. This
//     is ordinarily done at the BUCKET level (a bucket policy granting
//     s3:GetObject to principal "*", scoped to the media/blog/* prefix --
//     or, for the whole bucket, if it is dedicated to already-public
//     media and nothing else), NOT by granting any individual IAM
//     principal public-read -- public read is a resource (bucket) policy
//     decision, never an IAM credential's own permission. "Block Public
//     Access" at the bucket or account level must be configured to allow
//     this one, intentional, read-only public policy -- not disabled
//     wholesale.
//   - BLOG-MIG-01: this migration targets a PRIVATE bucket served only via
//     CloudFront (AWS_S3_PUBLIC_URL) -- a direct S3 URL is never publicly
//     reachable here. A --commit run also requires
//     BLOG_IMAGE_S3_EXPECTED_CDN_ORIGIN to be set to the exact,
//     operator-approved CloudFront origin (e.g.
//     https://<your-distribution>.cloudfront.net); see
//     assertApprovedCdnOrigin() below. Public GetObject on the bucket
//     itself must therefore be left OFF ("Block Public Access" kept on);
//     only CloudFront's own origin access needs read permission.
// ---------------------------------------------------------------------------

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';

import { env, isS3Configured, mediaPublicOrigin } from '../../../src/config/env.js';
import { deleteObject, publicUrlForKey } from '../../../src/modules/media/s3.adapter.js';
import { matchesDeclaredFileType } from '../../../src/modules/media/fileSignature.js';
import {
  loadBlogImageManifest,
  isAlreadySafeImageHost,
  resolveWithinBlogMediaDir,
  isSafeProductionImageUrl,
  PRODUCTION_IMAGE_URL_MAP_PATH,
  assertCompatibleExistingProductionUrlMap,
  acquireProductionUrlMapLock,
  releaseProductionUrlMapLock,
  writeProductionUrlMapAtomic,
} from './blogImageManifest.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const UPLOAD_STATE_PATH = path.resolve(__dirname, '../../../.local-media/blog-image-upload-state.json');
// BLOG-MIG-08: consolidated onto the one shared path constant
// (blogImageManifest.js) rather than an independently-declared literal, so
// this and seedBlogInlineImages.mjs's own value can never drift apart --
// still exported under this script's own established name for backward
// compatibility with existing imports (e.g. uploadBlogImagesToS3.test.js).
export const PRODUCTION_URL_MAP_OUTPUT_PATH = PRODUCTION_IMAGE_URL_MAP_PATH;

// BLOG-MIG-01 — this migration targets a private S3 bucket served only via
// CloudFront; a direct S3 URL would never actually be publicly reachable.
// Rather than hardcode the operator-approved CloudFront origin (environment-
// specific infrastructure) into this script, it is read from this dedicated
// env var at --commit time and compared, exactly, against the ALREADY-
// configured CDN origin (env.js's AWS_S3_PUBLIC_URL / mediaPublicOrigin()) --
// e.g. set BLOG_IMAGE_S3_EXPECTED_CDN_ORIGIN=https://<your-distribution>.cloudfront.net.
// Both missing and mismatched fail closed, before any S3 call is made.
export const EXPECTED_CDN_ORIGIN_ENV_VAR = 'BLOG_IMAGE_S3_EXPECTED_CDN_ORIGIN';

export function assertApprovedCdnOrigin(configuredOrigin, envObject = process.env) {
  const expected = envObject[EXPECTED_CDN_ORIGIN_ENV_VAR];
  if (!expected) {
    throw new Error(
      `Refusing to proceed: set ${EXPECTED_CDN_ORIGIN_ENV_VAR} to the operator-approved CloudFront origin for this migration before any --commit run.`
    );
  }
  if (!configuredOrigin) {
    throw new Error(
      'Refusing to proceed: AWS_S3_PUBLIC_URL (the CloudFront origin) is not configured. This migration targets a private S3 bucket and must never fall back to a direct S3 URL.'
    );
  }
  if (configuredOrigin !== expected) {
    throw new Error(`Refusing to proceed: the configured CDN origin ("${configuredOrigin}") does not match the operator-approved origin ("${expected}").`);
  }
}

// The exclusive key namespace this script ever reads or writes in S3 --
// deliberately distinct from s3.adapter.js's own buildStorageKey()
// convention (media/<timestamp>-<hex><ext>, flat, randomized) so the two
// can never collide, and narrow enough that a bug here could never produce
// a key outside media/blog/<slug>/inline-<n>.png.
const OBJECT_KEY_RE = /^media\/blog\/[a-z0-9-]+\/inline-[1-9][0-9]*\.png$/;

// ---------------------------------------------------------------------------
// Pure helpers (no I/O)
// ---------------------------------------------------------------------------

export function buildBlogImageKey(postSlug, index) {
  return `media/blog/${postSlug}/inline-${index}.png`;
}

export function assertSafeObjectKey(key) {
  if (!OBJECT_KEY_RE.test(key)) {
    throw new Error(
      `Refusing to use an S3 object key outside this script's exclusive media/blog/<slug>/inline-<n>.png namespace: "${key}"`
    );
  }
}

export function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// Selects exactly the manifest's non-already-safe-host inline rows (the 8
// Google-hosted images, today) and assigns each a deterministic,
// per-postSlug sequential (1-based) index and object key. Every key is
// validated against OBJECT_KEY_RE before being added to the plan, and a
// (belt-and-suspenders) duplicate-key check guards against ever planning
// two uploads to the same key in one run -- unreachable under the current
// one-postSlug-counter design, but kept as an explicit invariant rather
// than an assumption.
export function planUploads(manifest) {
  const rows = (manifest?.rows || []).filter((r) => r.type === 'inline' && !isAlreadySafeImageHost(r.originalUrl));
  const perSlugCounter = new Map();
  const plan = [];
  const seenKeys = new Set();

  for (const row of rows) {
    const n = (perSlugCounter.get(row.postSlug) || 0) + 1;
    perSlugCounter.set(row.postSlug, n);
    const key = buildBlogImageKey(row.postSlug, n);

    assertSafeObjectKey(key);
    if (seenKeys.has(key)) {
      throw new Error(`Refusing to plan a duplicate upload key within the same run: "${key}"`);
    }
    seenKeys.add(key);

    plan.push({ postSlug: row.postSlug, originalUrl: row.originalUrl, localFilename: row.localFilename, key });
  }
  return plan;
}

// ---------------------------------------------------------------------------
// Local file loading / validation (no network)
// ---------------------------------------------------------------------------

export function loadAndValidateLocalImage(item) {
  const resolved = resolveWithinBlogMediaDir(item.localFilename);
  if (!resolved) {
    return { ok: false, error: `Unsafe local filename, refusing to read: ${item.localFilename}` };
  }
  if (!fs.existsSync(resolved)) {
    return { ok: false, error: `Local file missing: ${item.localFilename}` };
  }
  const buffer = fs.readFileSync(resolved);
  if (!buffer.length) {
    return { ok: false, error: `Local file is empty: ${item.localFilename}` };
  }
  if (!matchesDeclaredFileType('image/png', buffer)) {
    return { ok: false, error: `Local file does not have a valid PNG signature: ${item.localFilename}` };
  }
  return { ok: true, buffer, sha256: sha256Hex(buffer) };
}

// ---------------------------------------------------------------------------
// Run-state persistence (gitignored, same .local-media/ convention as the
// manifest and the production URL map this script eventually produces)
// ---------------------------------------------------------------------------

export function loadUploadState() {
  if (!fs.existsSync(UPLOAD_STATE_PATH)) return {};
  const raw = fs.readFileSync(UPLOAD_STATE_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Upload state file at ${UPLOAD_STATE_PATH} is malformed: expected a plain object keyed by S3 object key.`);
  }
  return parsed;
}

export function saveUploadState(state) {
  fs.mkdirSync(path.dirname(UPLOAD_STATE_PATH), { recursive: true });
  fs.writeFileSync(UPLOAD_STATE_PATH, JSON.stringify(state, null, 2));
}

// ---------------------------------------------------------------------------
// Retry helper -- exponential backoff, `sleep` injectable so tests never
// actually wait through real delays.
// ---------------------------------------------------------------------------

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetries(fn, { maxAttempts = 3, baseDelayMs = 200, sleep = defaultSleep } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        // eslint-disable-next-line no-await-in-loop
        await sleep(baseDelayMs * 2 ** (attempt - 1));
      }
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// S3 operations -- a deliberately narrow interface (isConfigured/putObject/
// getObject/deleteObject) this script depends on, never the SDK directly,
// so tests can inject a fully synthetic implementation and never construct
// a real S3Client. The REAL implementation reuses uploadObject()/
// deleteObject()/isS3Configured() from the existing, UNMODIFIED S3 adapter
// for every write; the one capability that adapter does not expose for its
// own (admin-upload) use case -- a read-back -- is added here, narrowly,
// using the same lazy-client-on-first-use pattern as s3.adapter.js itself.
// ---------------------------------------------------------------------------

export function createRealS3Ops() {
  let client = null;
  function getClient() {
    if (!isS3Configured()) return null;
    if (!client) {
      client = new S3Client({ region: env.s3.region, credentials: { accessKeyId: env.s3.accessKeyId, secretAccessKey: env.s3.secretAccessKey } });
    }
    return client;
  }

  return {
    isConfigured: () => isS3Configured(),
    // Deliberately does NOT delegate to s3.adapter.js's uploadObject() --
    // see the "Task 7F.8C hardening" header comment above. Issues the PUT
    // with `IfNoneMatch: '*'` so S3 itself atomically rejects the write
    // (412) if an object already exists at this key, closing the race
    // window between runUploadPlan()'s preflight read and this call. A 412
    // is a stable, meaningful outcome (not a transient failure) and is
    // returned as `{ conditionalConflict: true }` rather than thrown, so it
    // is never blindly retried by withRetries() -- the caller re-checks the
    // key live and decides. A 409 ConditionalRequestConflict (a genuinely
    // racing concurrent write, per AWS's own documented guidance for this
    // header) is deliberately left to propagate and be retried normally by
    // withRetries(), same as any other transient failure.
    async putObject({ key, buffer, mimeType }) {
      const s3 = getClient();
      if (!s3) return null;
      try {
        await s3.send(
          new PutObjectCommand({ Bucket: env.s3.bucket, Key: key, Body: buffer, ContentType: mimeType, IfNoneMatch: '*' })
        );
        // BLOG-MIG-01: the CDN-aware helper (CloudFront when configured,
        // direct S3 only as its own fallback) -- never a hardcoded direct-S3
        // template of this script's own. main()'s assertApprovedCdnOrigin()
        // gate already guarantees a CloudFront origin is configured before
        // any commit run reaches this far.
        return { url: publicUrlForKey(key) };
      } catch (err) {
        if (err.name === 'PreconditionFailed' || err.$metadata?.httpStatusCode === 412) {
          return { conditionalConflict: true };
        }
        throw err;
      }
    },
    // Returns { buffer, url } for an existing object, or null if the key
    // genuinely does not exist (NoSuchKey/404 -- the one failure mode that
    // must NEVER be retried or treated as a transient error, since it is
    // the expected, correct answer for "this key has never been uploaded
    // yet"). Any OTHER failure (network error, access denied, etc.)
    // propagates so withRetries()'s caller retries it, rather than this
    // function silently turning a real problem into a false "absent".
    async getObject({ key }) {
      const s3 = getClient();
      if (!s3) return null;
      try {
        const response = await s3.send(new GetObjectCommand({ Bucket: env.s3.bucket, Key: key }));
        const chunks = [];
        for await (const chunk of response.Body) chunks.push(chunk);
        // BLOG-MIG-01: same CDN-aware helper as putObject() above.
        return { buffer: Buffer.concat(chunks), url: publicUrlForKey(key) };
      } catch (err) {
        if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null;
        throw err;
      }
    },
    async deleteObject({ key }) {
      return deleteObject({ key });
    },
  };
}

// A GetObject read-back via the authenticated S3 client (above) only proves
// the bytes exist in the bucket and are readable BY THIS SCRIPT'S OWN
// credentials -- it says nothing about whether an anonymous site visitor
// (the actual audience for a URL embedded in a public blog post body) can
// retrieve it. This performs a genuine, unauthenticated HTTPS GET against
// the exact URL that would be recorded into blog-image-production-urls.json,
// so a bucket that is not actually publicly readable (e.g. "Block Public
// Access" left on, or no public-read bucket policy configured) is caught
// here, loudly, rather than only discovered later when a real site visitor
// gets an AccessDenied page. `fetchImpl` is injectable so tests never make
// a real HTTP request. Throws (never returns a boolean) so it composes
// directly with withRetries(), exactly like the upload/verify steps above.
export async function verifyPubliclyRetrievable(url, { fetchImpl = globalThis.fetch, expectedSha256 } = {}) {
  if (!isSafeProductionImageUrl(url)) {
    throw new Error(`Refusing to treat a non-https URL as publicly retrievable: ${url}`);
  }
  let response;
  try {
    response = await fetchImpl(url);
  } catch (err) {
    throw new Error(`Public (anonymous) fetch of the uploaded URL failed: ${err.message}`);
  }
  if (!response.ok) {
    throw new Error(`Public (anonymous) fetch of the uploaded URL returned HTTP ${response.status} -- it is not publicly retrievable yet.`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (expectedSha256 && sha256Hex(buffer) !== expectedSha256) {
    throw new Error('The publicly-fetched content does not match the uploaded file byte-for-byte.');
  }
}

// ---------------------------------------------------------------------------
// Core orchestration. `s3Ops`, `loadLocalImage`, and `fetchImpl` are all
// injectable so every behavior below (retries, partial failure, overwrite
// protection, duplicate-execution safety, rollback) is fully testable with
// zero filesystem/network dependency -- see uploadBlogImagesToS3.test.js.
// ---------------------------------------------------------------------------

export async function runUploadPlan(plan, { s3Ops, commit, state = {}, maxAttempts = 3, sleep, fetchImpl, loadLocalImage = loadAndValidateLocalImage } = {}) {
  const results = [];
  const nextState = { ...state };

  for (const item of plan) {
    assertSafeObjectKey(item.key); // redundant with planUploads() -- independent guard, never trust a key blindly here either

    const local = loadLocalImage(item);
    if (!local.ok) {
      results.push({ ...item, status: 'invalid-local-file', error: local.error });
      nextState[item.key] = { status: 'invalid-local-file', error: local.error };
      continue;
    }

    if (!commit) {
      results.push({ ...item, status: 'planned-dry-run', sha256: local.sha256 });
      continue;
    }

    // Overwrite-protection + anti-staleness preflight: this ALWAYS makes a
    // live S3 read before ever considering a PUT, on EVERY commit run --
    // the local state file (`state`/`nextState`) is never, by itself,
    // sufficient grounds to treat a key as already verified. This is what
    // guarantees that a stale or since-deleted/changed remote object can
    // never be trusted just because an old local record says "verified",
    // and what makes overwriting a pre-existing, unrelated object at this
    // exact deterministic key structurally impossible: if content differs,
    // this script refuses to proceed, full stop, before any PUT is issued.
    let preflight;
    try {
      // eslint-disable-next-line no-await-in-loop
      preflight = await withRetries(() => s3Ops.getObject({ key: item.key }), { maxAttempts, sleep });
    } catch (err) {
      results.push({ ...item, status: 'failed', stage: 'preflight-check', putSucceeded: false, error: err.message });
      nextState[item.key] = { status: 'failed', error: err.message };
      continue;
    }

    let uploadResult;
    if (preflight) {
      const remoteSha = sha256Hex(preflight.buffer);
      if (remoteSha !== local.sha256) {
        // An object already exists at this exact key with DIFFERENT
        // content than the local file -- refuse to overwrite it,
        // unconditionally. putObject is never even called in this branch.
        results.push({
          ...item,
          status: 'failed',
          stage: 'conflict',
          putSucceeded: false,
          error: `An object already exists at "${item.key}" with different content than the local file -- refusing to overwrite it.`,
        });
        nextState[item.key] = { status: 'failed', error: 'conflict: existing remote object content differs from the local file' };
        continue;
      }
      // Content matches exactly -- already correctly present (e.g. a
      // prior successful run, confirmed live rather than merely assumed
      // from local state). No PUT is issued; this still goes through the
      // SAME public-retrievability check below before being trusted.
      uploadResult = { url: preflight.url, alreadyPresent: true };
    } else {
      // Genuinely absent at preflight time -- attempt the upload. The PUT
      // itself is conditional (IfNoneMatch: '*', see createRealS3Ops()), so
      // even if another process wins a race and writes this exact key in
      // the window between the preflight read above and this call, S3
      // itself (not client-side timing) is what rejects the write.
      try {
        // eslint-disable-next-line no-await-in-loop
        uploadResult = await withRetries(() => s3Ops.putObject({ key: item.key, buffer: local.buffer, mimeType: 'image/png' }), { maxAttempts, sleep });

        if (uploadResult && uploadResult.conditionalConflict) {
          // Our PUT was atomically rejected by S3 because something now
          // occupies this key -- putSucceeded stays false (nothing was
          // written by us), so rollbackFailedUploads() can never delete
          // whatever is actually there. Re-check live, exactly like the
          // plain preflight-conflict branch above, rather than assuming
          // either outcome.
          // eslint-disable-next-line no-await-in-loop
          const recheck = await withRetries(() => s3Ops.getObject({ key: item.key }), { maxAttempts, sleep });
          if (recheck && sha256Hex(recheck.buffer) === local.sha256) {
            // Whoever won the race wrote the exact same content (e.g. a
            // second, accidentally concurrent invocation of this script) --
            // no actual overwrite occurred; still carried through the same
            // verification gates below before being trusted.
            uploadResult = { url: recheck.url, alreadyPresent: true };
          } else {
            results.push({
              ...item,
              status: 'failed',
              stage: 'conflict',
              putSucceeded: false,
              error: `Another process created "${item.key}" between the preflight check and upload (conditional write rejected), and its content ${recheck ? 'differs from' : 'is missing despite the rejection, for'} the local file -- refusing to overwrite it.`,
            });
            nextState[item.key] = { status: 'failed', error: 'conditional-write-conflict: object created by another process between preflight and upload' };
            continue;
          }
        } else if (!uploadResult || !uploadResult.url) {
          throw new Error('Upload did not return a URL (S3 not configured?)');
        } else if (!isSafeProductionImageUrl(uploadResult.url)) {
          throw new Error(`Upload returned an unsafe (non-https) URL, refusing to trust it: ${uploadResult.url}`);
        }
      } catch (err) {
        results.push({ ...item, status: 'failed', stage: 'upload', putSucceeded: false, error: err.message });
        nextState[item.key] = { status: 'failed', error: err.message };
        continue;
      }

      try {
        // eslint-disable-next-line no-await-in-loop
        const verifyResult = await withRetries(() => s3Ops.getObject({ key: item.key }), { maxAttempts, sleep });
        if (!verifyResult || sha256Hex(verifyResult.buffer) !== local.sha256) {
          throw new Error('Post-upload verification failed: the object read back from S3 does not match the local file byte-for-byte.');
        }
      } catch (err) {
        // BLOG-MIG-02: putSucceeded must reflect whether THIS run's own PUT
        // actually executed -- NOT whether uploadResult carries a URL at
        // all. By this point uploadResult may already be the "a racing
        // process wrote identical content, treated as already-present"
        // outcome (see the conditionalConflict branch above), in which case
        // this run's own PUT never landed (it was rejected), and
        // rollbackFailedUploads() must never be able to treat that
        // pre-existing object as eligible for deletion.
        results.push({
          ...item,
          status: 'failed',
          stage: 'verify',
          putSucceeded: !uploadResult.alreadyPresent,
          url: uploadResult.url,
          sha256: local.sha256,
          error: err.message,
        });
        nextState[item.key] = { status: 'failed', error: err.message, url: uploadResult.url };
        continue;
      }
    }

    // Final gate, common to BOTH the "freshly uploaded" and "already
    // present" paths: the URL this script is about to record must be
    // confirmed anonymously, publicly retrievable -- an authenticated
    // GetObject success above only proves this script's own credentials
    // can read it back, never that a real site visitor can.
    try {
      // eslint-disable-next-line no-await-in-loop
      await withRetries(() => verifyPubliclyRetrievable(uploadResult.url, { fetchImpl, expectedSha256: local.sha256 }), { maxAttempts, sleep });
    } catch (err) {
      // BLOG-MIG-02: same fix as the verify-stage catch above -- an
      // already-present object (this run's own PUT never actually landed)
      // must never be reported as putSucceeded:true just because its
      // public-retrieval check happened to fail on this run.
      results.push({
        ...item,
        status: 'failed',
        stage: 'public-retrieval',
        putSucceeded: !uploadResult.alreadyPresent,
        url: uploadResult.url,
        sha256: local.sha256,
        error: err.message,
      });
      nextState[item.key] = { status: 'failed', error: err.message, url: uploadResult.url };
      continue;
    }

    const finalStatus = uploadResult.alreadyPresent ? 'already-present-and-verified' : 'uploaded-and-verified';
    results.push({ ...item, status: finalStatus, url: uploadResult.url, sha256: local.sha256 });
    nextState[item.key] = { status: finalStatus, url: uploadResult.url, sha256: local.sha256, uploadedAt: new Date().toISOString() };
  }

  return { results, nextState };
}

// Only ever meaningful to call once every item in `results` resolves to
// 'uploaded-and-verified' or 'already-present-and-verified' -- main()
// enforces that gate immediately before calling this; this function itself
// does not re-check it, so it must never be called directly on an
// unfiltered, possibly-partial result set.
export function buildProductionUrlRows(results) {
  return results.map((r) => ({ postSlug: r.postSlug, originalUrl: r.originalUrl, productionUrl: r.url }));
}

// BLOG-MIG-03 — automatic destructive cleanup is permanently disabled,
// INSIDE this function itself, until a verified-safe atomic deletion
// mechanism exists (e.g. confirmed S3 object versioning, letting a delete
// be scoped to the exact version just read -- this codebase has no
// confirmation that versioning is enabled, and must never assume it is).
// This function is kept, and still performs its live re-check diagnostics
// (did THIS run's own PUT ever land? does the object currently there still
// match what was uploaded?), because that information remains useful to an
// operator deciding what to do manually -- but it is now structurally
// incapable of calling s3Ops.deleteObject() under any circumstance,
// regardless of `commit`, and regardless of whether a caller reaches this
// function directly (bypassing main()'s own --cleanup-failed rejection) or
// through the CLI. The previous design's own gap -- a plain read-then-
// delete with no atomicity between the two -- is exactly what this
// disables, rather than attempting a partial fix this codebase cannot
// actually guarantee is safe.
export async function rollbackFailedUploads(results, { s3Ops, commit }) {
  const rolledBack = [];
  for (const r of results) {
    if (r.status !== 'failed' || !r.putSucceeded) continue;
    if (!commit) {
      rolledBack.push({ key: r.key, status: 'would-delete-dry-run' });
      continue;
    }

    let current;
    try {
      // eslint-disable-next-line no-await-in-loop
      current = await s3Ops.getObject({ key: r.key });
    } catch (err) {
      rolledBack.push({ key: r.key, status: 'delete-skipped-recheck-failed', error: err.message });
      continue;
    }
    if (!r.sha256 || !current || sha256Hex(current.buffer) !== r.sha256) {
      rolledBack.push({ key: r.key, status: 'delete-skipped-content-changed' });
      continue;
    }

    // Content is confirmed live and unchanged since this script's own
    // upload -- it WOULD be eligible for deletion under the old design, but
    // automatic deletion is disabled (see this function's own header
    // comment). s3Ops.deleteObject() is never called here.
    rolledBack.push({ key: r.key, status: 'delete-disabled-content-confirmed' });
  }
  return rolledBack;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const commit = process.argv.includes('--commit');
  const cleanupFailed = process.argv.includes('--cleanup-failed');

  // BLOG-MIG-03: rejected FIRST, before anything else (even the manifest
  // load) -- --cleanup-failed is permanently disabled pending a
  // verified-safe atomic deletion mechanism. See rollbackFailedUploads()'s
  // own header comment for why.
  if (cleanupFailed) {
    console.error(
      '\nABORT: --cleanup-failed is currently disabled. Automatic destructive cleanup requires a verified-safe atomic deletion ' +
        'mechanism (e.g. confirmed S3 object versioning) that this codebase does not assume or guarantee. If an orphaned, ' +
        'unverified object genuinely needs removing, do so manually via the AWS console/CLI after independently confirming its ' +
        'content and origin.'
    );
    process.exitCode = 1;
    return;
  }

  console.log('='.repeat(72));
  console.log(`Blog image S3 upload — mode: ${commit ? 'COMMIT (will upload to S3)' : 'DRY-RUN (no network requests, no files written)'}`);
  console.log('='.repeat(72));

  const manifest = loadBlogImageManifest();
  if (!manifest) {
    console.error('\nABORT: Backend/.local-media/blog-image-manifest.json is absent.');
    process.exitCode = 1;
    return;
  }

  let plan;
  try {
    plan = planUploads(manifest);
  } catch (err) {
    console.error('\nABORT:', err.message);
    process.exitCode = 1;
    return;
  }

  console.log(`\n[plan] ${plan.length} upload(s) planned:`);
  for (const item of plan) console.log(`   - ${item.key}  (from "${item.postSlug}")`);

  if (plan.length !== 8) {
    console.error(`\nABORT: expected exactly 8 planned uploads (the known Google-hosted images), found ${plan.length}. Investigate before proceeding.`);
    process.exitCode = 1;
    return;
  }

  let state = {};
  try {
    state = loadUploadState();
  } catch (err) {
    console.error('\nABORT: the upload state file exists but is malformed:', err.message);
    process.exitCode = 1;
    return;
  }

  if (commit && !isS3Configured()) {
    console.error('\nABORT: --commit requires AWS_REGION/AWS_S3_BUCKET/AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY to already be configured.');
    process.exitCode = 1;
    return;
  }

  // BLOG-MIG-01: fail closed, before any network operation, if the
  // operator-approved CloudFront origin isn't both configured and matching.
  if (commit) {
    try {
      assertApprovedCdnOrigin(mediaPublicOrigin(), process.env);
    } catch (err) {
      console.error('\nABORT:', err.message);
      process.exitCode = 1;
      return;
    }
  }

  // BLOG-MIG-07/08: reject a conflicting/malformed/unknown-provenance
  // mapping file, and acquire the shared cross-method lock, BEFORE any S3
  // operation -- never after.
  if (commit) {
    try {
      assertCompatibleExistingProductionUrlMap('uploadBlogImagesToS3');
      acquireProductionUrlMapLock();
    } catch (err) {
      console.error('\nABORT:', err.message);
      process.exitCode = 1;
      return;
    }
  }

  try {
    const s3Ops = createRealS3Ops();
    const { results, nextState } = await runUploadPlan(plan, { s3Ops, commit, state });

    console.log('\n--- Results ---');
    for (const r of results) console.log(`   - ${r.key}: ${r.status}${r.error ? ` (${r.error})` : ''}`);

    if (!commit) {
      // BLOG-MIG-06: a dry-run must not report success (exit 0) when any
      // local image actually failed validation.
      const anyInvalidLocal = results.some((r) => r.status === 'invalid-local-file');
      console.log('\n--- DRY-RUN complete: no network requests were made, no file was written. ---');
      if (anyInvalidLocal) {
        console.error('\nABORT: one or more local images failed validation -- see "invalid-local-file" entries above.');
        process.exitCode = 1;
      } else {
        console.log('Re-run with --commit to perform the real uploads (requires AWS_* env vars).');
      }
      return;
    }

    saveUploadState(nextState);
    console.log(`\n[done] Upload state saved to ${UPLOAD_STATE_PATH}`);

    const allOk = results.every((r) => r.status === 'uploaded-and-verified' || r.status === 'already-present-and-verified');
    if (!allOk) {
      console.error(
        '\nABORT: not every image is uploaded-and-verified yet — refusing to write blog-image-production-urls.json. ' +
          'This is the "never write a partial/misleading mapping" guarantee. Investigate the failure(s) above, then re-run ' +
          '(already-verified images from this run are skipped automatically next time).'
      );
      process.exitCode = 1;
      return;
    }

    const rows = buildProductionUrlRows(results);
    writeProductionUrlMapAtomic(rows, { source: 'uploadBlogImagesToS3' });
    console.log(`\n[done] Wrote ${rows.length} verified production URL mapping(s) to ${PRODUCTION_URL_MAP_OUTPUT_PATH}`);
    console.log('--- COMMIT complete. ---');
  } finally {
    if (commit) releaseProductionUrlMapLock();
  }
}

// Same import-guard convention as every other script in this directory
// (batch1-import.mjs, panchatantra-redirect-migration.mjs): main() only
// runs on direct CLI invocation, never as a side effect of importing this
// module -- this is what makes every exported function above safe for a
// test file to import and exercise directly, with no accidental network
// call or file write.
const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('\nFATAL:', err.message);
    process.exitCode = 1;
  });
}
