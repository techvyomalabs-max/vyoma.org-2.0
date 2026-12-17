// Team/Leadership photo migration -- STAGE A ONLY: upload the 81 verified
// local images through the already-deployed, already-authenticated Admin
// Media API (POST /api/v1/admin/media), using the SAME real admin login the
// Media page itself uses. This exists because the operator does not have
// direct AWS credentials today -- the Backend already holds them server-side,
// so going through its own HTTP API is the only currently-executable path
// (see the read-only investigation this implements). This script never
// connects to MongoDB or AWS directly, and never touches any CMS content --
// that is Stage B, a separate, not-yet-implemented script.
//
// Modes:
//   node teamMediaApiMigration.mjs            -> dry-run (default): runs every
//                                                 read-only check (API-target
//                                                 confirmation, CSV/local-file
//                                                 validation, live roster
//                                                 reconciliation, Media
//                                                 Library listing, pilot
//                                                 resolution) but performs NO
//                                                 upload and NO write.
//   node teamMediaApiMigration.mjs --commit   -> performs the real sequential
//                                                 uploads, after every dry-run
//                                                 check above has already
//                                                 passed.
//
// Required environment variables (never hardcoded, never logged):
//   TEAM_MEDIA_API_BASE_URL        The exact approved Backend API origin. The
//     pilot upload that verified this whole approach went through the AWS
//     deployment at https://new.vyoma.org/admin/media -- NOT the Render TEST
//     backend. Per the Lightsail deployment's own committed evidence
//     (deploy/lightsail/README.md, deploy/lightsail/frontend.env.example,
//     deploy/lightsail/nginx/vyoma.conf.template), the AWS Backend's real
//     API origin is a SEPARATE subdomain, not new.vyoma.org itself:
//         https://api.new.vyoma.org/api/v1
//     This is high-confidence from committed deployment config, but was not
//     independently re-confirmed live against the current deployment in this
//     pass -- the operator must still verify it resolves and answers before
//     relying on it (see "Verifying the AWS API origin" below).
//   TEAM_MEDIA_EXPECTED_CDN_ORIGIN e.g. https://d212p1v4mp4t9l.cloudfront.net
//     (kept configurable rather than hardcoded into this reusable script --
//     same reasoning as BLOG-MIG-01's own CDN-origin env var. IMPORTANT: AWS
//     and Render are NOT confirmed to share the same S3/CloudFront config --
//     no committed file states this either way. The only evidence this value
//     is actually correct for AWS today is the live pilot upload result
//     itself, not repo configuration.)
// Optional:
//   TEAM_MEDIA_ADMIN_EMAIL         if unset, prompted interactively.
//   TEAM_MEDIA_IMAGES_DIR          default: the package's own images/ folder.
//   TEAM_MEDIA_SOURCE_CSV          default: the package's own mapping CSV.
//   TEAM_MEDIA_LEDGER_PATH         default: a STABLE (non-timestamped) path
//                                  under E:\vyoma-migration-backups\ -- so
//                                  simply re-running this script with no
//                                  arguments naturally resumes the SAME
//                                  ledger instead of silently starting a new
//                                  one. Pass TEAM_MEDIA_FRESH_RUN=true to
//                                  deliberately start over at a fresh,
//                                  timestamped path instead.
// The admin password and any TOTP/MFA code are ALWAYS prompted interactively,
// masked, never accepted via argv or an environment variable, and never
// written to any log, console line, or file.
//
// Verifying the AWS API origin via browser DevTools, if the above is ever in
// doubt: open https://new.vyoma.org/admin/media while logged in, open
// DevTools -> Network, trigger any admin action (e.g. the page's own list
// load), and read the "Request URL" of the resulting XHR/fetch entry -- its
// origin (scheme+host, ignoring the path) is the real, currently-deployed
// API origin, independent of anything committed in this repo.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';

import { matchesDeclaredFileType } from '../../../src/modules/media/fileSignature.js';
// Generic, path-parameterized exclusive-lock primitive, reused unchanged from
// the already-reviewed BLOG-MIG-08 hardening -- not blog-specific despite its
// file's name; it only ever touches whatever path is passed to it.
import { acquireProductionUrlMapLock, releaseProductionUrlMapLock } from './blogImageManifest.js';

// --- Constants mirrored from Backend/src/modules/media/media.admin.controller.js
// (not imported directly -- that file also pulls in multer/mongoose, which
// this standalone HTTP-only script has no need for). If the server's own
// limit/allowlist ever changes, these must be updated by hand to match --
// documented here and in the final report as a known, accepted limitation.
export const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15MB
export const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const EXTENSION_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

const REFRESH_COOKIE_NAME = 'vyoma_refresh'; // Backend/src/modules/auth/auth.controller.js
const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_RETRY_AFTER_WAIT_MS = 16 * 60 * 1000; // generous upper bound on any single 429 wait
const MAX_429_RETRIES = 3;

const DEFAULT_PACKAGE_DIR = 'E:\\vyoma-migration-backups\\Vyoma-Final-Team-Media-S3-20261214-130842';
const BACKUP_ROOT = 'E:\\vyoma-migration-backups';
// A STABLE directory (never timestamped) so re-running this script with no
// explicit path resumes the SAME ledger by default -- a fresh timestamped
// directory is only ever created when TEAM_MEDIA_FRESH_RUN is explicitly set.
const DEFAULT_LEDGER_DIR = path.join(BACKUP_ROOT, 'team-media-api-migration-ledger');
const LOCK_FILE_NAME = '.team-media-api-migration.lock';

// Operator-confirmed, out-of-band pilot upload (see the conversation that
// authorized this script) -- NEVER trusted blindly. This only pre-seeds the
// matching CSV row's CloudFrontURL/S3ObjectKey BEFORE the per-row loop runs,
// so that row resolves through the exact-URL match path (findMediaByUrl)
// instead of the fuzzier filename fallback. The existing, unconditional
// re-verification (re-fetch the real Media Library record, re-download and
// re-hash the actual bytes) still applies in full -- this seed only changes
// WHICH matching strategy is used, never what is trusted without proof.
export const KNOWN_PILOT_UPLOADS = {
  '002_Dr__Venkatasubramanian_P_ml.png': {
    cloudFrontUrl: 'https://d212p1v4mp4t9l.cloudfront.net/media/1797235274161-3ca5b8ca2616351b.png',
    s3Key: 'media/1797235274161-3ca5b8ca2616351b.png',
  },
};

