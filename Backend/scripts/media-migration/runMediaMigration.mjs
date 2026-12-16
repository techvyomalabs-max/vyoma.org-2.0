#!/usr/bin/env node
// Media migration runner for the "Vyoma-Complete-Media-Migration" package
// (216 files + upload/cms/blog manifests). Moves legacy vyoma.org media to
// S3/CloudFront through the site's own Admin API, then repoints the CMS,
// blog and donation-scheme references at the new CloudFront URLs.
//
// Talks ONLY to the Admin API (no MongoDB or AWS credentials needed), with
// the same admin login the website uses. Every stage is separate and must be
// started explicitly:
//
//   check    read-only. Verifies the package checksums, logs in, and reports
//            what each later stage would do. Writes nothing to the site.
//   upload   uploads each file once (POST /admin/media), verifies the
//            returned CloudFront URL byte-for-byte (status, type, size,
//            SHA-256), and records it in upload-results.csv. Re-running
//            resumes: files already in the Media Library are reused, never
//            uploaded twice.
//   draft    saves DRAFTS only: CMS pages (twin pages/media + media kept
//            identical) and blog posts (featured image + inline <img src>).
//            Published content is unchanged. Snapshots every document first.
//   build-render-package  read-only. Finds blog images linked to the Render
//            TEST backend (an earlier import's absolute links), downloads each
//            one from THIS site's own API, and writes a ready package +
//            manifests to --package for the four stages above.
//   publish  re-checks each draft is exactly the expected change, then
//            publishes it, and updates the donation-scheme images (schemes
//            have no draft stage). Snapshots every document first.
//
// Usage (from the Backend folder):
//   node scripts/media-migration/runMediaMigration.mjs check   --package <extracted ZIP folder>
//   node scripts/media-migration/runMediaMigration.mjs upload  --package <...>
//   node scripts/media-migration/runMediaMigration.mjs draft   --package <...>
//   node scripts/media-migration/runMediaMigration.mjs publish --package <...>
// Options: --work <folder> (default: <package>/../media-migration-work)
//
// The admin email/password (and MFA code) are asked for interactively and
// never stored or printed. Needs Node 20+.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  parseCsv,
  toCsv,
  sha256Hex,
  sameJson,
  parseContentPath,
  getAt,
  applyUrlUpdates,
  diffPaths,
  replaceImgSrc,
  replaceAnchorHref,
  sameLegacyUrl,
  findRenderInlineImageUrls,
  sniffImageType,
} from './migrationCore.mjs';

// The production site's API and CDN. Deliberately fixed so the script can't
// be pointed at another server by accident. The only override is a local
// 127.0.0.1 server, used by this script's own automated test.
const LOCAL_TEST_RE = /^http:\/\/127\.0\.0\.1:\d+$/;
const LOCAL_TEST = LOCAL_TEST_RE.test(process.env.MEDIA_MIGRATION_LOCAL_TEST_ORIGIN || '');
const API_BASE = LOCAL_TEST ? `${process.env.MEDIA_MIGRATION_LOCAL_TEST_ORIGIN}/api/v1` : 'https://api.new.vyoma.org/api/v1';
const CDN_ORIGIN = LOCAL_TEST ? `${process.env.MEDIA_MIGRATION_LOCAL_TEST_ORIGIN}/cdn` : 'https://d212p1v4mp4t9l.cloudfront.net';

// Admin uploads are limited to 60 per 15 minutes per user. Start one at most
// every 16 s (56 per 15 min) to stay safely under it.
const UPLOAD_INTERVAL_MS = LOCAL_TEST ? 0 : 16_000;
const TWIN_TYPES = ['pages/media', 'media'];
const RESULT_COLUMNS = [
  'AssetID',
  'OriginalURL',
  'PackageFilename',
  'SHA256',
  'S3Key',
  'CloudFrontURL',
  'MediaID',
  'UploadStatus',
  'VerificationStatus',
];

// --- small utilities -----------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
function fail(msg) {
  console.error(`\nSTOPPED: ${msg}`);
  process.exit(1);
}
function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function parseArgs(argv) {
  const [stage, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--package') opts.package = rest[++i];
    else if (rest[i] === '--work') opts.work = rest[++i];
    else fail(`Unknown option "${rest[i]}".`);
  }
  if (!['check', 'upload', 'draft', 'publish', 'build-render-package'].includes(stage)) {
    fail('First argument must be one of: check, upload, draft, publish, build-render-package.');
  }
  if (!opts.package) fail('--package <folder> is required.');
  opts.package = path.resolve(opts.package);
  opts.work = path.resolve(opts.work || path.join(opts.package, '..', 'media-migration-work'));
  return { stage, opts };
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.startsWith(question)) rl.output.write(question);
        else rl.output.write('*');
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

