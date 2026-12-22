// Consolidated media inventory for Vyoma.org 2.0 -- extracts legacy
// WordPress media URL references from the already-reviewed section-specific
// migration scripts' own source (read-only; those scripts are never
// imported or executed, since several have module-scope side effects or
// require a live database connection to even load), deduplicates by URL and
// by content hash, reuses already-downloaded local files where available
// (the existing blog media cache), downloads any remaining missing files
// from their original public hosts, validates every file's size/signature/
// hash, and writes two separate mapping files: one per unique ASSET and one
// per CMS REFERENCE to that asset -- so one uploaded file can correctly
// serve multiple CMS records.
//
// This script never connects to MongoDB, never calls the Admin API, never
// uploads anything, and never writes to the completed team migration ledger
// or its backups.
//
// Usage:
//   node mediaInventory.mjs                 -> dry-run: extraction + local
//                                              reuse detection only, no
//                                              network downloads.
//   node mediaInventory.mjs --download       -> also downloads any missing
//                                              files from their original
//                                              public (read-only GET) host.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { sha256Hex, extensionMimeType, ALLOWED_IMAGE_MIME, MAX_FILE_BYTES, parseCsv, writeCsvAtomic } from './teamMediaApiMigration.mjs';
import { matchesDeclaredFileType } from '../../../src/modules/media/fileSignature.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = 'E:\\vyoma-migration-backups\\media-migration-ledger';
const ORIGINALS_DIR = path.join(OUTPUT_DIR, 'originals');
const ASSET_MAPPING_PATH = path.join(OUTPUT_DIR, 'media-asset-mapping.csv');
const REFERENCE_MAPPING_PATH = path.join(OUTPUT_DIR, 'media-reference-mapping.csv');

const BLOG_LOCAL_MEDIA_DIR = path.join(SCRIPT_DIR, '..', '..', '..', '.local-media', 'blog');
const BLOG_MANIFEST_PATH = path.join(SCRIPT_DIR, '..', '..', '..', '.local-media', 'blog-image-manifest.json');

// Every section-specific migration script this project already has, with
// the ContentModel type(s) (or model, for Donation Schemes) each one
// targets -- taken directly from each script's own already-confirmed
// CONTENT_TYPE constant / header comment, not guessed. Core Team/Leadership
// (teamMediaApiMigration.mjs/teamCmsReferenceMigration.mjs) are deliberately
// excluded -- already complete.
export const SOURCE_SCRIPTS = [
  // testimonial-images-migration.mjs (7 inline URLs) is deliberately NOT
  // listed here -- its 7 entries are a strict subset of the authoritative,
  // SHA256-verified external manifest extracted separately below
  // (extractTestimonialReferences), which also recovers the 19 additional
  // "image-type" testimonials neither this script's regex pass nor that
  // inline map ever covered.
  { file: 'gallery-migration.mjs', section: 'Gallery', contentType: 'pages/media + media' },
  { file: 'events-migration.mjs', section: 'Events', contentType: 'pages/media + media' },
  { file: 'events-general-migration.mjs', section: 'Events', contentType: 'pages/media + media' },
  { file: 'press-media-migration.mjs', section: 'Press and Media', contentType: 'media + pages/media' },
  { file: 'newsletter-migration.mjs', section: 'Newsletter', contentType: 'media + pages/media' },
  { file: 'newsletter-cover-migration.mjs', section: 'Newsletter', contentType: 'media + pages/media' },
  { file: 'donation-scheme-images-migration.mjs', section: 'Donation Schemes', contentType: 'DonationSchemeModel' },
  { file: 'volunteer-images-migration.mjs', section: 'Volunteer', contentType: 'pages/join-us' },
  { file: 'audit-reports-migration.mjs', section: 'Institutional Documents', contentType: 'pages/credibility' },
  { file: 'credibility-documents-migration.mjs', section: 'Institutional Documents', contentType: 'pages/credibility' },
  { file: 'collaterals-remaining-migration.mjs', section: 'Institutional Documents', contentType: 'pages/credibility' },
  { file: 'social-impact-fy25-migration.mjs', section: 'Institutional Documents', contentType: 'pages/credibility' },
];

// Only URLs that plausibly point at an actual media/document asset -- not a
// bare page link that happens to appear in a comment or a redirect note.
const MEDIA_EXTENSION_RE = /\.(png|jpe?g|gif|webp|svg|bmp|pdf|docx?|xlsx?|pptx?|mp4|mp3)(\?.*)?$/i;

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