export function extensionMimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  return EXTENSION_MIME[ext] || null;
}

export function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

// --- Minimal RFC4180-ish CSV parser/writer ----------------------------------
// No new dependency: this project has no csv-parse/csv-stringify package
// installed anywhere, and the mapping CSV's own fields never contain a
// literal newline, only occasional quoted commas/quotes -- a small
// hand-written parser is enough and avoids adding a package for one file.
export function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.length > 0);
  function parseLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const c = line[i];
      if (inQuotes) {
        if (c === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          cur += c;
        }
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    out.push(cur);
    return out;
  }
  const header = parseLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const cells = parseLine(line);
    const row = {};
    header.forEach((key, idx) => {
      row[key] = cells[idx] ?? '';
    });
    return row;
  });
  return { header, rows };
}

function csvQuote(value) {
  const str = value == null ? '' : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

export function serializeCsv(header, rows) {
  const lines = [header.map(csvQuote).join(',')];
  for (const row of rows) {
    lines.push(header.map((key) => csvQuote(row[key])).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

// Writes via a same-directory temp file + rename, so a crash mid-write never
// leaves a corrupt/partial mapping CSV behind -- same pattern already
// established by blogImageManifest.js's writeProductionUrlMapAtomic.
export function writeCsvAtomic(outputPath, header, rows) {
  const dir = path.dirname(outputPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.${path.basename(outputPath)}.tmp-${process.pid}-${Date.now()}`);
  fs.writeFileSync(tmpPath, serializeCsv(header, rows));
  fs.renameSync(tmpPath, outputPath);
}

// --- Local-file validation (requirement 5) ----------------------------------
// Validates a candidate image against: the CSV's own recorded SHA-256/size,
// the server's size limit, and the server's own magic-byte signature check
// (imported directly, not re-implemented) -- so a file that would be rejected
// by the real API is caught here first, before ever spending an upload
// attempt or a rate-limit slot on it.
export function validateLocalImage({ row, buffer }) {
  const reasons = [];
  const mimeType = extensionMimeType(row.UploadFile);
  if (!mimeType || !ALLOWED_IMAGE_MIME.has(mimeType)) {
    reasons.push(`Unsupported/unrecognized image extension for "${row.UploadFile}".`);
  }
  if (buffer.length > MAX_FILE_BYTES) {
    reasons.push(`File exceeds the ${MAX_FILE_BYTES / (1024 * 1024)}MB API upload limit (${buffer.length} bytes).`);
  }
  const expectedSize = Number(row.SizeBytes);
  if (Number.isFinite(expectedSize) && expectedSize > 0 && buffer.length !== expectedSize) {
    reasons.push(`Size mismatch vs. CSV: expected ${expectedSize}, actual ${buffer.length}.`);
  }
  const actualSha256 = sha256Hex(buffer);
  if (row.SHA256 && actualSha256 !== String(row.SHA256).toUpperCase()) {
    reasons.push(`SHA-256 mismatch vs. CSV: expected ${row.SHA256}, actual ${actualSha256}.`);
  }
  if (mimeType && !matchesDeclaredFileType(mimeType, buffer)) {
    reasons.push(`File content does not match its declared type "${mimeType}" (magic-byte check failed).`);
  }
  return { ok: reasons.length === 0, reasons, mimeType, actualSha256, size: buffer.length };
}

// --- Approved-target fail-closed checks (requirement 4) ---------------------
export function assertApprovedCdnOrigin(url, expectedOrigin) {
  let actual;
  try {
    actual = new URL(url).origin;
  } catch {
    throw new Error(`CDN origin check failed: "${url}" is not a valid URL.`);
  }
  const expected = new URL(expectedOrigin).origin;
  if (actual !== expected) {
    throw new Error(`Unexpected CDN origin: got "${actual}", expected exactly "${expected}". Aborting -- this is not the approved target.`);
  }
  return true;
}

export function requireEnv(name, value) {
  if (!value || !String(value).trim()) {
    throw new Error(`Required environment variable ${name} is not set.`);
  }
  return String(value).trim();
}

// --- Roster reconciliation (requirement 2) ----------------------------------
// Reports -- with section and current image URL attached to every entry, not
// just a bare name list -- exactly the four categories required: missing
// (in the CSV, not found live), additional (live, not in this CSV package),
// duplicate (the same name appearing more than once on either side), and
// mismatched (present on both sides, but under a different section/group).
// `liveEntries`/`csvEntries`: [{ name, section, imageUrl }].
export function reconcileRoster({ liveEntries, csvEntries }) {
  const groupByName = (entries) => {
    const map = new Map();
    for (const e of entries) {
      if (!map.has(e.name)) map.set(e.name, []);
      map.get(e.name).push(e);
    }
    return map;
  };
  const liveByName = groupByName(liveEntries);
  const csvByName = groupByName(csvEntries);

  const duplicates = [];
  for (const [name, entries] of liveByName) {
    if (entries.length > 1) duplicates.push({ name, where: 'live', count: entries.length, entries });
  }
  for (const [name, entries] of csvByName) {
    if (entries.length > 1) duplicates.push({ name, where: 'csv', count: entries.length, entries });
  }

  const missing = [];
  const mismatched = [];
  for (const [name, csvEntriesForName] of csvByName) {
    const liveEntriesForName = liveByName.get(name);
    if (!liveEntriesForName) {
      missing.push({ name, section: csvEntriesForName[0].section, currentImageUrl: null });
      continue;
    }
    const live = liveEntriesForName[0];
    if (live.section !== csvEntriesForName[0].section) {
      mismatched.push({ name, csvSection: csvEntriesForName[0].section, liveSection: live.section, currentImageUrl: live.imageUrl ?? null });
    }
  }

  const additional = [];
  for (const [name, liveEntriesForName] of liveByName) {
    if (!csvByName.has(name)) {
      additional.push({ name, section: liveEntriesForName[0].section, currentImageUrl: liveEntriesForName[0].imageUrl ?? null });
    }
  }

  return { missing, additional, duplicates, mismatched, isClean: missing.length === 0 && additional.length === 0 && duplicates.length === 0 && mismatched.length === 0 };
}

// --- Media Library / pilot resolution (requirements 7-8) --------------------
// Deliberately matches by exact `url` string, never by `filename` alone (a
// filename collision with an unrelated, pre-existing upload is possible and
// is exactly the failure mode requirement 8 calls out) -- the caller is still
// expected to independently re-verify the matched record's actual bytes
// (verifyUploadedAsset below) before ever trusting it as "already uploaded."
export function findMediaByUrl(mediaList, url) {
  return mediaList.find((m) => m.url === url) || null;
}

export function findMediaByFilename(mediaList, filename) {
  return mediaList.filter((m) => m.filename === filename);
}

// --- Redirect rejection on every authenticated/credentialed request --------
// Confirmed directly (not assumed) against Node's own undici fetch: a 3xx
// response under `redirect: 'manual'` is returned as-is (status 3xx, never
// auto-followed) rather than producing a browser-style opaque-redirect
// response -- so the check is a plain status-range test, run IMMEDIATELY
// after every fetch call below, before anything else (before reading
// Set-Cookie, before _parse(), before anything) touches the response. This
// is what "reject unexpected redirects on authenticated requests" means in
// practice: an Authorization header or a password/refresh-cookie body must
// never be silently re-sent by the HTTP client to a redirect target outside
// this run's own confirmed apiBase.
function assertNoRedirect(res, context) {
  if (res.status >= 300 && res.status < 400) {
    throw new Error(`Unexpected redirect (HTTP ${res.status}) on ${context} -- refusing to follow it with credentials. Reconcile before retrying.`);
  }
  return res;
}

// --- Post-upload / resume-time integrity verification (requirements 8, 10) --
export async function verifyUploadedAsset({ url, expectedSha256, expectedSize, expectedMimeType, expectedCdnOrigin, fetchImpl = fetch }) {
  const reasons = [];
  let res;
  try {
    assertApprovedCdnOrigin(url, expectedCdnOrigin);
    res = assertNoRedirect(await fetchImpl(url, { redirect: 'manual' }), 'asset verification fetch');
  } catch (err) {
    return { ok: false, reasons: [err.message] };
  }
  const actualContentType = res.headers.get('content-type');
  const buffer = Buffer.from(await res.arrayBuffer());
  if (res.status !== 200) reasons.push(`Unexpected HTTP status ${res.status} (expected 200).`);
  if (actualContentType !== expectedMimeType) reasons.push(`Content-Type mismatch: expected "${expectedMimeType}", got "${actualContentType}".`);
  if (buffer.length !== expectedSize) reasons.push(`Size mismatch: expected ${expectedSize}, got ${buffer.length}.`);
  const actualSha256 = sha256Hex(buffer);
  if (actualSha256 !== expectedSha256) reasons.push(`SHA-256 mismatch: expected ${expectedSha256}, got ${actualSha256}.`);
  return { ok: reasons.length === 0, reasons, actual: { status: res.status, contentType: actualContentType, size: buffer.length, sha256: actualSha256 } };
}

// --- Rolling-window request pacer (requirement 9) ---------------------------
export class RequestPacer {
  constructor({ max = RATE_LIMIT_MAX, windowMs = RATE_LIMIT_WINDOW_MS, sleepImpl = sleep } = {}) {
    this.max = max;
    this.windowMs = windowMs;
    this.sleepImpl = sleepImpl;
    this.timestamps = [];
  }

  async waitForSlot(now = Date.now()) {
    this.timestamps = this.timestamps.filter((t) => now - t < this.windowMs);
    if (this.timestamps.length < this.max) return;
    const oldest = this.timestamps[0];
    const waitMs = this.windowMs - (now - oldest) + 250; // small safety margin
    await this.sleepImpl(Math.max(waitMs, 0));
    return this.waitForSlot(Date.now());
  }

  recordRequest(at = Date.now()) {
    this.timestamps.push(at);
  }
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(res) {
  const retryAfter = res.headers.get('retry-after');
  if (retryAfter) {
    const asSeconds = Number(retryAfter);
    if (Number.isFinite(asSeconds)) return asSeconds * 1000;
    const asDate = Date.parse(retryAfter);
    if (!Number.isNaN(asDate)) return Math.max(asDate - Date.now(), 0);
  }
  const resetSeconds = Number(res.headers.get('ratelimit-reset'));
  if (Number.isFinite(resetSeconds) && resetSeconds > 0) return resetSeconds * 1000;
  return 60 * 1000; // conservative fallback
}

// --- Authenticated API client ------------------------------------------------
// Mirrors the exact contracts Frontend/lib/adminAuthApi.js and
// AdminAuthContext.jsx already establish (same endpoints, same bearer-token
// usage, same one-retry-on-401-via-refresh behavior) -- this is a second,
// independent implementation of that SAME contract for a Node script, not a
// new one. The access token and refresh cookie live ONLY as instance fields
// on this object (in-memory for the life of this process); nothing here ever
// logs, prints, or persists either.
export class TeamMediaApiClient {
  constructor({ apiBase, fetchImpl = fetch, pacer = new RequestPacer() }) {
    this.apiBase = apiBase;
    this.fetchImpl = fetchImpl;
    this.pacer = pacer;
    this.accessToken = null;
    this.refreshCookie = null;
  }

  _extractRefreshCookie(res) {
    const setCookie = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : [];
    for (const raw of setCookie) {
      const match = raw.match(new RegExp(`^${REFRESH_COOKIE_NAME}=([^;]+)`));
      if (match) return `${REFRESH_COOKIE_NAME}=${match[1]}`;
    }
    return this.refreshCookie;
  }

  // Returns the full parsed payload ({data, meta}) -- added so a paginated
  // read-only listing (e.g. GET /admin/blog's page/limit/total) can be
  // consumed without changing any existing caller's behavior. _parse itself
  // is unchanged in what it returns to its existing callers.
  async _parseFull(res) {
    const payload = await res.json().catch(() => null);
    if (!res.ok || !payload?.success) {
      const err = new Error(payload?.message || `Request failed (${res.status}).`);
      err.status = res.status;
      err.code = payload?.code;
      err.response = res;
      throw err;
    }
    return { data: payload.data, meta: payload.meta };
  }

  async _parse(res) {
    return (await this._parseFull(res)).data;
  }

  async login(email, password) {
    const res = assertNoRedirect(
      await this.fetchImpl(`${this.apiBase}/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      }),
      'login'
    );
    this.refreshCookie = this._extractRefreshCookie(res) || this.refreshCookie;
    const data = await this._parse(res);
    if (data.mfaRequired || data.mfaEnrollmentRequired) return data;
    this.accessToken = data.accessToken;
    return data;
  }

  async verifyMfa(mfaToken, code) {
    const res = assertNoRedirect(
      await this.fetchImpl(`${this.apiBase}/auth/login/mfa`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mfaToken, code }),
      }),
      'MFA verification'
    );
    this.refreshCookie = this._extractRefreshCookie(res) || this.refreshCookie;
    const data = await this._parse(res);
    this.accessToken = data.accessToken;
    return data;
  }

  async refresh() {
    const res = assertNoRedirect(
      await this.fetchImpl(`${this.apiBase}/auth/refresh`, {
        method: 'POST',
        redirect: 'manual',
        headers: this.refreshCookie ? { Cookie: this.refreshCookie } : {},
      }),
      'token refresh'
    );
    this.refreshCookie = this._extractRefreshCookie(res) || this.refreshCookie;
    const data = await this._parse(res);
    this.accessToken = data.accessToken;
    return data;
  }

  async logout() {
    try {
      const res = assertNoRedirect(
        await this.fetchImpl(`${this.apiBase}/auth/logout`, { method: 'POST', redirect: 'manual', headers: this.refreshCookie ? { Cookie: this.refreshCookie } : {} }),
        'logout'
      );
      void res;
    } catch {
      // best-effort only -- a script exit clears the in-memory token either way
    }
    this.accessToken = null;
    this.refreshCookie = null;
  }

  // Shared request helper: one silent refresh-and-retry on 401 (same contract
  // as AdminAuthContext.apiFetch), plus bounded Retry-After-aware retry on 429
  // (requirement 9), plus the pacer's own pre-emptive rolling-window wait so a
  // 429 should be rare, not the primary mechanism. Every response here is
  // checked for an unexpected redirect before anything else touches it.
  async _authedRequest(pathSuffix, options, { retriesLeft429 = MAX_429_RETRIES } = {}) {
    await this.pacer.waitForSlot();
    const res = assertNoRedirect(
      await this.fetchImpl(`${this.apiBase}${pathSuffix}`, {
        ...options,
        redirect: 'manual',
        headers: { ...(this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}), ...options.headers },
      }),
      `${options.method || 'GET'} ${pathSuffix}`
    );
    this.pacer.recordRequest();

    if (res.status === 429) {
      if (retriesLeft429 <= 0) {
        const err = new Error('Rate limited (429) with no retries remaining.');
        err.status = 429;
        throw err;
      }
      const waitMs = Math.min(parseRetryAfterMs(res), MAX_RETRY_AFTER_WAIT_MS);
      await sleep(waitMs);
      return this._authedRequest(pathSuffix, options, { retriesLeft429: retriesLeft429 - 1 });
    }

    if (res.status === 401) {
      await this.refresh();
      const retryRes = assertNoRedirect(
        await this.fetchImpl(`${this.apiBase}${pathSuffix}`, {
          ...options,
          redirect: 'manual',
          headers: { ...(this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}), ...options.headers },
        }),
        `${options.method || 'GET'} ${pathSuffix} (retry after refresh)`
      );
      this.pacer.recordRequest();
      return this._parse(retryRes);
    }
    return this._parse(res);
  }

  async listMedia() {
    return this._authedRequest('/admin/media', { method: 'GET' });
  }

  async getAboutContent() {
    return this._authedRequest('/admin/content?type=pages%2Fabout', { method: 'GET' });
  }

  // Generic, type-parameterized content methods -- added for Stage B (CMS
  // reference migration) and deliberately reusable for any future section
  // (Testimonials/Awards/Gallery/Events/...), not just pages/about.
  // getAboutContent() above is left untouched for Stage A's existing tests.
  async getContentByType(type) {
    return this._authedRequest(`/admin/content?type=${encodeURIComponent(type)}`, { method: 'GET' });
  }

  // PUT /admin/content -- writes draftData ONLY, never the live published
  // `data` (confirmed in content.admin.controller.js's upsertDraftContent).
  async putContentByType(type, data) {
    return this._authedRequest('/admin/content', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, data }),
    });
  }

  // POST /admin/content/publish -- promotes draftData to the live `data`.
  // Never called by Stage A; Stage B gates this behind its own separate
  // --publish flag and confirmation, independent of the draft-write step.
  async publishContentByType(type) {
    return this._authedRequest('/admin/content/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type }),
    });
  }

  async uploadImage({ buffer, filename, mimeType, altText }) {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), filename);
    if (altText) form.append('altText', altText);
    return this._authedRequest('/admin/media', { method: 'POST', body: form });
  }
}

