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
import fs from 'node:fs';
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BLOG_MEDIA_DIR = path.resolve(__dirname, '../../../.local-media/blog');
const PRODUCTION_URL_MAP_OUT_PATH = path.resolve(__dirname, '../../../.local-media/blog-image-production-urls.json');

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

  if (commit) {
    try {
      assertApprovedBackendPublicUrl(env.backendPublicUrl);
    } catch (err) {
      console.error(`\nABORT: ${err.message} No database connection was made.`);
      process.exitCode = 1;
      return;
    }
  }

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
    // treated as "already seeded" -- this is checked in BOTH dry-run and
    // commit mode, before any write and before the mapping file is ever
    // considered.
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

    if (!commit) {
      console.log('\n--- DRY-RUN complete: no writes were made. ---');
      console.log('Re-run with --commit to perform this seeding for real.');
      return;
    }

    const seededDocs = [];
    for (const r of results) {
      const doc = await BlogInlineImageModel.findOneAndUpdate(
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
        { upsert: true, new: true, select: '_id postSlug originalUrl data mimeType byteLength sha256' }
      );
      seededDocs.push(doc);
    }
    console.log(`[COMMIT] ${toInsert.length} image(s) inserted, ${alreadyPresent.length} already present (untouched) -- ${seededDocs.length} total for this inventory.`);

    // --- Post-write verification: exactly the expected inventory exists, ---
    // --- and EVERY document (fresh insert or pre-existing) re-verified   ---
    // --- against the pinned values one more time, from what is actually  ---
    // --- now in the database -- never trusted from the upsert call's own ---
    // --- return value alone.                                             ---
    const finalCount = await BlogInlineImageModel.countDocuments({ originalUrl: { $in: results.map((r) => r.originalUrl) } });
    if (finalCount !== results.length) {
      console.error(`\n[WARNING] Expected ${results.length} documents for this inventory, found ${finalCount} -- investigate before trusting this run.`);
      process.exitCode = 1;
      return;
    }
    const postWriteErrors = [];
    for (const r of results) {
      const doc = seededDocs.find((d) => d.originalUrl === r.originalUrl);
      const check = verifyExistingRecordMatches(doc, r);
      if (!check.ok) postWriteErrors.push(...check.errors);
    }
    if (postWriteErrors.length) {
      console.error('\n[WARNING] Post-write verification found a mismatch -- refusing to generate the mapping file:');
      for (const e of postWriteErrors) console.error(' -', e);
      process.exitCode = 1;
      return;
    }
    console.log(`[verify] Exactly ${finalCount} BlogInlineImage documents exist for this inventory, every one integrity-verified: YES`);

    // --- Generate the production URL mapping file automatically, ----------
    // --- only now that all 8 records are confirmed verified. --------------
    const rows = buildProductionUrlMapRows(seededDocs, env.backendPublicUrl);
    fs.writeFileSync(PRODUCTION_URL_MAP_OUT_PATH, JSON.stringify({ rows }, null, 2) + '\n');
    console.log(`[OK] Wrote production URL mapping file: ${PRODUCTION_URL_MAP_OUT_PATH}`);
    for (const row of rows) console.log(`   - ${row.postSlug}: ${row.productionUrl}`);

    console.log('\n--- COMMIT complete, all verifications passed. ---');
  } finally {
    await disconnectDb();
  }
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('\nUNEXPECTED ERROR:', err);
    process.exitCode = 1;
  });
}
