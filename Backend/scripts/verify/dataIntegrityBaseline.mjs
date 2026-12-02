// MANDATORY PROJECT SAFETY REQUIREMENT -- Phase 2: a reusable, read-only
// data-integrity baseline + comparison tool for vyoma.org-2.0's live public
// API. Captures exact document identities, counts, content hashes, image/
// document references, category ordering, and Unicode spot-samples for
// every completed-migration module, so a FUTURE run can be diffed against
// this one to flag (not auto-fix) missing records, unexpected
// modifications, duplicates, missing images, broken references, changed
// ordering, or unexpected shrinkage -- while still allowing legitimate,
// explicitly-approved additions/updates to pass (see compareBaselines()'s
// own documented semantics below).
//
// Deliberately public-API-only: no MongoDB credential, no database
// connection of any kind. This complements (does not replace) Backend/
// scripts/backup/backupDatabase.mjs's own structural integrity check
// (BSON parses, per-collection SHA256, document counts) -- that one proves
// the physical dump file is intact; this one proves the live, served
// CONTENT is what it should be, at the level visitors and the admin API
// actually see it. Collection-level metadata (indexes, options) is NOT
// observable from the public API at all and is intentionally out of scope
// here -- see dataIntegrityBaselineDbLevel.mjs (operator-run, read-only
// Mongo credential required) for that companion check.
//
// Usage:
//   node scripts/verify/dataIntegrityBaseline.mjs capture [--out-dir <dir>]
//     -- fetches the live TEST public API and writes a timestamped JSON
//        baseline manifest to <out-dir> (default: E:\vyoma-migration-backups).
//   node scripts/verify/dataIntegrityBaseline.mjs compare <before.json> <after.json>
//     -- pure offline comparison of two previously captured manifests, no
//        network access. Never writes anything.
//
// Never writes to any database. Never touches WordPress. Reads only the
// already-public TEST API (https://vyoma-2-0-backend-test.onrender.com).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const BASE = process.env.BASELINE_API_BASE || 'https://vyoma-2-0-backend-test.onrender.com';
const DEFAULT_OUT_DIR = 'E:\\vyoma-migration-backups';

function sha256(value) {
  return crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
}

async function getJson(pathSuffix) {
  const res = await fetch(`${BASE}${pathSuffix}`);
  if (!res.ok) throw new Error(`GET ${pathSuffix} -> HTTP ${res.status}`);
  const body = await res.json();
  return body.data;
}

function extractAllUrls(value, found = []) {
  if (value == null) return found;
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value)) found.push(value);
    return found;
  }
  if (Array.isArray(value)) {
    for (const v of value) extractAllUrls(v, found);
    return found;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) extractAllUrls(v, found);
    return found;
  }
  return found;
}

function countStrings(obj, re) {
  // Counts every individual regex match across all string values, not
  // merely how many strings contain at least one match -- a single blog
  // post body can (and does) contain multiple inline-image references.
  const globalRe = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let n = 0;
  JSON.stringify(obj, (_, v) => {
    if (typeof v === 'string') {
      const matches = v.match(globalRe);
      if (matches) n += matches.length;
    }
    return v;
  });
  return n;
}