// --- Interactive, non-persisted credential prompts --------------------------
export function promptLine(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); }));
}

// Masks the password as it's typed (no echo of real characters), never writes
// it anywhere, and only ever holds it in a local variable the caller passes
// straight into login() -- never assigned to a module-level/global variable.
export function promptHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.resume();
    stdin.setEncoding('utf8');
    if (stdin.isTTY) stdin.setRawMode(true);
    let value = '';
    const onData = (char) => {
      const c = char.toString('utf8');
      if (c === '\n' || c === '\r' || c === '\u0004') {
        stdin.removeListener('data', onData);
        if (stdin.isTTY) stdin.setRawMode(!!wasRaw);
        stdin.pause();
        process.stdout.write('\n');
        resolve(value);
      } else if (c === '\u0003') {
        process.stdout.write('\n');
        process.exit(130);
      } else if (c === '\u007f' || c === '\b') {
        value = value.slice(0, -1);
      } else {
        value += c;
      }
    };
    stdin.on('data', onData);
  });
}

// --- Orchestration -----------------------------------------------------------
function buildAltText(row) {
  return `team-media-migration:${row.SHA256}`;
}

// Resolves which existing Media record (if any) a row already claims,
// strictly preferring the strongest identifier available: an exact MediaID,
// then an exact CloudFrontURL. If the row claims one of these but the Media
// Library no longer has a matching record, that is treated as ambiguous
// (someone/something deleted or changed it out from under this ledger), not
// "must be new" -- requirement 3.
function resolveClaimedRecord(row, mediaList) {
  if (row.MediaID) {
    const byId = mediaList.find((m) => String(m._id) === String(row.MediaID));
    return { record: byId || null, matchedBy: 'MediaID', claimedButMissing: !byId };
  }
  if (row.CloudFrontURL) {
    const byUrl = findMediaByUrl(mediaList, row.CloudFrontURL);
    return { record: byUrl, matchedBy: 'CloudFrontURL', claimedButMissing: !byUrl };
  }
  return { record: null, matchedBy: null, claimedButMissing: false };
}