// Best-effort record-identifier association for the REFERENCE mapping --
// NEVER asserted as certain. Looks for a quoted label on the same line
// before the URL (e.g. `'Dr. X': img('https://...')`), then a short
// backward lookback for a title/name/slug-style key. Confidence is recorded
// explicitly in the mapping rather than silently guessed.
function nearestLabel(lines, lineIndex, matchStartInLine) {
  const line = lines[lineIndex];
  const before = line.slice(0, matchStartInLine);
  const sameLineLabel = before.match(/['"]([^'"]{2,80})['"]\s*[:,]\s*(?:img\()?$/);
  if (sameLineLabel) return { label: sameLineLabel[1], confidence: 'HIGH' };
  for (let back = 1; back <= 4; back += 1) {
    const prevLine = lines[lineIndex - back];
    if (!prevLine) break;
    const m = prevLine.match(/(?:title|name|slug|label)\s*:\s*['"]([^'"]{2,80})['"]/i) || prevLine.match(/^\s*['"]([^'"]{2,80})['"]\s*:/);
    if (m) return { label: m[1], confidence: 'MEDIUM' };
  }
  return { label: null, confidence: 'LOW' };
}

export function extractReferencesFromSource(sourceText, { section, contentType, file }) {
  const clean = stripComments(sourceText);
  const lines = clean.split('\n');
  const refs = [];
  lines.forEach((line, lineIndex) => {
    const urlRe = /['"](https?:\/\/[^'"]+)['"]/g;
    let m;
    while ((m = urlRe.exec(line))) {
      const url = m[1];
      if (!MEDIA_EXTENSION_RE.test(url)) continue; // not a media/document asset literal
      const { label, confidence } = nearestLabel(lines, lineIndex, m.index);
      refs.push({
        section,
        contentType,
        sourceScript: file,
        recordIdentifier: label,
        recordIdentifierConfidence: confidence,
        originalUrl: url,
      });
    }
  });
  return refs;
}

export function extractAllReferences(scriptsDir = SCRIPT_DIR, sourceScripts = SOURCE_SCRIPTS) {
  const refs = [];
  const missingScripts = [];
  for (const entry of sourceScripts) {
    const fullPath = path.join(scriptsDir, entry.file);
    if (!fs.existsSync(fullPath)) {
      missingScripts.push(entry.file);
      continue;
    }
    const text = fs.readFileSync(fullPath, 'utf8');
    refs.push(...extractReferencesFromSource(text, entry));
  }
  return { refs, missingScripts };
}

// --- Awards (task: extract ONLY Awards, excluding completed Leadership/Core
// Team) -----------------------------------------------------------------
// leadership-awards-images-migration.mjs exports BOARD_IMAGES/ADVISORS_IMAGES/
// COMMITTEE_IMAGES/CORE_TEAM_IMAGES (all already migrated -- excluded here on
// purpose by only ever destructuring AWARDS_IMAGES) and AWARDS_IMAGES. Its
// module-scope code is confirmed side-effect-free (the only live connection,
// connectToExplicitMigrationTarget, is called exclusively inside its own
// main(), never at import time) -- safe to import directly rather than
// regex-scraping its source, giving exact, correctly-keyed data instead of a
// best-effort label guess.
export async function extractAwardsReferences(scriptsDir = SCRIPT_DIR) {
  // Same safe, narrowly-scoped default this project's own tests already use
  // (RichTextEditor.roundtrip.test.mjs) -- only applied if genuinely unset,
  // never overwrites an already-configured value.
  if (!process.env.NODE_ENV) process.env.ALLOW_LOCAL_DEV_DEFAULTS ??= 'true';
  const modulePath = path.join(scriptsDir, 'leadership-awards-images-migration.mjs');
  if (!fs.existsSync(modulePath)) return [];
  const mod = await import(pathToFileURL(modulePath).href);
  const { AWARDS_IMAGES } = mod; // BOARD_IMAGES/ADVISORS_IMAGES/COMMITTEE_IMAGES/CORE_TEAM_IMAGES deliberately never read
  return Object.entries(AWARDS_IMAGES || {}).map(([title, img]) => ({
    section: 'Awards',
    contentType: 'pages/credibility',
    sourceScript: 'leadership-awards-images-migration.mjs',
    recordIdentifier: title,
    recordIdentifierConfidence: 'HIGH',
    originalUrl: img.url,
  }));
}

// --- Testimonials (task: recover the full approved set, not just the 7
// found in testimonial-images-migration.mjs's inline map) -------------------
// testimonial-final-migration.mjs's own approved manifest is the
// authoritative, SHA256-pinned source for this section -- re-verified
// against that exact constant before trusting a single byte of it.
const TESTIMONIAL_MANIFEST_PATH =
  'E:\\vyoma-migration-backups\\testimonial-stage6-source-inventory\\final-approved-2026-11-27_10-16-20\\testimonial-final-approved-manifest.json';

export function extractTestimonialReferences(manifestPath = TESTIMONIAL_MANIFEST_PATH, expectedSha256) {
  if (!fs.existsSync(manifestPath)) return { refs: [], blocked: `Manifest not found: ${manifestPath}` };
  const buffer = fs.readFileSync(manifestPath);
  const actualSha256 = sha256Hex(buffer).toLowerCase();
  if (expectedSha256 && actualSha256 !== expectedSha256.toLowerCase()) {
    return { refs: [], blocked: `Manifest SHA-256 mismatch: expected ${expectedSha256}, actual ${actualSha256}. Refusing to trust an unverified manifest.` };
  }
  const manifest = JSON.parse(buffer.toString('utf8'));
  const refs = [];
  const seen = new Set();
  function walk(node) {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    for (const key of ['image', 'testimonialImage']) {
      const url = node[key]?.url;
      if (url && MEDIA_EXTENSION_RE.test(url) && !seen.has(`${key}:${url}`)) {
        seen.add(`${key}:${url}`);
        refs.push({
          section: 'Testimonials',
          contentType: 'pages/home + pages/media + media',
          sourceScript: 'testimonial-final-approved-manifest.json (external, SHA-256-verified)',
          recordIdentifier: node.name || node.title || node.id || null,
          recordIdentifierConfidence: 'HIGH',
          originalUrl: url,
        });
      }
    }
    for (const value of Object.values(node)) walk(value);
  }
  walk(manifest);
  return { refs, blocked: null };
}

// Groups already-computed asset rows (each carrying a SHA256) by content
// hash -- surfaces the "duplicate by content, different URL" case (e.g. an
// http:// vs https:// copy of the exact same file, or two differently-named
// files with identical bytes) that URL-level dedup alone cannot catch.
export function groupAssetsByHash(assetRows) {
  const byHash = new Map();
  for (const row of assetRows) {
    if (!row.SHA256) continue;
    if (!byHash.has(row.SHA256)) byHash.set(row.SHA256, []);
    byHash.get(row.SHA256).push(row.OriginalURL);
  }
  return [...byHash.entries()].filter(([, urls]) => urls.length > 1);
}

// --- Deduplication (by original URL first; by content hash once a file is
// actually available/downloaded) ---------------------------------------------
export function deduplicateByUrl(refs) {
  const byUrl = new Map();
  for (const ref of refs) {
    if (!byUrl.has(ref.originalUrl)) byUrl.set(ref.originalUrl, []);
    byUrl.get(ref.originalUrl).push(ref);
  }
  return byUrl;
}

export function mimeTypeForUrl(url) {
  const ext = path.extname(new URL(url).pathname).toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.doc': 'application/msword',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xls': 'application/vnd.ms-excel',
    // Not in ALLOWED_MEDIA_LIBRARY_MIME below -- mapped here so such files
    // are correctly identified (and therefore correctly rejected) rather
    // than falling through as a silent "unknown" MediaType.
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
  };
  return map[ext] || null;
}