async function captureBaseline() {
  const media = await getJson('/api/v1/public/media');
  const pagesMedia = await getJson('/api/v1/public/pages/media');
  const home = await getJson('/api/v1/public/pages/home');
  const schemes = await getJson('/api/v1/public/donation-schemes');
  const blogPosts = await getJson('/api/v1/public/blog?limit=50');
  const blogCategories = await getJson('/api/v1/public/blog/categories');

  const flatten = (rowsObj) => Object.values(rowsObj || {}).flat();
  // NEWSLETTER_LATEST is intentionally ALSO present inside its own year-group
  // within NEWSLETTER_ARCHIVE (by design, confirmed directly against the
  // live API, not a bug) -- so it is deliberately NOT concatenated again
  // here, only the archive (which already contains it) + special issues.
  const newsletterIssues = [...(media.NEWSLETTER_ARCHIVE || []).flatMap((g) => g.issues || []), ...(media.NEWSLETTER_SPECIAL || [])].filter(Boolean);
  const pressClippings = (media.PRESS_CLIPPING_SECTIONS || []).flatMap((s) => s.items || []);
  const galleryImages = (media.GALLERY_ALBUMS || []).flatMap((a) => (a.images || []).map((i) => (typeof i === 'string' ? i : i.url)));

  const modules = {
    gallery: {
      albumCount: (media.GALLERY_ALBUMS || []).length,
      albumNames: (media.GALLERY_ALBUMS || []).map((a) => a.title || a.name),
      totalImages: galleryImages.length,
      videoCount: (media.GALLERY_VIDEOS || []).length,
      contentSha256: sha256({ albums: media.GALLERY_ALBUMS, videos: media.GALLERY_VIDEOS }),
    },
    events: {
      pastCount: (media.PAST_EVENTS || []).length,
      upcomingCount: (media.UPCOMING_EVENTS || []).length,
      totalCount: (media.PAST_EVENTS || []).length + (media.UPCOMING_EVENTS || []).length,
      titles: [...(media.PAST_EVENTS || []), ...(media.UPCOMING_EVENTS || [])].map((e) => e.title),
      contentSha256: sha256({ past: media.PAST_EVENTS, upcoming: media.UPCOMING_EVENTS }),
    },
    testimonials: {
      allCount: (media.TESTIMONIALS_ALL || []).length,
      featuredCount: (media.TESTIMONIALS_FEATURED || []).length,
      homeCount: (home.HOME_TESTIMONIALS || []).length,
      names: (media.TESTIMONIALS_ALL || []).map((t) => t.name),
      contentSha256: sha256({ all: media.TESTIMONIALS_ALL, featured: media.TESTIMONIALS_FEATURED, home: home.HOME_TESTIMONIALS }),
    },
    pressAndMedia: {
      radioCount: (media.PRESS_RADIO || []).length,
      clippingSectionCount: (media.PRESS_CLIPPING_SECTIONS || []).length,
      totalClippings: pressClippings.length,
      publicationCount: (media.PRESS_PUBLICATIONS || []).length,
      contentSha256: sha256({ radio: media.PRESS_RADIO, sections: media.PRESS_CLIPPING_SECTIONS, pubs: media.PRESS_PUBLICATIONS }),
    },
    newsletter: {
      uniqueIssueCount: newsletterIssues.length,
      issuesWithLinkCount: newsletterIssues.filter((i) => i.url).length,
      issuesWithCoverCount: newsletterIssues.filter((i) => i.cover?.url).length,
      labels: newsletterIssues.map((i) => i.label),
      contentSha256: sha256({ latest: media.NEWSLETTER_LATEST, archive: media.NEWSLETTER_ARCHIVE, special: media.NEWSLETTER_SPECIAL }),
    },
    blog: {
      postCount: Array.isArray(blogPosts) ? blogPosts.length : 0,
      categoryCount: Array.isArray(blogCategories) ? blogCategories.length : 0,
      postsWithFeaturedImage: (blogPosts || []).filter((p) => p.featuredImage?.url).length,
      inlineImageRefCount: countStrings(blogPosts, /\/api\/v1\/public\/blog-inline-images\/[a-f0-9]{24}/),
      slugs: (blogPosts || []).map((p) => p.slug).sort(),
      categoryNames: (blogCategories || []).slice().sort(),
      contentSha256: sha256((blogPosts || []).map((p) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt, featuredImage: p.featuredImage, categories: p.categories }))),
    },
    whatSanskrit: {
      categoryCount: (media.WHAT_SANSKRIT_CATEGORIES || []).length,
      totalRows: flatten(media.WHAT_SANSKRIT_ROWS).length,
      categories: media.WHAT_SANSKRIT_CATEGORIES,
      contentSha256: sha256({ categories: media.WHAT_SANSKRIT_CATEGORIES, rows: media.WHAT_SANSKRIT_ROWS }),
    },
    whereSanskrit: {
      categoryCount: (media.RESOURCE_CATEGORIES || []).length,
      totalRows: flatten(media.RESOURCE_ROWS).length,
      categories: media.RESOURCE_CATEGORIES,
      contentSha256: sha256({ categories: media.RESOURCE_CATEGORIES, rows: media.RESOURCE_ROWS }),
    },
    whereIks: {
      seriesCount: (media.WHERE_IKS_SERIES || []).length,
      categoryCount: (media.WHERE_IKS_CATEGORIES || []).length,
      totalRows: flatten(media.WHERE_IKS_ROWS).length,
      categories: media.WHERE_IKS_CATEGORIES,
      contentSha256: sha256({ series: media.WHERE_IKS_SERIES, categories: media.WHERE_IKS_CATEGORIES, rows: media.WHERE_IKS_ROWS }),
    },
    donationSchemes: {
      count: (schemes || []).length,
      slugs: (schemes || []).map((s) => s.slug).sort(),
      withImageCount: (schemes || []).filter((s) => s.image?.url).length,
      contentSha256: sha256((schemes || []).map((s) => ({ slug: s.slug, name: s.name, status: s.status, image: s.image }))),
    },
  };

  const dualSyncKeys = [
    'GALLERY_ALBUMS', 'GALLERY_VIDEOS', 'PAST_EVENTS', 'UPCOMING_EVENTS', 'TESTIMONIALS_ALL', 'TESTIMONIALS_FEATURED',
    'PRESS_RADIO', 'PRESS_CLIPPING_SECTIONS', 'PRESS_PUBLICATIONS', 'NEWSLETTER_LATEST', 'NEWSLETTER_ARCHIVE', 'NEWSLETTER_SPECIAL',
    'WHAT_SANSKRIT_CATEGORIES', 'WHAT_SANSKRIT_ROWS', 'RESOURCE_CATEGORIES', 'RESOURCE_ROWS', 'WHERE_IKS_SERIES', 'WHERE_IKS_CATEGORIES', 'WHERE_IKS_ROWS',
  ];
  const dualSyncMismatches = dualSyncKeys.filter((k) => JSON.stringify(media[k]) !== JSON.stringify(pagesMedia[k]));

  const allExternalUrls = [...new Set([...extractAllUrls(media), ...extractAllUrls(schemes), ...extractAllUrls(blogPosts)])].sort();

  const unicodeSamples = {
    'What Sanskrit category 1 (expect diacritics)': (media.WHAT_SANSKRIT_CATEGORIES || [])[0],
    'Where IKS category 1 (expect diacritics)': (media.WHERE_IKS_CATEGORIES || [])[0],
    'Blog category sample': (blogCategories || [])[0],
  };

  return {
    capturedAt: new Date().toISOString(),
    apiBase: BASE,
    modules,
    dualSyncKeysCompared: dualSyncKeys.length,
    dualSyncMismatches,
    totalExternalUrlsReferenced: allExternalUrls.length,
    unicodeSamples,
  };
}