export async function main({
  apiBase = process.env.TEAM_MEDIA_API_BASE_URL,
  expectedCdnOrigin = process.env.TEAM_MEDIA_EXPECTED_CDN_ORIGIN,
  imagesDir = process.env.TEAM_MEDIA_IMAGES_DIR || path.join(DEFAULT_PACKAGE_DIR, 'images'),
  sourceCsvPath = process.env.TEAM_MEDIA_SOURCE_CSV || path.join(DEFAULT_PACKAGE_DIR, 's3-migration-mapping.csv'),
  outputCsvPath = process.env.TEAM_MEDIA_LEDGER_PATH,
  freshRun = process.env.TEAM_MEDIA_FRESH_RUN === 'true',
  commit = process.argv.includes('--commit'),
  confirmTarget = async (msg) => {
    const answer = await promptLine(msg);
    return answer === 'CONFIRM';
  },
  confirmRoster = async (msg) => {
    const answer = await promptLine(msg);
    return answer === 'ROSTER-APPROVED';
  },
  promptEmail = async () => process.env.TEAM_MEDIA_ADMIN_EMAIL || (await promptLine('Admin email: ')),
  promptPassword = async () => promptHidden('Admin password (hidden): '),
  promptMfaCode = async () => promptLine('MFA code: '),
  client,
  verifyFetchImpl = fetch,
} = {}) {
  console.log('='.repeat(72));
  console.log(`Team/Leadership media Stage A (Admin API upload) -- mode: ${commit ? 'COMMIT (will upload)' : 'DRY-RUN (no uploads)'}`);
  console.log('='.repeat(72));

  apiBase = requireEnv('TEAM_MEDIA_API_BASE_URL', apiBase);
  expectedCdnOrigin = requireEnv('TEAM_MEDIA_EXPECTED_CDN_ORIGIN', expectedCdnOrigin);

  console.log(`\nAPI target:  ${apiBase}`);
  console.log(`CDN origin:  ${expectedCdnOrigin}`);
  const confirmed = await confirmTarget('\nType CONFIRM to proceed against exactly this API target and CDN origin: ');
  if (!confirmed) {
    console.error('\nABORT -- target not confirmed.');
    process.exitCode = 1;
    return { aborted: true };
  }

  // Requirement 5: a STABLE default ledger path (never timestamped) so a
  // plain restart with no arguments naturally resumes the same ledger. A
  // genuinely fresh run is an explicit opt-in (TEAM_MEDIA_FRESH_RUN=true),
  // never the silent default.
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const resolvedOutputCsvPath =
    outputCsvPath ||
    (freshRun
      ? path.join(BACKUP_ROOT, `team-media-api-migration-${timestamp}`, 'team-media-api-migration-mapping.csv')
      : path.join(DEFAULT_LEDGER_DIR, 'team-media-api-migration-mapping.csv'));

  // Requirement 5: prevent concurrent executions against the same ledger.
  // Never auto-removed on conflict -- same fail-closed contract as
  // blogImageManifest.js's own lock, reused here unchanged.
  const lockPath = path.join(path.dirname(resolvedOutputCsvPath), LOCK_FILE_NAME);
  acquireProductionUrlMapLock(lockPath);
  try {
    return await runMigration({
      apiBase,
      expectedCdnOrigin,
      imagesDir,
      sourceCsvPath,
      resolvedOutputCsvPath,
      commit,
      confirmRoster,
      promptEmail,
      promptPassword,
      promptMfaCode,
      client,
      verifyFetchImpl,
    });
  } finally {
    releaseProductionUrlMapLock(lockPath);
  }
}

