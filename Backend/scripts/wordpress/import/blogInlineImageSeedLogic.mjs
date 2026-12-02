// Media Migration Stage 7 Priority 2 — pure, DB-free, network-free
// validation helpers for seedBlogInlineImages.mjs. Kept in its own module,
// separate from the CLI script, so every rule here is directly
// unit-testable with plain buffers and no mongoose connection — mirrors
// how testimonialMigrationLogic.mjs/dumpIntegrity.mjs are pure modules
// their own CLI scripts call, rather than logic embedded inline.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// A deliberate, explicit application-level limit — well under MongoDB's
// own 16MB/document ceiling, and generous relative to the largest of the 8
// real files (711,283 bytes) — never meant to be approached by this known,
// closed inventory; it exists to fail loudly on an unexpectedly huge file
// rather than silently accept one.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// The exact, already-reviewed, already-integrity-verified inventory of the
// 8 original WordPress inline images with no production-safe host
// available today (Google-Docs-hosted — dropped by sanitizeBody.js's host
// allowlist, confirmed in batch1Import.safety.test.js's own
// "finding: inline images hosted on Google's image CDN..." test). Every
// byteLength/sha256 value here was independently computed and verified
// against the real downloaded file before being pinned — this script can
// never silently seed a different, additional, or corrupted image, since
// any mismatch against these pinned values aborts (see
// loadAndValidateInventory() below). postSlug is the FINAL slug (after
// SLUG_OVERRIDES), matching the same key convention
// resolveFeaturedImage()/rewriteInlineImages() already use elsewhere in
// batch1-import.mjs.
export const BLOG_INLINE_IMAGE_INVENTORY = [
  {
    postSlug: 'ramanavami',
    originalUrl:
      'https://lh7-us.googleusercontent.com/c9J4ooaE2aW7ILwBWSF5KqUJei3Qmme9gzlEKok_c1-NcCg8qNqi74UvtsM_zvM4VE3AZq2N3ud2yCeRsnO1-69smgQuc14LydyoL4w-7HenvTHOM58F335KmzbGUV5Y87V4WY3LgR4wowHIm9Sip_k',
    localFilename: 'ramanavami-inline-google-1-d3251580.png',
    expectedByteLength: 391328,
    expectedSha256: 'fed91d5c31f3b3a60d1ee70018ff89d4cdaed379b4d2382d456c24213b423bed',
  },
  {
    postSlug: 'ramanavami',
    originalUrl:
      'https://lh7-us.googleusercontent.com/RyG15Er6DFuBdIrLn6ssY8P2PXy2rrbXS3h9fl3gJj3_sutofs72EZY9hJDAjdONSxn1IPAON3eY6ZWOP8TUobk-X1LXhCpYserfZi3hccc2P5byDU0R0z9uf5223eAWq3Ob8rekhm1CBeIe7UNC3ck',
    localFilename: 'ramanavami-inline-google-2-905571f6.png',
    expectedByteLength: 251132,
    expectedSha256: '87e76eb3b01762227544593c2e72e05f86b41b8b25bed4a1453eadb576ca4a8d',
  },
  {
    postSlug: 'ramanavami',
    originalUrl:
      'https://lh7-us.googleusercontent.com/TKNyjzyDw0wvwnc9Kuq-kJUnSe7urWngaadP00Exw3ODUR104ucu-A4TIR6hn2Kjz9oLKBdm5T_hE0BCmq4kbJkl0DHVhf3dZIz6xf_9gmrTpq_LdVKPz9KRoMfiW-vPzmWeUuhtcc3T0sjtKM441QY',
    localFilename: 'ramanavami-inline-google-3-40f1c289.png',
    expectedByteLength: 229930,
    expectedSha256: '2046de47f15cb663dfc21086ef779ddb35e8d0355bcf2cd16dde311740b87c1a',
  },
  {
    postSlug: 'guru-purnima',
    originalUrl:
      'https://lh7-us.googleusercontent.com/docsz/AD_4nXdTd4dhpu5ZJc2jYn7QBBGqCRRgV6bpoUoSCgnlgr5avspy4mVeOR2t3tcavrKdVwQZBU0_es5KvBaaZWQg9bCNfYp9cJ76EuUFK7RGh_e25sgUCSGr5K0g0uYX3SkHWX_LRVSZ32ZqnqbVj2ARSU6G6IeE?key=nXUqZ9OLR5Ok2Qqh4sowUA',
    localFilename: 'guru-purnima-inline-google-1-011c8252.png',
    expectedByteLength: 29642,
    expectedSha256: '42a6ea7c833c33a552f5a87d9b60b028ecfae41844c5b0b3587498fa8ac9d6f0',
  },
  {
    postSlug: 'what-is-samskrtam',
    originalUrl:
      'https://lh7-rt.googleusercontent.com/docsz/AD_4nXeu6IQeQbZRLaHC88NZV3i4s4kRGp1mtfu2r4vnGLaPmQ0fDYaSjD0yjte2AIFxaCYVjVIpbdC_wUvUgE-iKASruoONvB-Fp9RnEIHMnwssrKPzByfp4abKlfXEGTYIi81yqUwF?key=CfWtDbQJ3YB4UfOixwn5w4Fn',
    localFilename: 'what-is-samskrtam-inline-google-1-b1f4c5ae.png',
    expectedByteLength: 353043,
    expectedSha256: '68cd808c4d9c294cd651504f8ba64f85195cc6135c74a9dd89f46df9fc5c21cb',
  },
  {
    postSlug: 'what-is-samskrtam',
    originalUrl:
      'https://lh7-rt.googleusercontent.com/docsz/AD_4nXePu5Zpy18yG9cqNMltDpEiS2t9Z6lHs560LsQU4OfRrTWLnZx_yPn11jTs3089qNJlqDUgoD4j2MFTRD8m4bynhntMxD134-L3WpZEOSekxaNgey-qtVlbYhdKNSGV9sH60hzF?key=CfWtDbQJ3YB4UfOixwn5w4Fn',
    localFilename: 'what-is-samskrtam-inline-google-2-549b206a.png',
    expectedByteLength: 193717,
    expectedSha256: '162d5259eb67b228e7973cbbc486b668b02fb1809719de714dbcba7957909db4',
  },
  {
    // Media Migration Stage 7 Priority 2 (verification pass) -- fixed: the
    // blog-image-manifest.json "inline" row for this post recorded its
    // originalUrl WITHOUT the "?key=..." query string, but the real post
    // body's actual <img src> DOES include it. rewriteInlineImages()'s
    // lookup key is built from the exact raw body src text, so a mapping
    // entry missing this suffix would never actually match -- confirmed
    // directly by parsing the real WXR export fresh and comparing every
    // one of these 8 entries against the real <img src> text (verified
    // 6/8 matched exactly; this and the next entry did not, before this
    // fix). Pinned here exactly as it appears in the real post body.
    postSlug: 'why-samskrtam',
    originalUrl:
      'https://lh7-rt.googleusercontent.com/docsz/AD_4nXcZbIzm64t-EmR55B7sueylqs8LeFIra58fnpdbiGYhUMcFZ6Q7aa-000EIW7qGLIux7F3kqAxk5YMEfnbnVitpGR98ddpeOx2kTB-siRE3-X3Pdj8YnFwwXdUYkBhkj1QgZEn8fQ?key=vLbxEzBiQxIW8mhx_mjsxi_E',
    localFilename: 'why-samskrtam-inline-google-1-a84bb873.png',
    expectedByteLength: 711283,
    expectedSha256: '14c24d0ea3b36aca7bfae27a8a52177ae81f9cd77f060004d0156cc8e6f09c07',
  },
  {
    // Same fix as why-samskrtam above -- see that entry's comment.
    postSlug: 'how-samskrtam',
    originalUrl:
      'https://lh7-rt.googleusercontent.com/docsz/AD_4nXcV-g60yU-AMcokek3GtgaBaZrXzfpDlqT3DUxow3TLaPN5PbBNTMy5PP9S5zuzZAuXhAgrTvYdi7aU-oqlEzg2HWe9T7v_3oGwtTZXDnX8sx322QxZ9IwL6ATh2tyK6XrMgSEvhA?key=bdic_DpC8xcUwCBMfXNInCUY',
    localFilename: 'how-samskrtam-inline-google-1-3ae68eee.png',
    expectedByteLength: 360971,
    expectedSha256: '7275fadd46e8e19c7fcbb67397e0334114241320957ce47e63707c4049f79419',
  },
];