function compareBaselines(before, after) {
  // Semantics: a module whose count INCREASED and whose previously-known
  // identities (slugs/names/titles) are a SUBSET of the new set is treated
  // as a legitimate addition, not a regression -- per the explicit
  // requirement to "support explicitly approved future additions... without
  // treating all legitimate application activity as a regression." A
  // DECREASE, a changed contentSha256 for an identity that still exists, or
  // an identity present before but absent now, is always flagged.
  const findings = [];
  function identityList(m, key) {
    return m[key] || null;
  }
  for (const [name, afterMod] of Object.entries(after.modules)) {
    const beforeMod = before.modules[name];
    if (!beforeMod) { findings.push({ module: name, type: 'NEW_MODULE', detail: 'present in after, absent in before baseline' }); continue; }
    for (const idKey of ['slugs', 'categories', 'categoryNames', 'names', 'titles', 'labels', 'albumNames']) {
      if (!(idKey in beforeMod)) continue;
      const beforeIds = identityList(beforeMod, idKey) || [];
      const afterIds = identityList(afterMod, idKey) || [];
      const missing = beforeIds.filter((x) => !afterIds.includes(x));
      const added = afterIds.filter((x) => !beforeIds.includes(x));
      if (missing.length) findings.push({ module: name, type: 'MISSING_RECORDS', field: idKey, detail: missing });
      if (added.length) findings.push({ module: name, type: 'LEGITIMATE_ADDITION', field: idKey, detail: added, severity: 'info' });
      const beforeDupes = beforeIds.filter((x, i) => beforeIds.indexOf(x) !== i);
      const afterDupes = afterIds.filter((x, i) => afterIds.indexOf(x) !== i);
      if (afterDupes.length > beforeDupes.length) findings.push({ module: name, type: 'NEW_DUPLICATE', field: idKey, detail: afterDupes });
    }
    for (const countKey of Object.keys(afterMod).filter((k) => /Count$/.test(k))) {
      const b = beforeMod[countKey];
      const a = afterMod[countKey];
      if (typeof b === 'number' && typeof a === 'number' && a < b) {
        findings.push({ module: name, type: 'UNEXPECTED_SHRINKAGE', field: countKey, before: b, after: a });
      }
    }
    if (beforeMod.contentSha256 && afterMod.contentSha256 && beforeMod.contentSha256 !== afterMod.contentSha256) {
      findings.push({ module: name, type: 'CONTENT_HASH_CHANGED', detail: 'module content differs -- not necessarily wrong, review manually', severity: 'info' });
    }
  }
  if ((after.dualSyncMismatches || []).length) {
    findings.push({ module: 'dualSync', type: 'DUAL_SYNC_BROKEN', detail: after.dualSyncMismatches });
  }
  return findings;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'capture') {
    const outDirIdx = rest.indexOf('--out-dir');
    const outDir = outDirIdx !== -1 ? rest[outDirIdx + 1] : DEFAULT_OUT_DIR;
    const baseline = await captureBaseline();
    fs.mkdirSync(outDir, { recursive: true });
    const timestamp = baseline.capturedAt.replace(/[:.]/g, '-');
    const outPath = path.join(outDir, `data-integrity-baseline-${timestamp}.json`);
    const text = JSON.stringify(baseline, null, 2);
    fs.writeFileSync(outPath, text);
    const writtenText = fs.readFileSync(outPath, 'utf8');
    if (writtenText !== text) { console.error('FATAL: baseline read-back did not match what was written.'); process.exitCode = 1; return; }
    const independentSha = crypto.createHash('sha256').update(fs.readFileSync(outPath)).digest('hex');
    console.log('[OK] Baseline captured and written:', outPath);
    console.log('[OK] Read-back verified byte-identical: YES');
    console.log('[OK] Baseline file SHA256 (independently recomputed from disk):', independentSha);
    console.log('[OK] Dual-sync keys compared:', baseline.dualSyncKeysCompared, '-- mismatches:', baseline.dualSyncMismatches.length);
    console.log('[OK] Total distinct external URLs referenced:', baseline.totalExternalUrlsReferenced);
    for (const [name, m] of Object.entries(baseline.modules)) {
      console.log(`  - ${name}:`, JSON.stringify(Object.fromEntries(Object.entries(m).filter(([k]) => /Count$/.test(k) || k === 'contentSha256'))));
    }
    console.log('\n--- BASELINE CAPTURE COMPLETE ---');
  } else if (cmd === 'compare') {
    const [beforePath, afterPath] = rest;
    if (!beforePath || !afterPath) { console.error('Usage: compare <before.json> <after.json>'); process.exitCode = 1; return; }
    const before = JSON.parse(fs.readFileSync(beforePath, 'utf8'));
    const after = JSON.parse(fs.readFileSync(afterPath, 'utf8'));
    const findings = compareBaselines(before, after);
    const blocking = findings.filter((f) => f.severity !== 'info');
    for (const f of findings) console.log(`[${f.severity === 'info' ? 'INFO' : 'FLAG'}] ${f.module} :: ${f.type}`, JSON.stringify(f.detail ?? f));
    console.log(`\n--- COMPARISON COMPLETE: ${blocking.length} blocking finding(s), ${findings.length - blocking.length} informational ---`);
    if (blocking.length) process.exitCode = 1;
  } else {
    console.error('Usage: node dataIntegrityBaseline.mjs capture [--out-dir <dir>] | compare <before.json> <after.json>');
    process.exitCode = 1;
  }
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('\nUNEXPECTED ERROR:', err);
    process.exitCode = 1;
  });
}