export function isImageMime(mime) {
  return ALLOWED_IMAGE_MIME.has(mime);
}

// Mirrors media.admin.controller.js's own ALLOWED_MIME/MAX_FILE_BYTES
// exactly -- that file doesn't export them (and this read-only tool must
// never modify application source to add an export), so they're
// redeclared here. Documented, hand-synced limitation, same pattern
// already used for STRUCTURAL_TAGS in mediaReferenceMigration.mjs.
export const ALLOWED_MEDIA_LIBRARY_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
]);

// --- Reuse of already-downloaded blog media ---------------------------------
export function loadBlogManifest(manifestPath = BLOG_MANIFEST_PATH) {
  if (!fs.existsSync(manifestPath)) return { byUrl: new Map() };
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const entries = Array.isArray(manifest) ? manifest : manifest.references || manifest.entries || [];
  const byUrl = new Map();
  for (const entry of entries) {
    const url = entry.originalUrl || entry.url || entry.sourceUrl;
    const localFile = entry.localFile || entry.localPath || entry.file;
    if (url && localFile) byUrl.set(url, localFile);
  }
  return { byUrl };
}

function resolveLocalBlogFile(localFileValue) {
  if (!localFileValue) return null;
  const direct = path.isAbsolute(localFileValue) ? localFileValue : path.join(BLOG_LOCAL_MEDIA_DIR, path.basename(localFileValue));
  return fs.existsSync(direct) ? direct : null;
}