async function runMigration({ apiBase, expectedCdnOrigin, imagesDir, sourceCsvPath, resolvedOutputCsvPath, commit, confirmRoster, promptEmail, promptPassword, promptMfaCode, client, verifyFetchImpl }) {
  const sourceText = fs.readFileSync(sourceCsvPath, 'utf8');
  const { header: sourceHeader } = parseCsv(sourceText);
  const header = sourceHeader.includes('Notes') ? sourceHeader : [...sourceHeader, 'Notes'];

  let rows;
  let resuming = false;
  if (fs.existsSync(resolvedOutputCsvPath)) {
    resuming = true;
    ({ rows } = parseCsv(fs.readFileSync(resolvedOutputCsvPath, 'utf8')));
    console.log(`\n[OK] Resuming from existing ledger: ${resolvedOutputCsvPath}`);
  } else {
    ({ rows } = parseCsv(sourceText));
    rows = rows.map((r) => ({ ...r, Notes: '' }));
    console.log(`\n[OK] Starting a fresh ledger: ${resolvedOutputCsvPath}`);
    // Written immediately (requirement 11: "maintain a separate resumable
    // mapping CSV") so the resumable copy exists from the very start of a
    // run -- including a pure dry-run that uploads nothing -- rather than
    // only appearing once the first row happens to reach a verified/reused/
    // failed state.
    writeCsvAtomic(resolvedOutputCsvPath, header, rows);
  }

  // Requirement 7: seed the operator-confirmed pilot's exact CloudFront URL/
  // S3 key onto its matching row BEFORE any per-row processing, so it
  // resolves through the exact-identifier path (resolveClaimedRecord) rather
  // than the fuzzier filename fallback. Only fills a row that doesn't
  // already carry its own recorded URL (never overwrites a later real run's
  // own recorded value), and never marks it VERIFIED here -- the independent
  // re-verification later in this function still applies in full.
  for (const row of rows) {
    const pilot = KNOWN_PILOT_UPLOADS[row.UploadFile];
    if (pilot && !row.CloudFrontURL) {
      row.CloudFrontURL = pilot.cloudFrontUrl;
      row.S3ObjectKey = pilot.s3Key;
    }
  }

  // Hard stop on any UNRESOLVED row, in every mode (dry-run or commit),
  // before anything else runs. An UNRESOLVED row means a prior attempt
  // genuinely couldn't be confirmed to have succeeded or failed -- resuming
  // must never silently re-attempt it (which could create a duplicate S3
  // object if the original attempt had actually succeeded) or silently treat
  // it as "a fresh file to upload" (same risk). The only way past this is a
  // human manually investigating the Media Library and editing this row's
  // UploadStatus in the ledger themselves -- there is no in-script override.
  const unresolvedRows = rows.filter((r) => r.UploadStatus === 'UNRESOLVED');
  if (unresolvedRows.length) {
    console.error(`\nABORT -- ${unresolvedRows.length} row(s) in this ledger are UNRESOLVED from a prior run and require manual reconciliation before this script can proceed:`);
    for (const r of unresolvedRows) console.error(`    ${r.Name} (${r.UploadFile}): ${r.Notes}`);
    console.error('\nInvestigate each one directly against the Media Library, then edit its UploadStatus in the ledger CSV yourself (e.g. to VERIFIED with the confirmed MediaID/CloudFrontURL, or to FAILED to accept it as a genuine loss and allow a retry) before re-running.');
    process.exitCode = 1;
    return { aborted: true, unresolvedRows };
  }

  // --- Validate every local file up front (requirement 5 of the original
  // spec; file/hash/size/format/limit validation) --------------------------
  console.log('\n--- Validating local images against the CSV (hash, size, format, limit) ---');
  const validation = [];
  for (const row of rows) {
    const filePath = path.join(imagesDir, row.UploadFile);
    if (!fs.existsSync(filePath)) {
      validation.push({ row, ok: false, reasons: [`Local file not found: ${filePath}`] });
      continue;
    }
    const buffer = fs.readFileSync(filePath);
    const result = validateLocalImage({ row, buffer });
    validation.push({ row, ...result });
  }
  const invalid = validation.filter((v) => !v.ok);
  for (const v of invalid) console.error(`  [INVALID] ${v.row.Name} (${v.row.UploadFile}): ${v.reasons.join('; ')}`);
  console.log(`[OK] ${validation.length - invalid.length}/${validation.length} local images passed validation.`);
  if (invalid.length) {
    console.error('\nABORT -- fix or exclude the invalid file(s) above before proceeding. Reconcile before retrying (requirement 13).');
    process.exitCode = 1;
    return { aborted: true, invalid };
  }

  // --- Auth: login (+ MFA if required) --------------------------------------
  const apiClient = client || new TeamMediaApiClient({ apiBase });
  const email = await promptEmail();
  const password = await promptPassword();
  // `password` is used exactly once, right here, and never again, logged, or
  // written anywhere -- TeamMediaApiClient.login() itself never stores it
  // either (only the resulting accessToken/refresh cookie are kept).
  const loginResult = await apiClient.login(email, password);
  if (loginResult.mfaEnrollmentRequired) {
    console.error('\nABORT -- this account has not completed MFA enrollment yet. Complete enrollment once via the real admin UI, then re-run this script.');
    process.exitCode = 1;
    return { aborted: true };
  }
  if (loginResult.mfaRequired) {
    const code = await promptMfaCode();
    await apiClient.verifyMfa(loginResult.mfaToken, code);
  }
  console.log('[OK] Authenticated.');

  // --- Reconcile live Core Team / Leadership roster (requirement 2) ---------
  console.log('\n--- Reconciling live pages/about roster against the CSV (read-only) ---');
  const aboutContent = await apiClient.getAboutContent();
  const liveData = aboutContent.draftData ?? aboutContent.data ?? {};
  const liveCoreTeamEntries = (liveData.CORE_TEAMS || []).flatMap((g) =>
    (g.people || []).map((p) => ({ name: p.name, section: g.heading, imageUrl: p.image?.url ?? null }))
  );
  const liveLeadershipEntries = [
    ...(liveData.BOARD || []).map((p) => ({ name: p.name, section: 'BOARD', imageUrl: p.image?.url ?? null })),
    ...(liveData.ADVISORS || []).map((p) => ({ name: p.name, section: 'ADVISORS', imageUrl: p.image?.url ?? null })),
    ...(liveData.COMMITTEE || []).map((p) => ({ name: p.name, section: 'COMMITTEE', imageUrl: p.image?.url ?? null })),
  ];
  const csvCoreTeamEntries = rows.filter((r) => r.Page === 'Core Team').map((r) => ({ name: r.Name, section: r.Section }));
  const csvLeadershipEntries = rows.filter((r) => r.Page === 'Leadership').map((r) => ({ name: r.Name, section: r.Section }));
  const coreTeamRecon = reconcileRoster({ liveEntries: liveCoreTeamEntries, csvEntries: csvCoreTeamEntries });
  const leadershipRecon = reconcileRoster({ liveEntries: liveLeadershipEntries, csvEntries: csvLeadershipEntries });

  function printRecon(label, recon) {
    console.log(`[roster] ${label}: ${recon.missing.length} missing, ${recon.additional.length} additional, ${recon.duplicates.length} duplicate, ${recon.mismatched.length} mismatched.`);
    for (const m of recon.missing) console.log(`    MISSING (in CSV, not live): ${m.name} -- section "${m.section}"`);
    for (const a of recon.additional) console.log(`    ADDITIONAL (live, not in this package): ${a.name} -- section "${a.section}", current image: ${a.currentImageUrl || '(none)'}`);
    for (const d of recon.duplicates) console.log(`    DUPLICATE (${d.where}): ${d.name} appears ${d.count} times`);
    for (const m of recon.mismatched) console.log(`    MISMATCHED section: ${m.name} -- CSV says "${m.csvSection}", live has "${m.liveSection}", current image: ${m.currentImageUrl || '(none)'}`);
  }
  printRecon('Core Team', coreTeamRecon);
  printRecon('Leadership', leadershipRecon);

  const rosterClean = coreTeamRecon.isClean && leadershipRecon.isClean;
  if (commit && !rosterClean) {
    console.error('\nThe roster above is not fully reconciled (see MISSING/ADDITIONAL/DUPLICATE/MISMATCHED entries listed above).');
    const rosterApproved = await confirmRoster('Type ROSTER-APPROVED to proceed with uploads despite the discrepancies above, or anything else to abort: ');
    if (!rosterApproved) {
      console.error('\nABORT -- roster discrepancies not explicitly approved. Reconcile before retrying (requirement 2).');
      process.exitCode = 1;
      return { aborted: true, coreTeamRecon, leadershipRecon };
    }
    console.log('[OK] Roster discrepancies explicitly approved by the operator.');
  }

  // --- List the Media Library once; resolve the pilot (requirement 7) -------
  console.log('\n--- Retrieving the existing Media Library (read-only) ---');
  const mediaList = await apiClient.listMedia();
  console.log(`[OK] ${mediaList.length} existing Media record(s) retrieved.`);

  // --- Upload / resume loop ---------------------------------------------------
  const summary = { uploaded: 0, reused: 0, verified: 0, failed: 0, pending: 0, unresolved: 0 };
  for (const row of rows) {
    const filePath = path.join(imagesDir, row.UploadFile);
    const buffer = fs.readFileSync(filePath);
    const mimeType = extensionMimeType(row.UploadFile);
    const localSha256 = sha256Hex(buffer);

    // Requirement 3: a row already marked VERIFIED is NEVER skipped on local
    // hash alone -- its claimed MediaID/CloudFrontURL is independently
    // re-resolved against the live Media Library and its actual remote bytes
    // are re-downloaded and re-hashed below, every single run.
    const claim = resolveClaimedRecord(row, mediaList);
    if (claim.claimedButMissing) {
      console.error(`\nABORT -- ledger/remote drift for "${row.Name}": the ledger claims ${claim.matchedBy} "${row.MediaID || row.CloudFrontURL}" but no matching record exists in the live Media Library anymore. Reconcile before retrying.`);
      process.exitCode = 1;
      return { aborted: true, summary };
    }

    let existingMatch = claim.record;
    let wasAlreadyVerified = row.UploadStatus === 'VERIFIED' && !!existingMatch;
    if (!existingMatch && !row.MediaID && !row.CloudFrontURL) {
      // Never attempted before by identifier -- last-resort filename check,
      // never trusted alone (requirement 8): still independently re-verified
      // below exactly like every other path.
      const byName = findMediaByFilename(mediaList, row.UploadFile);
      if (byName.length === 1) existingMatch = byName[0];
      else if (byName.length > 1) {
        console.error(`\nABORT -- ambiguous: ${byName.length} existing Media records share filename "${row.UploadFile}" with no recorded identifier to disambiguate. Reconcile before retrying.`);
        process.exitCode = 1;
        return { aborted: true, summary };
      }
    }

    if (existingMatch) {
      if (row.S3ObjectKey && existingMatch.storageKey !== row.S3ObjectKey) {
        console.error(`\nABORT -- ledger/remote drift for "${row.Name}": ledger records S3 key "${row.S3ObjectKey}" but the matched Media record's actual key is "${existingMatch.storageKey}". Reconcile before retrying.`);
        process.exitCode = 1;
        return { aborted: true, summary };
      }
      const check = await verifyUploadedAsset({
        url: existingMatch.url,
        expectedSha256: localSha256,
        expectedSize: buffer.length,
        expectedMimeType: mimeType,
        expectedCdnOrigin,
        fetchImpl: verifyFetchImpl,
      });
      if (!check.ok) {
        console.error(`\nABORT -- integrity mismatch reusing existing Media record for "${row.Name}": ${check.reasons.join('; ')}`);
        process.exitCode = 1;
        return { aborted: true, summary };
      }
      row.S3ObjectKey = existingMatch.storageKey;
      row.CloudFrontURL = existingMatch.url;
      row.MediaID = existingMatch._id;
      row.SHA256 = localSha256;
      row.UploadStatus = 'VERIFIED';
      row.Notes = wasAlreadyVerified ? 'Re-verified existing Media record (MediaID, CloudFront URL, remote size and SHA-256 all independently re-checked).' : 'Reused existing Media record (independently re-verified).';
      if (wasAlreadyVerified) summary.verified += 1;
      else summary.reused += 1;
      writeCsvAtomic(resolvedOutputCsvPath, header, rows);
      continue;
    }

    if (!commit) {
      console.log(`  [dry-run] would upload: ${row.Name} (${row.UploadFile})`);
      summary.pending += 1;
      continue;
    }

    try {
      const doc = await apiClient.uploadImage({ buffer, filename: row.UploadFile, mimeType, altText: buildAltText(row) });
      const check = await verifyUploadedAsset({
        url: doc.url,
        expectedSha256: localSha256,
        expectedSize: buffer.length,
        expectedMimeType: mimeType,
        expectedCdnOrigin,
        fetchImpl: verifyFetchImpl,
      });
      if (!check.ok) {
        row.UploadStatus = 'AMBIGUOUS';
        row.Notes = `Uploaded but post-upload verification failed: ${check.reasons.join('; ')}`;
        writeCsvAtomic(resolvedOutputCsvPath, header, rows);
        console.error(`\nABORT -- ${row.Notes}. Reconcile before retrying.`);
        process.exitCode = 1;
        return { aborted: true, summary };
      }
      row.S3ObjectKey = doc.storageKey;
      row.CloudFrontURL = doc.url;
      row.MediaID = doc._id;
      row.SHA256 = localSha256;
      row.UploadStatus = 'VERIFIED';
      row.Notes = '';
      summary.uploaded += 1;
      summary.verified += 1;
      writeCsvAtomic(resolvedOutputCsvPath, header, rows);
      console.log(`  [OK] ${row.Name} -> ${doc.url}`);
    } catch (err) {
      // Requirement 4: the POST may have actually succeeded server-side even
      // though this client never got (or couldn't trust) the response --
      // network interruption, timeout, or any other ambiguous failure. Never
      // blindly retry the POST (that risks a duplicate S3 object/Media
      // record); always reconcile against the real Media Library first,
      // using this row's own unique altText marker (embeds its SHA-256) as
      // the only trustworthy way to tell "it actually landed" apart from "it
      // didn't."
      const outcome = await reconcileAmbiguousUpload({ apiClient, row, localSha256, size: buffer.length, mimeType, expectedCdnOrigin, fetchImpl: verifyFetchImpl });
      if (outcome.resolved === 'verified') {
        row.S3ObjectKey = outcome.record.storageKey;
        row.CloudFrontURL = outcome.record.url;
        row.MediaID = outcome.record._id;
        row.SHA256 = localSha256;
        row.UploadStatus = 'VERIFIED';
        row.Notes = `Upload response was lost/errored (${err.message}), but Media Library reconciliation confirmed the upload actually succeeded (matched by its unique marker, independently re-verified).`;
        summary.uploaded += 1;
        summary.verified += 1;
        writeCsvAtomic(resolvedOutputCsvPath, header, rows);
        console.log(`  [OK, reconciled] ${row.Name} -> ${outcome.record.url}`);
        continue;
      }
      if (outcome.resolved === 'ambiguous') {
        row.UploadStatus = 'AMBIGUOUS';
        row.Notes = outcome.reason;
        writeCsvAtomic(resolvedOutputCsvPath, header, rows);
        console.error(`\nABORT -- ${row.Notes}. Reconcile before retrying.`);
        process.exitCode = 1;
        return { aborted: true, summary };
      }
      // outcome.resolved === 'not-found' -- the upload attempt errored (a
      // timeout, a dropped connection, an unexpected response, or an auth
      // failure) and reconciliation found no matching record. This is NOT
      // treated as a confirmed, safe-to-retry failure: a slow server-side
      // write could still land after this check ran, and a plain "FAILED"
      // status would let the next run's resume logic silently re-attempt
      // the exact same upload with no human ever having looked at it --
      // risking a duplicate S3 object/Media record the next time it's run.
      // Marked UNRESOLVED instead, and the ENTIRE RUN STOPS here: resuming
      // this ledger will itself refuse to proceed past an UNRESOLVED row
      // (see the pre-loop scan above) until a human has manually confirmed,
      // outside this script, whether the upload actually happened, and
      // edited this row's status accordingly.
      row.UploadStatus = 'UNRESOLVED';
      row.Notes =
        err.status != null
          ? `Upload failed (HTTP ${err.status}: ${err.message}) and no matching record was found in the Media Library after reconciliation.`
          : `Upload attempt produced an uncertain result (${err.message} -- no definitive HTTP response was received) and no matching record was found in the Media Library after reconciliation.`;
      summary.unresolved += 1;
      writeCsvAtomic(resolvedOutputCsvPath, header, rows);
      console.error(`\nABORT -- ${row.Notes} Manually reconcile (check the Media Library and, if needed, wait and re-check for a delayed write) before editing this row's status and retrying.`);
      process.exitCode = 1;
      return { aborted: true, summary };
    }
  }

  await apiClient.logout();

  console.log('\n--- Stage A summary ---');
  console.log(`Uploaded:  ${summary.uploaded}`);
  console.log(`Reused:    ${summary.reused}`);
  console.log(`Verified:  ${summary.verified}`);
  console.log(`Failed:    ${summary.failed}`);
  console.log(`Pending:   ${summary.pending} (dry-run only)`);
  console.log(`Unresolved:${summary.unresolved} (requires manual reconciliation before any retry)`);
  console.log(`\nLedger: ${resolvedOutputCsvPath}`);
  console.log(resuming ? '(resumed from a prior run)' : '(fresh run)');
  if (!commit) console.log('\nDRY-RUN complete -- no uploads were performed. Re-run with --commit after operator approval.');

  return { summary, outputCsvPath: resolvedOutputCsvPath, coreTeamRecon, leadershipRecon };
}