// --- package ---------------------------------------------------------------

function loadPackage(dir) {
  const read = (f) => {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) fail(`${f} not found in ${dir}. Point --package at the extracted ZIP folder.`);
    return parseCsv(fs.readFileSync(p, 'utf8'));
  };
  const uploads = read('upload-manifest.csv');
  const checksums = read('checksum-manifest.csv');
  const cms = read('cms-reference-manifest.csv');
  const blog = read('blog-reference-manifest.csv');
  const template = read('upload-results-template.csv');

  log(`Verifying ${checksums.length} files against checksum-manifest.csv ...`);
  const bad = [];
  for (const r of checksums) {
    const p = path.join(dir, r.PackageFilename);
    if (!fs.existsSync(p)) {
      bad.push(`${r.PackageFilename}: missing`);
      continue;
    }
    const buf = fs.readFileSync(p);
    if (buf.length !== Number(r.SizeBytes) || sha256Hex(buf) !== r.SHA256.toUpperCase()) bad.push(`${r.PackageFilename}: checksum/size mismatch`);
  }
  if (bad.length) fail(`Package verification failed:\n  ${bad.join('\n  ')}`);
  log(`  all ${checksums.length} files OK`);

  const uploadByFile = new Map(uploads.map((u) => [u.PackageFilename, u]));
  for (const r of [...cms, ...blog]) {
    if (!uploadByFile.has(r.PackageFilename)) fail(`Reference to ${r.PackageFilename} has no upload-manifest row.`);
  }
  return { uploads, uploadByFile, cms, blog, template };
}

// --- results file -----------------------------------------------------------------

function resultsPath(work) {
  return path.join(work, 'upload-results.csv');
}

function loadResults(work, template) {
  const p = resultsPath(work);
  const rows = fs.existsSync(p) ? parseCsv(fs.readFileSync(p, 'utf8')) : template.map((r) => ({ ...r }));
  return new Map(rows.map((r) => [r.PackageFilename, r]));
}

function saveResults(work, results) {
  fs.mkdirSync(work, { recursive: true });
  const p = resultsPath(work);
  fs.writeFileSync(`${p}.tmp`, toCsv([...results.values()], RESULT_COLUMNS));
  fs.renameSync(`${p}.tmp`, p);
}

function cdnUrlFor(results, file) {
  const r = results.get(file);
  return r && r.VerificationStatus === 'VERIFIED' && r.CloudFrontURL ? r.CloudFrontURL : null;
}

// --- API session ---------------------------------------------------------------

class Session {
  constructor() {
    this.accessToken = null;
    this.refreshCookie = null;
  }

  captureCookie(res) {
    const all = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of all) {
      const m = /^vyoma_refresh=([^;]*)/.exec(c);
      if (m) this.refreshCookie = m[1];
    }
  }

  async login() {
    log(`\nLog in to ${API_BASE} with an admin account (nothing is saved).`);
    const email = LOCAL_TEST ? process.env.MEDIA_MIGRATION_LOCAL_TEST_EMAIL : await ask('Admin email: ');
    const password = LOCAL_TEST ? process.env.MEDIA_MIGRATION_LOCAL_TEST_PASSWORD : await ask('Password: ', { hidden: true });
    let res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    let body = await res.json().catch(() => ({}));
    if (!res.ok) fail(`Login failed (${res.status} ${body.code || ''}).`);
    if (body.data?.mfaEnrollmentRequired) fail('This account must finish MFA setup in the website first.');
    if (body.data?.mfaRequired) {
      const code = await ask('Authenticator code: ');
      res = await fetch(`${API_BASE}/auth/login/mfa`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mfaToken: body.data.mfaToken, code }),
      });
      body = await res.json().catch(() => ({}));
      if (!res.ok) fail(`MFA failed (${res.status} ${body.code || ''}).`);
    }
    this.captureCookie(res);
    this.accessToken = body.data?.accessToken;
    if (!this.accessToken) fail('Login did not return a session.');
    log(`Logged in as ${body.data.user?.email} (${body.data.user?.roleKey}).`);
  }

  async refresh() {
    if (!this.refreshCookie) return false;
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { cookie: `vyoma_refresh=${this.refreshCookie}` },
    });
    if (!res.ok) return false;
    this.captureCookie(res);
    const body = await res.json().catch(() => ({}));
    this.accessToken = body.data?.accessToken || null;
    return Boolean(this.accessToken);
  }

  // A 401 means the request was rejected before doing anything, so it is
  // always safe to refresh the session and send the same request once more.
  async request(method, urlPath, { json, form } = {}) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const headers = { authorization: `Bearer ${this.accessToken}` };
      let body;
      if (json !== undefined) {
        headers['content-type'] = 'application/json';
        body = JSON.stringify(json);
      } else if (form) body = form();
      const res = await fetch(`${API_BASE}${urlPath}`, { method, headers, body });
      if (res.status === 401 && attempt === 0 && (await this.refresh())) continue;
      const parsed = await res.json().catch(() => ({}));
      return { status: res.status, ok: res.ok, body: parsed };
    }
    return { status: 401, ok: false, body: { code: 'UNAUTHENTICATED' } };
  }

  async get(urlPath) {
    const r = await this.request('GET', urlPath);
    if (!r.ok) fail(`GET ${urlPath} -> ${r.status} ${r.body.code || ''} ${r.body.message || ''}`);
    return r.body.data;
  }
}

