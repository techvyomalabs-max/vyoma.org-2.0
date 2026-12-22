// Media Migration Stage 7 Priority 2 — one-time, idempotent seeding script
// for the 8 original WordPress Blog inline images with no production-safe
// host available (see blogInlineImageSeedLogic.mjs's own header comment
// for the full, pinned, integrity-verified inventory).
//
// Scope: ONLY ever inserts into the new, independent BlogInlineImage
// collection — never reads, validates, or writes ContentModel,
// BlogPostModel, BlogCategoryModel, or any other collection. Never touches
// WordPress (read-only, per standing project rule) and never touches
// AWS/S3.
//
// Idempotent by construction: each image is upserted keyed by its own
// originalUrl (the same unique-index-backed upsert pattern
// batch1-import.mjs's upsertBlogPosts already uses for BlogPost, by slug)
// — a rerun against an already-seeded image is a safe no-op, never a
// duplicate, enforced both by the model's own unique index on originalUrl
// and by this script's own upsert logic.
//
// Modes:
//   node seedBlogInlineImages.mjs            -> dry-run (default): validates
//                                                the 8 local files against
//                                                their pinned inventory,
//                                                reports what would be
//                                                inserted, writes nothing.
//   node seedBlogInlineImages.mjs --commit   -> performs the real inserts,
//                                                only after the same
//                                                validation passes, then
//                                                writes the production URL
//                                                mapping file automatically.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { disconnectDb } from '../../../src/config/db.js';
import { env } from '../../../src/config/env.js';
import { connectToMigrationDbWithExactTarget } from './migrationDb.mjs';
import { BlogInlineImageModel } from '../../../src/modules/blog/blogInlineImage.model.js';
import {
  BLOG_INLINE_IMAGE_INVENTORY,
  loadAndValidateInventory,
  buildProductionUrlMapRows,
  assertApprovedBackendPublicUrl,
  verifyExistingRecordMatches,
} from './blogInlineImageSeedLogic.mjs';
import {
  PRODUCTION_IMAGE_URL_MAP_PATH,
  assertCompatibleExistingProductionUrlMap,
  acquireProductionUrlMapLock,
  releaseProductionUrlMapLock,
  writeProductionUrlMapAtomic,
} from './blogImageManifest.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BLOG_MEDIA_DIR = path.resolve(__dirname, '../../../.local-media/blog');
// BLOG-MIG-08: consolidated onto the one shared path constant
// (blogImageManifest.js) rather than an independently-declared literal, so
// this and uploadBlogImagesToS3.mjs's own value can never drift apart.
const PRODUCTION_URL_MAP_OUT_PATH = PRODUCTION_IMAGE_URL_MAP_PATH;