// Requirement 4: re-lists the Media Library and looks for a record carrying
// this exact row's unique altText marker (team-media-migration:<SHA256>) --
// never by filename alone. Independently re-verifies the candidate's actual
// bytes before ever trusting it. Returns one of three outcomes, never a
// silent guess: 'verified' (confirmed it already exists, safe to reuse,
// never re-upload), 'ambiguous' (a candidate exists but failed verification,
// or more than one candidate shares the marker -- must stop), or 'not-found'
// (safe to record as a genuine failure; nothing was created).
export async function reconcileAmbiguousUpload({ apiClient, row, localSha256, size, mimeType, expectedCdnOrigin, fetchImpl }) {
  const marker = buildAltText(row);
  let freshList;
  try {
    freshList = await apiClient.listMedia();
  } catch (reconcileErr) {
    return { resolved: 'ambiguous', reason: `Upload failed and Media Library reconciliation itself also failed (${reconcileErr.message}) -- cannot determine whether the upload actually succeeded.` };
  }
  const candidates = freshList.filter((m) => m.altText === marker);
  if (candidates.length > 1) {
    return { resolved: 'ambiguous', reason: `${candidates.length} existing Media records share the marker "${marker}" -- cannot safely tell which (if any) corresponds to this exact upload attempt.` };
  }
  if (candidates.length === 0) {
    return { resolved: 'not-found' };
  }
  const check = await verifyUploadedAsset({ url: candidates[0].url, expectedSha256: localSha256, expectedSize: size, expectedMimeType: mimeType, expectedCdnOrigin, fetchImpl });
  if (!check.ok) {
    return { resolved: 'ambiguous', reason: `A record matching this upload's marker was found, but failed integrity verification: ${check.reasons.join('; ')}` };
  }
  return { resolved: 'verified', record: candidates[0] };
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('\nUNEXPECTED ERROR:', err.message);
    process.exitCode = 1;
  });
}