// --- CDN verification ----------------------------------------------------------

async function verifyCdn(url, uploadRow) {
  if (!url || !url.startsWith(`${CDN_ORIGIN}/media/`)) return `URL is not on ${CDN_ORIGIN}/media/`;
  let res;
  try {
    res = await fetch(url, { cache: 'no-store' });
  } catch (e) {
    return `fetch failed (${e.message})`;
  }
  if (res.status !== 200) return `HTTP ${res.status}`;
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (type !== uploadRow.MimeType.toLowerCase()) return `content-type ${type}, expected ${uploadRow.MimeType}`;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length !== Number(uploadRow.SizeBytes)) return `size ${buf.length}, expected ${uploadRow.SizeBytes}`;
  if (sha256Hex(buf) !== uploadRow.SHA256.toUpperCase()) return 'SHA-256 mismatch';
  return null;
}

// --- reference planning ---------------------------------------------------------

function groupCmsByType(cms) {
  const byType = new Map();
  for (const r of cms) {
    if (r.Collection === 'donationschemes') continue;
    if (!byType.has(r.Collection)) byType.set(r.Collection, []);
    byType.get(r.Collection).push(r);
  }
  return byType;
}

function schemeRows(cms) {
  return cms
    .filter((r) => r.Collection === 'donationschemes')
    .map((r) => {
      const m = /^donationSchemes\.([a-z0-9-]+)\.image\.url$/.exec(r.ExactFieldPath);
      if (!m) fail(`Unexpected donation scheme path "${r.ExactFieldPath}".`);
      return { ...r, slug: m[1] };
    });
}

// newUrlFor: (packageFilename) => url | null. When a URL is not known yet
// (check stage, before upload) a placeholder is used so the plan can still
// be computed and every path verified.
function planContentDoc(type, rows, data, newUrlFor) {
  const updates = rows.map((r) => ({
    segs: parseContentPath(type, r.ExactFieldPath),
    originalUrl: r.OriginalURL,
    newUrl: newUrlFor(r.PackageFilename) || `pending:${r.PackageFilename}`,
    label: `${r.ExactFieldPath} (${r.DocumentIdentifier})`,
    file: r.PackageFilename,
  }));
  const missingUrls = updates.filter((u) => u.newUrl.startsWith('pending:')).length;
  return { ...applyUrlUpdates(data || {}, updates), updates, missingUrls };
}

function draftState(doc, expectedNext) {
  if (doc.draftData == null) return 'none';
  if (sameJson(doc.draftData, expectedNext)) return 'ours';
  if (sameJson(doc.draftData, doc.data)) return 'identical-to-live';
  return 'foreign';
}

async function listAllBlogPosts(session) {
  const all = [];
  for (let page = 1; page < 100; page += 1) {
    const r = await session.request('GET', `/admin/blog?limit=100&page=${page}`);
    if (!r.ok) fail(`Listing blog posts failed (${r.status}).`);
    all.push(...r.body.data);
    const total = r.body.meta?.total ?? all.length;
    if (all.length >= total || !r.body.data.length) break;
  }
  return all;
}

function planBlogPost(post, rows, newUrlFor) {
  const live = post.data || {};
  const next = structuredClone(live);
  const problems = [];
  let changed = 0;
  let already = 0;
  for (const r of rows) {
    const newUrl = newUrlFor(r.PackageFilename) || `pending:${r.PackageFilename}`;
    if (r.ReferenceType === 'featured') {
      const cur = next.featuredImage?.url;
      if (cur === newUrl) already += 1;
      else if (sameLegacyUrl(cur, r.OriginalURL)) {
        next.featuredImage = { ...next.featuredImage, url: newUrl };
        changed += 1;
      } else problems.push({ label: `featured image`, found: cur ?? '(none)' });
    } else if (r.ReferenceType === 'inline') {
      // The <img src> and any <a href> "click to enlarge" link around it
      // point at the same legacy file, so both move to the same new URL.
      const body = String(next.body || '');
      const img = replaceImgSrc(body, r.OriginalURL, newUrl);
      const link = replaceAnchorHref(img.html, r.OriginalURL, newUrl);
      if (img.count + link.count > 0) {
        next.body = link.html;
        changed += img.count + link.count;
      } else if (body.includes(newUrl)) already += 1;
      else problems.push({ label: `inline image ${r.OriginalURL}`, found: 'not found in body' });
    } else problems.push({ label: `unknown reference type ${r.ReferenceType}`, found: '' });
  }
  return { next, changed, already, problems };
}