// --- Validation (reuses the project's own established conventions: the
// server's real magic-byte check via matchesDeclaredFileType, no
// re-implementation) -- applies the SAME MIME-allowlist, size limit and
// signature check the real Media Library upload endpoint enforces, to
// every asset type (previously image-only, a confirmed gap: PDFs and
// anything else silently skipped both the size and signature checks). ---
export function validateAssetFile(buffer, mimeType) {
  const reasons = [];
  if (buffer.length === 0) reasons.push('File is empty.');
  if (!mimeType || !ALLOWED_MEDIA_LIBRARY_MIME.has(mimeType)) {
    reasons.push(`"${mimeType || 'unknown'}" is not a Media Library-supported MIME type -- this file cannot be uploaded through the existing upload endpoint regardless of content-owner approval.`);
  } else {
    if (buffer.length > MAX_FILE_BYTES) reasons.push(`File exceeds the ${MAX_FILE_BYTES / (1024 * 1024)}MB Media Library upload limit.`);
    if (!matchesDeclaredFileType(mimeType, buffer)) reasons.push(`File content does not match its declared type "${mimeType}".`);
  }
  return { ok: reasons.length === 0, reasons };
}

// --- Verified lossless-recompression candidates ----------------------------
// Keyed by the ORIGINAL file's own content hash so this registry only ever
// applies to the exact bytes it was verified against -- never a filename or
// URL match, which could silently misapply to an unrelated file. Each entry
// was produced by re-encoding with sharp's PNG writer at maximum zlib
// compression (same decoded pixels, denser compressed stream only -- no
// resize, no format change, no quality loss) and independently re-verified
// by decoding both files to raw pixels and comparing them byte-for-byte.
// The original file itself is never modified; this only ever ADDS a
// separate, smaller, upload-eligible copy for assets that exceed the Media
// Library's size limit purely due to weak PNG compression.
export const LOSSLESS_OPTIMIZED_CANDIDATES = new Map([
  [
    '389bcde4da8104c3a9967a35d478906f4b65ea03430c6efde7acc929c4e941bc',
    { localFile: 'E:\\vyoma-migration-backups\\media-migration-ledger\\optimized\\Yogas-in-Bhagavad-Gita-at-Yogavijnana-on-Jul-20th-Aug11th-2024-LOSSLESS-OPTIMIZED.png', method: 'sharp PNG re-encode, compressionLevel=9, effort=10, adaptiveFiltering=true -- pixel-identical, verified by decode-and-compare' },
  ],
]);

// Looks up an original file's content hash in LOSSLESS_OPTIMIZED_CANDIDATES
// and, if present and the optimized file genuinely exists on disk, returns
// its own independently-recomputed hash/size (never trusts a stale value --
// re-reads and re-hashes the candidate file every time). Returns all-empty
// columns for every asset without a registered candidate.
//
// `candidates` defaults to the real, production registry above -- the
// optional second parameter exists solely so tests can inject an isolated,
// portable fixture (a temp file + a throwaway Map) instead of depending on
// the real candidate's machine-local path, which only ever exists on the
// Windows workstation that produced it and is absent on CI. Production
// behavior, including the exists-on-disk and hash-integrity checks, is
// unchanged either way.
export function optimizedCandidateColumnsFor(originalSha256, candidates = LOSSLESS_OPTIMIZED_CANDIDATES) {
  const candidate = candidates.get(String(originalSha256).toLowerCase());
  if (!candidate || !fs.existsSync(candidate.localFile)) {
    return { OptimizedLocalFile: '', OptimizedSHA256: '', OptimizedSizeBytes: '', OptimizedMethod: '' };
  }
  const optimizedBuffer = fs.readFileSync(candidate.localFile);
  return {
    OptimizedLocalFile: candidate.localFile,
    OptimizedSHA256: sha256Hex(optimizedBuffer),
    OptimizedSizeBytes: String(optimizedBuffer.length),
    OptimizedMethod: candidate.method,
  };
}