// Defense against path traversal, identical convention to
// blogImageManifest.js's isSafeLocalFilename(): a bare filename only, no
// directory separators, no "..".
export function isSafeLocalImageFilename(name) {
  if (typeof name !== 'string' || !name) return false;
  if (name.includes('/') || name.includes('\\')) return false;
  if (name.includes('..')) return false;
  if (name !== path.basename(name)) return false;
  return true;
}

// Validates one already-read buffer against its pinned inventory entry:
// non-empty, within the size limit, a genuine PNG (magic-byte check, not
// just a trusted file extension), and matching the pinned byte length AND
// SHA256 exactly. Never throws — returns a structured result so the caller
// can collect every error across all 8 images before deciding whether to
// abort, the same convention established throughout this project's
// migration tooling.
export function validateImageBuffer(buffer, entry) {
  const errors = [];
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, errors: [`"${entry.localFilename}": file is empty or unreadable.`] };
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    errors.push(`"${entry.localFilename}": ${buffer.length} bytes exceeds the ${MAX_IMAGE_BYTES}-byte application-level limit.`);
  }
  if (!buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    errors.push(`"${entry.localFilename}": does not start with a valid PNG signature.`);
  }
  if (buffer.length !== entry.expectedByteLength) {
    errors.push(`"${entry.localFilename}": byte length ${buffer.length} does not match the pinned, reviewed value ${entry.expectedByteLength}.`);
  }
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  if (sha256 !== entry.expectedSha256) {
    errors.push(`"${entry.localFilename}": SHA256 ${sha256} does not match the pinned, reviewed value ${entry.expectedSha256}.`);
  }
  return { ok: errors.length === 0, errors, sha256, byteLength: buffer.length };
}