// --- snapshots ---------------------------------------------------------------------

function snapshotDir(work, stage) {
  const dir = path.join(work, 'snapshots', `${stage}-${stamp()}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function writeSnapshot(dir, name, doc) {
  const file = path.join(dir, `${name.replace(/[^a-z0-9-]+/gi, '_')}.json`);
  if (fs.existsSync(file)) fail(`Snapshot ${file} already exists.`);
  fs.writeFileSync(file, JSON.stringify(doc, null, 2));
}

// --- stages ---------------------------------------------------------------------------

async function stageCheck(pkg, opts, session) {
  const results = loadResults(opts.work, pkg.template);
  const urlFor = (f) => cdnUrlFor(results, f);
  const report = { at: new Date().toISOString(), api: API_BASE, content: [], blog: [], schemes: [], problems: 0 };

  const media = await session.get('/admin/media');
  const mediaNames = new Set(media.map((m) => m.filename));
  const uploaded = pkg.uploads.filter((u) => cdnUrlFor(results, u.PackageFilename)).length;
  const inLibrary = pkg.uploads.filter((u) => mediaNames.has(path.basename(u.PackageFilename))).length;
  log(`\nFiles: ${pkg.uploads.length} in package, ${uploaded} verified in upload-results.csv, ${inLibrary} already in the Media Library by filename.`);

  log('\nCMS documents:');
  const twinNext = {};
  for (const [type, rows] of groupCmsByType(pkg.cms)) {
    const doc = await session.get(`/admin/content?type=${encodeURIComponent(type)}`);
    if (!doc.exists || !doc.data) {
      log(`  ${type}: NOT FOUND or never published`);
      report.problems += 1;
      continue;
    }
    const plan = planContentDoc(type, rows, doc.data, urlFor);
    const state = draftState(doc, plan.next);
    if (TWIN_TYPES.includes(type)) twinNext[type] = { live: doc.data };
    log(`  ${type}: ${rows.length} refs -> ${plan.changed} to change, ${plan.already} already done, ${plan.problems.length} problems; draft: ${state}`);
    for (const p of plan.problems.slice(0, 10)) log(`      ! ${p.label}: found ${p.found}`);
    if (plan.problems.length > 10) log(`      ... and ${plan.problems.length - 10} more`);
    if (state === 'foreign') log('      ! has an unpublished draft by someone else -- draft stage will skip this page');
    report.problems += plan.problems.length + (state === 'foreign' ? 1 : 0);
    report.content.push({ type, refs: rows.length, toChange: plan.changed, already: plan.already, problems: plan.problems, draft: state });
  }
  if (twinNext['pages/media'] && twinNext.media) {
    const same = sameJson(twinNext['pages/media'].live, twinNext.media.live);
    log(`  twin pages/media + media live content identical: ${same ? 'yes' : 'NO'}`);
    if (!same) {
      report.problems += 1;
      log(`      ! differing paths: ${diffPaths(twinNext['pages/media'].live, twinNext.media.live).slice(0, 10).join(', ')}`);
    }
  }

  log('\nBlog posts:');
  const posts = await listAllBlogPosts(session);
  const bySlug = new Map(posts.map((p) => [p.slug, p]));
  const blogBySlug = new Map();
  for (const r of pkg.blog) {
    if (!blogBySlug.has(r.BlogSlug)) blogBySlug.set(r.BlogSlug, []);
    blogBySlug.get(r.BlogSlug).push(r);
  }
  for (const [slug, rows] of blogBySlug) {
    const listed = bySlug.get(slug);
    if (!listed) {
      log(`  ${slug}: NOT FOUND`);
      report.problems += 1;
      continue;
    }
    const post = await session.get(`/admin/blog/${listed._id}`);
    const plan = planBlogPost(post, rows, urlFor);
    const state = draftState(post, plan.next);
    log(`  ${slug}: ${rows.length} refs -> ${plan.changed} to change, ${plan.already} done, ${plan.problems.length} problems; draft: ${state}`);
    for (const p of plan.problems) log(`      ! ${p.label}: ${p.found}`);
    report.problems += plan.problems.length + (state === 'foreign' ? 1 : 0);
    report.blog.push({ slug, refs: rows.length, toChange: plan.changed, already: plan.already, problems: plan.problems, draft: state });
  }

  log('\nDonation schemes (updated live at the publish stage -- schemes have no drafts):');
  const schemes = await session.get('/admin/donations/schemes');
  for (const r of schemeRows(pkg.cms)) {
    const s = schemes.find((x) => x.slug === r.slug);
    const cur = s?.image?.url;
    const done = cur && cur === urlFor(r.PackageFilename);
    const ok = sameLegacyUrl(cur, r.OriginalURL);
    log(`  ${r.slug}: ${done ? 'already done' : ok ? 'to change' : `PROBLEM (found ${cur ?? 'no image'})`}`);
    if (!done && !ok) report.problems += 1;
    report.schemes.push({ slug: r.slug, status: done ? 'done' : ok ? 'to-change' : 'problem', found: cur ?? null });
  }

  fs.mkdirSync(opts.work, { recursive: true });
  const reportFile = path.join(opts.work, `check-report-${stamp()}.json`);
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
  log(`\n${report.problems === 0 ? 'No problems found.' : `${report.problems} problem(s) found -- see above.`} Report: ${reportFile}`);
  log('Nothing on the site was changed.');
}

async function stageUpload(pkg, opts, session) {
  const results = loadResults(opts.work, pkg.template);
  const media = await session.get('/admin/media');
  const byName = new Map(media.map((m) => [m.filename, m]));
  let lastStart = 0;
  let done = 0;
  let reused = 0;
  let uploadedNow = 0;

  for (const u of pkg.uploads) {
    const file = u.PackageFilename;
    const name = path.basename(file);
    const row = results.get(file) || { PackageFilename: file, SHA256: u.SHA256, OriginalURL: u.OriginalURLs, AssetID: u.AssetIDs };
    results.set(file, row);
    if (row.VerificationStatus === 'VERIFIED') {
      done += 1;
      continue;
    }

    let item = byName.get(name);
    if (item) reused += 1;
    else {
      const wait = lastStart + UPLOAD_INTERVAL_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastStart = Date.now();
      const bytes = fs.readFileSync(path.join(opts.package, file));
      let r;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          r = await session.request('POST', '/admin/media', {
            form: () => {
              const fd = new FormData();
              fd.append('file', new Blob([bytes], { type: u.MimeType }), name);
              return fd;
            },
          });
        } catch (e) {
          r = { status: 0, ok: false, body: { message: e.message } };
        }
        if (r.status !== 429 && r.status !== 503) break;
        log(`  ${name}: server busy (${r.status}), waiting 60 s ...`);
        await sleep(60_000);
      }
      if (!r.ok) {
        // A network error or 5xx may have stored the file anyway: look it up
        // before deciding, never blindly upload again.
        const again = await session.get('/admin/media');
        item = again.find((m) => m.filename === name);
        if (!item) {
          row.UploadStatus = r.status >= 400 && r.status < 500 ? 'FAILED' : 'AMBIGUOUS';
          saveResults(opts.work, results);
          fail(`Upload of ${name} failed (${r.status} ${r.body.code || ''} ${r.body.message || ''}). Progress is saved; fix the cause and re-run "upload".`);
        }
      } else {
        item = r.body.data;
        uploadedNow += 1;
      }
    }

    row.S3Key = item.storageKey || '';
    row.CloudFrontURL = item.url || '';
    row.MediaID = item._id || '';
    row.UploadStatus = 'SUCCESS';
    const problem = await verifyCdn(item.url, u);
    row.VerificationStatus = problem ? 'MISMATCH' : 'VERIFIED';
    saveResults(opts.work, results);
    if (problem) fail(`${name} uploaded (${item.url}) but CDN verification failed: ${problem}. Progress is saved.`);
    done += 1;
    log(`  [${done}/${pkg.uploads.length}] ${name} -> ${item.url}${byName.has(name) ? ' (already in library)' : ''}`);
  }
  log(`\nAll ${done} files verified on CloudFront (${uploadedNow} uploaded now, ${reused} reused from the Media Library).`);
  log(`Results: ${resultsPath(opts.work)}`);
}

function requireAllUrls(pkg, results) {
  const needed = new Set([...pkg.cms, ...pkg.blog].map((r) => r.PackageFilename));
  const missing = [...needed].filter((f) => !cdnUrlFor(results, f));
  if (missing.length) fail(`${missing.length} referenced file(s) are not uploaded and verified yet (e.g. ${missing[0]}). Run "upload" first.`);
}

async function stageDraft(pkg, opts, session) {
  const results = loadResults(opts.work, pkg.template);
  requireAllUrls(pkg, results);
  const urlFor = (f) => cdnUrlFor(results, f);
  const snaps = snapshotDir(opts.work, 'before-draft');
  const skipped = [];

  // Content documents. Twins are planned together and written identically.
  const byType = groupCmsByType(pkg.cms);
  const planned = new Map();
  for (const [type, rows] of byType) {
    const doc = await session.get(`/admin/content?type=${encodeURIComponent(type)}`);
    const plan = planContentDoc(type, rows, doc.data, urlFor);
    planned.set(type, { doc, plan });
  }
  const pm = planned.get('pages/media');
  const m = planned.get('media');
  if (pm && m) {
    if (!sameJson(pm.doc.data, m.doc.data)) fail('pages/media and media live content differ -- resolve before migrating.');
    if (!sameJson(pm.plan.next, m.plan.next)) fail('pages/media and media would differ after the change -- the manifest rows for the twins do not match.');
  }

  log('\nSaving CMS drafts:');
  for (const [type, { doc, plan }] of planned) {
    const state = draftState(doc, plan.next);
    if (plan.problems.length || state === 'foreign') {
      const why = plan.problems.length ? `${plan.problems.length} reference(s) not as expected` : 'unpublished draft by someone else';
      skipped.push(`${type}: ${why}`);
      log(`  ${type}: SKIPPED (${why})`);
      if (TWIN_TYPES.includes(type)) fail('A twin document cannot be updated, so neither twin is changed. Resolve and re-run.');
      continue;
    }
    if (state === 'ours') {
      log(`  ${type}: draft already saved`);
      continue;
    }
    if (plan.changed === 0) {
      log(`  ${type}: nothing to change`);
      continue;
    }
    writeSnapshot(snaps, `content-${type}`, doc);
    const r = await session.request('PUT', '/admin/content', { json: { type, data: plan.next } });
    if (!r.ok) fail(`Saving draft for ${type} failed (${r.status} ${r.body.code || ''} ${r.body.message || ''}).`);
    const back = await session.get(`/admin/content?type=${encodeURIComponent(type)}`);
    if (!sameJson(back.draftData, plan.next)) fail(`Draft for ${type} does not read back as expected.`);
    log(`  ${type}: draft saved (${plan.changed} references), published page unchanged`);
  }

  log('\nSaving blog drafts:');
  const posts = await listAllBlogPosts(session);
  const bySlug = new Map(posts.map((p) => [p.slug, p]));
  const blogBySlug = new Map();
  for (const r of pkg.blog) {
    if (!blogBySlug.has(r.BlogSlug)) blogBySlug.set(r.BlogSlug, []);
    blogBySlug.get(r.BlogSlug).push(r);
  }
  for (const [slug, rows] of blogBySlug) {
    const listed = bySlug.get(slug);
    if (!listed) {
      skipped.push(`blog ${slug}: not found`);
      log(`  ${slug}: SKIPPED (not found)`);
      continue;
    }
    const post = await session.get(`/admin/blog/${listed._id}`);
    const plan = planBlogPost(post, rows, urlFor);
    const state = draftState(post, plan.next);
    if (plan.problems.length || state === 'foreign') {
      const why = plan.problems.length ? `${plan.problems.length} reference(s) not as expected` : 'unpublished draft by someone else';
      skipped.push(`blog ${slug}: ${why}`);
      log(`  ${slug}: SKIPPED (${why})`);
      continue;
    }
    if (state === 'ours') {
      log(`  ${slug}: draft already saved`);
      continue;
    }
    if (plan.changed === 0) {
      log(`  ${slug}: nothing to change`);
      continue;
    }
    writeSnapshot(snaps, `blog-${slug}`, post);
    // Send only the fields this migration changes. Re-sending an unchanged
    // body makes the server re-clean it, which can drop content that an
    // older import allowed (the server then refuses the save).
    const base = post.draftData ?? post.data ?? {};
    const patch = {};
    if (!sameJson(plan.next.featuredImage ?? null, base.featuredImage ?? null)) patch.featuredImage = plan.next.featuredImage ?? null;
    if ((plan.next.body ?? '') !== (base.body ?? '')) patch.body = plan.next.body ?? '';
    const r = await session.request('PUT', `/admin/blog/${listed._id}`, { json: patch });
    if (!r.ok) fail(`Saving draft for blog ${slug} failed (${r.status} ${r.body.code || ''} ${r.body.message || ''}).`);
    const back = await session.get(`/admin/blog/${listed._id}`);
    const changedFields = diffPaths(plan.next, back.draftData);
    if (changedFields.length) {
      fail(`Blog ${slug}: the saved draft differs from the intended change in: ${changedFields.join(', ')}. ` +
        'The published post is unchanged; review the draft in the admin before continuing.');
    }
    log(`  ${slug}: draft saved (${plan.changed} references), published post unchanged`);
  }

  log(`\nSnapshots of everything changed: ${snaps}`);
  if (skipped.length) log(`Skipped (left untouched):\n  ${skipped.join('\n  ')}`);
  log('\nNext: review the drafts with the admin Preview, then run "publish".');
}

async function stagePublish(pkg, opts, session) {
  const results = loadResults(opts.work, pkg.template);
  requireAllUrls(pkg, results);
  const urlFor = (f) => cdnUrlFor(results, f);
  const snaps = snapshotDir(opts.work, 'before-publish');

  log('\nPublishing CMS pages:');
  const byType = groupCmsByType(pkg.cms);
  const ready = [];
  for (const [type, rows] of byType) {
    const doc = await session.get(`/admin/content?type=${encodeURIComponent(type)}`);
    const plan = planContentDoc(type, rows, doc.data, urlFor);
    if (plan.changed === 0 && plan.already === rows.length && doc.draftData == null) {
      log(`  ${type}: already published`);
      continue;
    }
    if (doc.draftData == null || !sameJson(doc.draftData, plan.next)) {
      if (TWIN_TYPES.includes(type)) fail(`${type}: the current draft is not exactly the expected change. Nothing published for the twins.`);
      log(`  ${type}: SKIPPED (draft missing or not exactly the expected change)`);
      continue;
    }
    ready.push({ type, doc });
  }
  const readyTwins = ready.filter((x) => TWIN_TYPES.includes(x.type)).length;
  if (readyTwins === 1) fail('Only one of pages/media / media is ready to publish -- both must be published together.');
  for (const { type, doc } of ready) {
    writeSnapshot(snaps, `content-${type}`, doc);
    const r = await session.request('POST', '/admin/content/publish', { json: { type } });
    if (!r.ok) fail(`Publishing ${type} failed (${r.status} ${r.body.code || ''} ${r.body.message || ''}).`);
    const back = await session.get(`/admin/content?type=${encodeURIComponent(type)}`);
    if (!sameJson(back.data, doc.draftData)) fail(`${type}: published content does not match the draft.`);
    log(`  ${type}: published`);
  }

  log('\nPublishing blog posts:');
  const posts = await listAllBlogPosts(session);
  const bySlug = new Map(posts.map((p) => [p.slug, p]));
  const slugs = [...new Set(pkg.blog.map((r) => r.BlogSlug))];
  for (const slug of slugs) {
    const listed = bySlug.get(slug);
    if (!listed) continue;
    const post = await session.get(`/admin/blog/${listed._id}`);
    const plan = planBlogPost(post, pkg.blog.filter((r) => r.BlogSlug === slug), urlFor);
    if (post.draftData == null && plan.changed === 0 && !plan.problems.length) {
      log(`  ${slug}: already published`);
      continue;
    }
    if (post.draftData == null || diffPaths(plan.next, post.draftData).length) {
      log(`  ${slug}: SKIPPED (draft missing or not exactly the expected change)`);
      continue;
    }
    writeSnapshot(snaps, `blog-${slug}`, post);
    const r = await session.request('POST', `/admin/blog/${listed._id}/publish`, { json: {} });
    if (!r.ok) fail(`Publishing blog ${slug} failed (${r.status} ${r.body.code || ''} ${r.body.message || ''}).`);
    log(`  ${slug}: published`);
  }

  log('\nUpdating donation scheme images:');
  const schemes = await session.get('/admin/donations/schemes');
  writeSnapshot(snaps, 'donation-schemes', schemes);
  for (const r of schemeRows(pkg.cms)) {
    const s = schemes.find((x) => x.slug === r.slug);
    const newUrl = urlFor(r.PackageFilename);
    const cur = s?.image?.url;
    if (cur === newUrl) {
      log(`  ${r.slug}: already done`);
      continue;
    }
    if (!sameLegacyUrl(cur, r.OriginalURL)) {
      log(`  ${r.slug}: SKIPPED (image is ${cur ?? 'not set'}, not the legacy URL)`);
      continue;
    }
    const res = await session.request('PATCH', `/admin/donations/schemes/${encodeURIComponent(r.slug)}`, {
      json: { image: { ...s.image, url: newUrl } },
    });
    if (!res.ok) fail(`Updating scheme ${r.slug} failed (${res.status} ${res.body.code || ''}).`);
    log(`  ${r.slug}: updated`);
  }

  log(`\nSnapshots taken before publishing: ${snaps}`);
  log('Done. Hard-refresh the site (Ctrl+Shift+R) to see the changes.');
}

async function stageBuildRenderPackage(opts, session) {
  const dir = opts.package;
  if (fs.existsSync(path.join(dir, 'upload-manifest.csv'))) fail(`${dir} already has a package. Use a new, empty folder.`);
  fs.mkdirSync(path.join(dir, 'images'), { recursive: true });

  const posts = await listAllBlogPosts(session);
  const files = new Map(); // id -> upload row
  const refs = [];
  const pendingDrafts = [];
  log(`\nScanning ${posts.length} blog posts for Render-hosted images ...`);
  for (const listed of posts) {
    const post = await session.get(`/admin/blog/${listed._id}`);
    const live = post.data || {};
    const inBody = findRenderInlineImageUrls(live.body);
    const featured = findRenderInlineImageUrls(live.featuredImage?.url);
    if (!inBody.size && !featured.size) continue;
    if (post.draftData && !sameJson(post.draftData, post.data)) pendingDrafts.push(listed.slug);
    for (const [url, id] of [...inBody, ...featured]) {
      if (!files.has(id)) {
        const res = await fetch(`${API_BASE}/public/blog-inline-images/${id}`);
        if (res.status !== 200) fail(`Image ${id} (used in ${listed.slug}) is not served by this site (HTTP ${res.status}).`);
        const buf = Buffer.from(await res.arrayBuffer());
        const kind = sniffImageType(buf);
        if (!kind) fail(`Image ${id} (used in ${listed.slug}) is not a PNG/JPEG/GIF/WebP file.`);
        if (buf.length > 15 * 1024 * 1024) fail(`Image ${id} is larger than the 15MB image limit.`);
        const rel = `images/${id}.${kind.ext}`;
        fs.writeFileSync(path.join(dir, rel), buf);
        files.set(id, { PackageFilename: rel, SHA256: sha256Hex(buf), SizeBytes: String(buf.length), MimeType: kind.mime, Section: 'blog-inline-render', AssetIDs: id, OriginalURLs: url });
      }
    }
    for (const [url, id] of inBody) refs.push({ PackageFilename: files.get(id).PackageFilename, SHA256: files.get(id).SHA256, BlogSlug: listed.slug, ReferenceType: 'inline', ExactFieldPath: 'data.body (inline <img src>)', OriginalURL: url, MigrationStatus: 'ready' });
    for (const [url, id] of featured) refs.push({ PackageFilename: files.get(id).PackageFilename, SHA256: files.get(id).SHA256, BlogSlug: listed.slug, ReferenceType: 'featured', ExactFieldPath: 'data.featuredImage.url', OriginalURL: url, MigrationStatus: 'ready' });
    log(`  ${listed.slug}: ${inBody.size} inline, ${featured.size} featured`);
  }

  const up = [...files.values()];
  const w = (name, rows, cols) => fs.writeFileSync(path.join(dir, name), toCsv(rows, cols));
  w('upload-manifest.csv', up, ['PackageFilename', 'SHA256', 'SizeBytes', 'MimeType', 'Section', 'AssetIDs', 'OriginalURLs']);
  w('checksum-manifest.csv', up, ['PackageFilename', 'SHA256', 'SizeBytes']);
  w('upload-results-template.csv', up.map((u) => ({ AssetID: u.AssetIDs, OriginalURL: u.OriginalURLs, PackageFilename: u.PackageFilename, SHA256: u.SHA256 })), RESULT_COLUMNS);
  w('cms-reference-manifest.csv', [], ['PackageFilename', 'SHA256', 'Collection', 'DocumentIdentifier', 'Section', 'ExactFieldPath', 'OriginalURL', 'ReferenceType', 'TwinDocumentRequired', 'MigrationStatus']);
  w('blog-reference-manifest.csv', refs, ['PackageFilename', 'SHA256', 'BlogSlug', 'ReferenceType', 'ExactFieldPath', 'OriginalURL', 'MigrationStatus']);

  const posts_ = new Set(refs.map((r) => r.BlogSlug)).size;
  log(`\nFound ${up.length} image(s) in ${posts_} post(s), ${refs.length} reference(s). Package written to ${dir}`);
  if (pendingDrafts.length) log(`Note: these posts have unpublished drafts and will be skipped by "draft": ${pendingDrafts.join(', ')}`);
  log('Nothing on the site was changed. Next: run "check" with --package pointing at this folder.');
}

// --- main ---------------------------------------------------------------------------

async function main() {
  const { stage, opts } = parseArgs(process.argv.slice(2));
  if (Number(process.versions.node.split('.')[0]) < 20) fail('Node 20 or newer is required.');
  log(`Stage: ${stage}\nPackage: ${opts.package}\nWork folder: ${opts.work}\nSite API: ${API_BASE}`);
  if (stage === 'build-render-package') {
    const session = new Session();
    await session.login();
    await stageBuildRenderPackage(opts, session);
    return;
  }
  const pkg = loadPackage(opts.package);
  const session = new Session();
  await session.login();
  if (stage === 'check') await stageCheck(pkg, opts, session);
  if (stage === 'upload') await stageUpload(pkg, opts, session);
  if (stage === 'draft') await stageDraft(pkg, opts, session);
  if (stage === 'publish') await stagePublish(pkg, opts, session);
}

main().catch((e) => fail(e.stack || e.message));