function sanitizeFilenameFromUrl(url) {
  const u = new URL(url);
  const base = path.basename(decodeURIComponent(u.pathname)) || 'file';
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 10);
  return `${hash}-${base.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

export async function downloadToFile(url, destPath, { fetchImpl = fetch } = {}) {
  const res = await fetchImpl(url, { redirect: 'follow' });
  if (res.status !== 200) {
    return { ok: false, reason: `HTTP ${res.status} fetching ${url}` };
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buffer);
  return { ok: true, buffer };
}

export async function main({ download = process.argv.includes('--download') } = {}) {
  console.log('='.repeat(72));
  console.log(`Media Inventory -- mode: ${download ? 'EXTRACT + REUSE + DOWNLOAD MISSING' : 'EXTRACT + REUSE ONLY (dry-run)'}`);
  console.log('='.repeat(72));

  const { refs, missingScripts } = extractAllReferences();

  const awardsRefs = await extractAwardsReferences();
  console.log(`[OK] ${awardsRefs.length} Awards reference(s) extracted directly from leadership-awards-images-migration.mjs's AWARDS_IMAGES export (Leadership/Core Team excluded).`);

  // Known, independently-confirmed SHA-256 of testimonial-final-approved-manifest.json
  // -- also exported as EXPECTED_MANIFEST_SHA256 by testimonial-final-migration.mjs
  // itself; duplicated here as a literal so this read-only inventory script
  // never needs to import that migration script's own live-connection code path.
  const TESTIMONIAL_MANIFEST_SHA256 = '772a8c146d8efd5052f4c9e1298b0743812918a9d23dcc770c3e7ad2256c2621';
  const { refs: testimonialRefs, blocked: testimonialBlocked } = extractTestimonialReferences(undefined, TESTIMONIAL_MANIFEST_SHA256);
  if (testimonialBlocked) console.error(`[BLOCKED] Testimonials: ${testimonialBlocked}`);
  else console.log(`[OK] ${testimonialRefs.length} Testimonials reference(s) recovered from the SHA-256-verified approved manifest (supersedes the 7-entry inline map).`);

  refs.push(...awardsRefs, ...testimonialRefs);

  if (missingScripts.length) {
    console.error(`[WARNING] ${missingScripts.length} expected script(s) not found: ${missingScripts.join(', ')}`);
  }
  console.log(`\n[OK] ${refs.length} total media reference(s) extracted.`);

  const byUrl = deduplicateByUrl(refs);
  console.log(`[OK] ${byUrl.size} unique original URL(s) after URL-level deduplication.`);

  const { byUrl: blogManifestByUrl } = loadBlogManifest();

  fs.mkdirSync(ORIGINALS_DIR, { recursive: true });

  const assetHeader = ['OriginalURL', 'MediaType', 'ReuseSource', 'LocalFile', 'SHA256', 'SizeBytes', 'ValidationStatus', 'ValidationNotes', 'OptimizedLocalFile', 'OptimizedSHA256', 'OptimizedSizeBytes', 'OptimizedMethod'];
  const referenceHeader = ['Section', 'ContentType', 'SourceScript', 'RecordIdentifier', 'RecordIdentifierConfidence', 'FieldPath', 'OriginalURL', 'AssetSHA256'];

  const assetRows = [];
  const referenceRows = [];
  const seenHashes = new Map(); // sha256 -> first OriginalURL (cross-section duplicate-by-content detection)
  let reusedExisting = 0;
  let newlyDownloaded = 0;
  let missingOrFailed = 0;

  for (const [url, urlRefs] of byUrl) {
    const mimeType = mimeTypeForUrl(url);
    let localFile = null;
    let reuseSource = 'none';

    const blogLocal = resolveLocalBlogFile(blogManifestByUrl.get(url));
    if (blogLocal) {
      localFile = blogLocal;
      reuseSource = 'existing-blog-local-media';
    } else {
      const candidate = path.join(ORIGINALS_DIR, sanitizeFilenameFromUrl(url));
      if (fs.existsSync(candidate)) {
        localFile = candidate;
        reuseSource = 'already-in-media-migration-ledger';
      }
    }

    let buffer = null;
    let validation = { ok: null, reasons: ['Not downloaded in this run (dry-run mode).'] };

    if (localFile) {
      buffer = fs.readFileSync(localFile);
      reusedExisting += 1;
    } else if (download) {
      const destPath = path.join(ORIGINALS_DIR, sanitizeFilenameFromUrl(url));
      const result = await downloadToFile(url, destPath);
      if (result.ok) {
        localFile = destPath;
        buffer = result.buffer;
        reuseSource = 'downloaded-this-run';
        newlyDownloaded += 1;
      } else {
        missingOrFailed += 1;
        assetRows.push({ OriginalURL: url, MediaType: mimeType || 'unknown', ReuseSource: 'download-failed', LocalFile: '', SHA256: '', SizeBytes: '', ValidationStatus: 'FAILED', ValidationNotes: result.reason });
        for (const r of urlRefs) referenceRows.push({ Section: r.section, ContentType: r.contentType, SourceScript: r.sourceScript, RecordIdentifier: r.recordIdentifier || '', RecordIdentifierConfidence: r.recordIdentifierConfidence, FieldPath: 'requires live reconciliation', OriginalURL: url, AssetSHA256: '' });
        continue;
      }
    } else {
      missingOrFailed += 1;
    }

    if (buffer) {
      validation = validateAssetFile(buffer, mimeType);
      const sha256 = sha256Hex(buffer);
      if (seenHashes.has(sha256) && seenHashes.get(sha256) !== url) {
        validation.reasons.push(`Identical content already seen under a different URL: ${seenHashes.get(sha256)}`);
      } else {
        seenHashes.set(sha256, url);
      }
      const optimizedColumns = optimizedCandidateColumnsFor(sha256);
      assetRows.push({
        OriginalURL: url,
        MediaType: mimeType || 'unknown',
        ReuseSource: reuseSource,
        LocalFile: localFile,
        SHA256: sha256,
        SizeBytes: String(buffer.length),
        ValidationStatus: validation.ok ? 'VALID' : 'INVALID',
        ValidationNotes: validation.reasons.join('; '),
        ...optimizedColumns,
      });
      for (const r of urlRefs) {
        referenceRows.push({ Section: r.section, ContentType: r.contentType, SourceScript: r.sourceScript, RecordIdentifier: r.recordIdentifier || '', RecordIdentifierConfidence: r.recordIdentifierConfidence, FieldPath: 'requires live reconciliation', OriginalURL: url, AssetSHA256: sha256 });
      }
    } else {
      assetRows.push({ OriginalURL: url, MediaType: mimeType || 'unknown', ReuseSource: 'not-yet-available', LocalFile: '', SHA256: '', SizeBytes: '', ValidationStatus: 'PENDING', ValidationNotes: 'Re-run with --download to fetch this file.' });
      for (const r of urlRefs) referenceRows.push({ Section: r.section, ContentType: r.contentType, SourceScript: r.sourceScript, RecordIdentifier: r.recordIdentifier || '', RecordIdentifierConfidence: r.recordIdentifierConfidence, FieldPath: 'requires live reconciliation', OriginalURL: url, AssetSHA256: '' });
    }
  }

  writeCsvAtomic(ASSET_MAPPING_PATH, assetHeader, assetRows);
  writeCsvAtomic(REFERENCE_MAPPING_PATH, referenceHeader, referenceRows);

  const imageCount = assetRows.filter((r) => isImageMime(r.MediaType)).length;
  const pdfCount = assetRows.filter((r) => r.MediaType === 'application/pdf').length;
  const otherDocCount = assetRows.length - imageCount - pdfCount;

  console.log('\n--- Summary ---');
  console.log(`Unique assets:          ${assetRows.length}`);
  console.log(`  Images:               ${imageCount}`);
  console.log(`  PDFs:                 ${pdfCount}`);
  console.log(`  Other documents:      ${otherDocCount}`);
  console.log(`Reused existing files:  ${reusedExisting}`);
  console.log(`Newly downloaded:       ${newlyDownloaded}`);
  console.log(`Missing/failed/pending: ${missingOrFailed}`);
  console.log(`Total CMS references:   ${referenceRows.length}`);
  console.log(`\nAsset mapping:     ${ASSET_MAPPING_PATH}`);
  console.log(`Reference mapping: ${REFERENCE_MAPPING_PATH}`);

  return { assetRows, referenceRows, reusedExisting, newlyDownloaded, missingOrFailed, missingScripts };
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('\nUNEXPECTED ERROR:', err.message);
    process.exitCode = 1;
  });
}