// Reads and validates every entry in BLOG_INLINE_IMAGE_INVENTORY from
// `blogMediaDir`. Never throws on a missing/invalid file — collects it as
// an error and continues, so the caller sees every problem across all 8 at
// once, not just the first.
export function loadAndValidateInventory(blogMediaDir) {
  const results = [];
  const errors = [];
  for (const entry of BLOG_INLINE_IMAGE_INVENTORY) {
    if (!isSafeLocalImageFilename(entry.localFilename)) {
      errors.push(`"${entry.localFilename}": unsafe filename, refusing to read.`);
      continue;
    }
    const filePath = path.join(blogMediaDir, entry.localFilename);
    if (!fs.existsSync(filePath)) {
      errors.push(`"${entry.localFilename}": file not found at ${filePath}.`);
      continue;
    }
    const buffer = fs.readFileSync(filePath);
    const check = validateImageBuffer(buffer, entry);
    if (!check.ok) {
      errors.push(...check.errors);
      continue;
    }
    results.push({ ...entry, buffer, sha256: check.sha256, byteLength: check.byteLength });
  }
  return { results, errors };
}

// The one, exact, approved TEST backend origin this seeding operation may
// ever target -- not operator-configurable via env var or flag, same
// "pinned, not ambient" convention as APPROVED_RESTORE_CLUSTER_HOST
// (protectedDbGuard.mjs). Generating image URLs against the wrong backend
// origin would silently produce dead links once committed into BlogPost
// bodies, so this is checked before any database connection is attempted.
export const APPROVED_TEST_BACKEND_ORIGIN = 'https://vyoma-2-0-backend-test.onrender.com';

export function assertApprovedBackendPublicUrl(backendPublicUrl) {
  if (backendPublicUrl !== APPROVED_TEST_BACKEND_ORIGIN) {
    throw new Error(
      `BACKEND_PUBLIC_URL ("${backendPublicUrl || '(unset)'}") does not match the exact approved TEST backend origin ` +
        `("${APPROVED_TEST_BACKEND_ORIGIN}"). Refusing to seed -- generating image URLs against the wrong origin would ` +
        'silently produce dead links once committed into BlogPost bodies.'
    );
  }
}

// Fail-closed integrity check for an ALREADY-PRESENT record (found by
// originalUrl on a rerun): verifies the existing document's actual bytes,
// SHA256, byte length, MIME type, and postSlug all match what this exact
// entry's pinned inventory expects -- never silently reused if ANY of
// these differ. This is what makes a rerun's "already present, skip"
// conclusion a verified fact, not an assumption: a conflicting existing
// record (wrong bytes, wrong postSlug, anything) is reported as an error
// and the whole run aborts, rather than the mapping file ever being built
// from an unverified or incorrect record.
export function verifyExistingRecordMatches(existingDoc, entry) {
  const errors = [];
  if (!Buffer.isBuffer(existingDoc.data) || !existingDoc.data.equals(entry.buffer)) {
    errors.push(`"${entry.localFilename}" (existing record ${existingDoc._id} for ${entry.originalUrl}): stored bytes do not match the pinned, reviewed file -- refusing to reuse this record.`);
  }
  if (existingDoc.sha256 !== entry.expectedSha256) {
    errors.push(`"${entry.localFilename}" (existing record ${existingDoc._id}): stored sha256 "${existingDoc.sha256}" does not match the pinned value "${entry.expectedSha256}".`);
  }
  if (existingDoc.byteLength !== entry.expectedByteLength) {
    errors.push(`"${entry.localFilename}" (existing record ${existingDoc._id}): stored byteLength ${existingDoc.byteLength} does not match the pinned value ${entry.expectedByteLength}.`);
  }
  if (existingDoc.mimeType !== 'image/png') {
    errors.push(`"${entry.localFilename}" (existing record ${existingDoc._id}): stored mimeType "${existingDoc.mimeType}" is not "image/png".`);
  }
  if (existingDoc.postSlug !== entry.postSlug) {
    errors.push(`"${entry.localFilename}" (existing record ${existingDoc._id}): stored postSlug "${existingDoc.postSlug}" does not match the expected "${entry.postSlug}".`);
  }
  return { ok: errors.length === 0, errors };
}

// Builds the exact {rows: [{postSlug, originalUrl, productionUrl}]} shape
// loadProductionImageUrlMap()/buildProductionImageUrlMap()
// (blogImageManifest.js) already expect — generated automatically from
// verified seeding results, never hand-typed.
export function buildProductionUrlMapRows(seededDocs, backendPublicUrl) {
  const origin = backendPublicUrl.replace(/\/+$/, '');
  return seededDocs.map((d) => ({
    postSlug: d.postSlug,
    originalUrl: d.originalUrl,
    productionUrl: `${origin}/api/v1/public/blog-inline-images/${d._id}`,
  }));
}