async function main() {
  const commit = process.argv.includes('--commit');
  console.log('='.repeat(72));
  console.log(`Blog inline image seeding -- mode: ${commit ? 'COMMIT (will write)' : 'DRY-RUN (no writes)'}`);
  console.log(`Scope: ONLY the new, independent BlogInlineImage collection. Inventory: exactly ${BLOG_INLINE_IMAGE_INVENTORY.length} images.`);
  console.log('='.repeat(72));

  const { results, errors } = loadAndValidateInventory(BLOG_MEDIA_DIR);
  if (errors.length || results.length !== BLOG_INLINE_IMAGE_INVENTORY.length) {
    console.error('\nVALIDATION FAILED (local file inventory):');
    for (const e of errors) console.error(' -', e);
    console.error(`\nABORT -- expected exactly ${BLOG_INLINE_IMAGE_INVENTORY.length} valid images, found ${results.length}. No database connection was made.`);
    process.exitCode = 1;
    return;
  }
  console.log(`[OK] All ${results.length} local images present, PNG-signature-valid, size-limit-compliant, and SHA256-verified against the pinned inventory.`);

  // BLOG-MIG-04: dry-run ends HERE -- completely offline. Everything below
  // this point (backend-origin approval, the mapping-file safety gate, and
  // the database connection/model initialization itself) only ever runs
  // for a --commit invocation. A dry-run therefore no longer reports the
  // "insert vs. already-present" breakdown (that required a live read) --
  // only local-file validation, matching uploadBlogImagesToS3.mjs's own
  // "ZERO network requests" dry-run contract.
  if (!commit) {
    console.log('\n--- DRY-RUN complete: no database connection was made, no writes were made. ---');
    console.log('Re-run with --commit to perform this seeding for real.');
    return;
  }

  try {
    assertApprovedBackendPublicUrl(env.backendPublicUrl);
  } catch (err) {
    console.error(`\nABORT: ${err.message} No database connection was made.`);
    process.exitCode = 1;
    return;
  }

  // BLOG-MIG-07/08: reject a conflicting/malformed/unknown-provenance
  // mapping file, and acquire the shared cross-method lock, BEFORE any
  // database connection -- never after.
  try {
    assertCompatibleExistingProductionUrlMap('seedBlogInlineImages');
    acquireProductionUrlMapLock();
  } catch (err) {
    console.error(`\nABORT: ${err.message} No database connection was made.`);
    process.exitCode = 1;
    return;
  }

  try {
    const dbName = await connectToMigrationDbWithExactTarget({ commit });
    try {
      console.log('[OK] Connected to configured MongoDB (URI value not printed; database name:', dbName || '(unknown)', ').');

      // Unique-index-ready wait: mongoose builds indexes asynchronously in
      // the background by default. Without this, an upsert below could race
      // ahead of the unique index on originalUrl actually existing, letting
      // a genuine duplicate slip through on a freshly-created collection.
      await BlogInlineImageModel.init();
      console.log('[OK] BlogInlineImage indexes (including the unique index on originalUrl) confirmed ready.');

      const existing = await BlogInlineImageModel.find({ originalUrl: { $in: results.map((r) => r.originalUrl) } }).lean();
      const existingByUrl = new Map(existing.map((d) => [d.originalUrl, d]));

      // --- Fail-closed integrity check for every already-present record ----
      // A conflicting existing record (wrong bytes/sha256/byteLength/
      // mimeType/postSlug for a known originalUrl) must never be silently
      // treated as "already seeded" -- checked before any write and before
      // the mapping file is ever considered.
      const integrityErrors = [];
      for (const r of results) {
        const existingDoc = existingByUrl.get(r.originalUrl);
        if (!existingDoc) continue;
        const check = verifyExistingRecordMatches(existingDoc, r);
        if (!check.ok) integrityErrors.push(...check.errors);
      }
      if (integrityErrors.length) {
        console.error('\nABORT: a conflicting existing BlogInlineImage record was found -- refusing to reuse it:');
        for (const e of integrityErrors) console.error(' -', e);
        console.error('No write was made. Investigate the conflicting record before rerunning.');
        process.exitCode = 1;
        return;
      }

      const toInsert = results.filter((r) => !existingByUrl.has(r.originalUrl));
      const alreadyPresent = results.filter((r) => existingByUrl.has(r.originalUrl));
      console.log('\n--- Intended operations ---');
      console.log(
        `Insert ${toInsert.length} new image(s):`,
        toInsert.map((r) => `${r.postSlug} / ${r.localFilename}`)
      );
      console.log(
        `Already present and integrity-verified (safe re-run, will not be duplicated or overwritten) -- ${alreadyPresent.length}:`,
        alreadyPresent.map((r) => `${r.postSlug} / ${r.localFilename}`)
      );

      for (const r of results) {
        await BlogInlineImageModel.findOneAndUpdate(
          { originalUrl: r.originalUrl },
          {
            $setOnInsert: {
              data: r.buffer,
              mimeType: 'image/png',
              byteLength: r.byteLength,
              sha256: r.sha256,
              originalUrl: r.originalUrl,
              postSlug: r.postSlug,
            },
          },
          { upsert: true }
        );
      }
      console.log(`[COMMIT] ${toInsert.length} image(s) inserted, ${alreadyPresent.length} already present (untouched) -- ${results.length} total for this inventory.`);

      // --- BLOG-MIG-05: post-write verification, and the mapping file   ---
      // --- itself, are driven ENTIRELY by a fresh, independent query -- ---
      // --- never by the upsert calls' own return values. Verifies exact ---
      // --- inventory membership, uniqueness, document count, and the   ---
      // --- pinned content hashes, all from what is actually now in the  ---
      // --- database.                                                    ---
      const expectedUrls = results.map((r) => r.originalUrl);
      const freshDocs = await BlogInlineImageModel.find({ originalUrl: { $in: expectedUrls } })
        .select('_id postSlug originalUrl data mimeType byteLength sha256')
        .lean();

      if (freshDocs.length !== results.length) {
        console.error(`\n[WARNING] Expected ${results.length} documents for this inventory, independently found ${freshDocs.length} -- investigate before trusting this run.`);
        process.exitCode = 1;
        return;
      }
      const freshUrls = freshDocs.map((d) => d.originalUrl);
      if (new Set(freshUrls).size !== freshUrls.length) {
        console.error('\n[WARNING] The independent re-query found duplicate originalUrl values -- investigate before trusting this run.');
        process.exitCode = 1;
        return;
      }
      if (JSON.stringify(freshUrls.slice().sort()) !== JSON.stringify(expectedUrls.slice().sort())) {
        console.error('\n[WARNING] The independent re-query does not cover exactly the expected inventory (membership mismatch) -- investigate before trusting this run.');
        process.exitCode = 1;
        return;
      }

      const postWriteErrors = [];
      for (const r of results) {
        const doc = freshDocs.find((d) => d.originalUrl === r.originalUrl);
        const check = verifyExistingRecordMatches(doc, r);
        if (!check.ok) postWriteErrors.push(...check.errors);
      }
      if (postWriteErrors.length) {
        console.error('\n[WARNING] Post-write verification found a mismatch -- refusing to generate the mapping file:');
        for (const e of postWriteErrors) console.error(' -', e);
        process.exitCode = 1;
        return;
      }
      console.log(`[verify] Exactly ${freshDocs.length} BlogInlineImage documents independently re-queried for this inventory, every one integrity-verified: YES`);

      // --- Generate the production URL mapping file automatically, ----------
      // --- only now that all 8 records are confirmed verified, from the ----
      // --- independently re-queried documents (never the upsert return). ---
      const rows = buildProductionUrlMapRows(freshDocs, env.backendPublicUrl);
      writeProductionUrlMapAtomic(rows, { source: 'seedBlogInlineImages' });
      console.log(`[OK] Wrote production URL mapping file: ${PRODUCTION_URL_MAP_OUT_PATH}`);
      for (const row of rows) console.log(`   - ${row.postSlug}: ${row.productionUrl}`);

      console.log('\n--- COMMIT complete, all verifications passed. ---');
    } finally {
      await disconnectDb();
    }
  } finally {
    releaseProductionUrlMapLock();
  }
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('\nUNEXPECTED ERROR:', err);
    process.exitCode = 1;
  });
}
