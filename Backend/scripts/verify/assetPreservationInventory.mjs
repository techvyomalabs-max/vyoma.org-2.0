// MANDATORY PROJECT SAFETY REQUIREMENT -- Priority 3: a safe, reusable
// local preservation workflow for first-party external assets (images,
// PDFs, audio) still hosted on vyoma.org / vyomalabs-lms.b-cdn.net /
// digitalsanskrit.b-cdn.net etc., ahead of a future AWS migration.
//
// This tool NEVER writes to vyoma.org or any other remote host -- every
// network call is a plain HTTP GET/HEAD read. It never claims an asset is
// "preserved" from a HEAD check alone: a manifest entry's status is only
// ever one of 'not-checked' (default, before this tool runs at all),
// 'checked-not-downloaded' (HEAD-confirmed reachable; nothing saved
// locally yet -- the default outcome, dry-run), or 'downloaded-verified'
// (the actual bytes were fetched, written to --save-dir, and the SHA256
// recorded below was independently recomputed from the saved file on
// disk, not merely from the in-memory response).
//
// Usage:
//   Dry-run (default; HEAD-check every manifest entry, no download):
//     node scripts/verify/assetPreservationInventory.mjs --manifest <manifest.json> --out-dir <dir>
//   Real download + SHA256 verification of the saved files:
//     node scripts/verify/assetPreservationInventory.mjs --manifest <manifest.json> --out-dir <dir> --save-dir <dir> --commit
//
// Manifest format (a plain JSON array):
//   [{ "module": "pressRadio", "url": "https://...", "expectedMimePrefix": "audio/" }, ...]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

function parseArgs(argv) {
  const args = { commit: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--manifest') args.manifest = argv[++i];
    else if (a === '--out-dir') args.outDir = argv[++i];
    else if (a === '--save-dir') args.saveDir = argv[++i];
    else if (a === '--commit') args.commit = true;
  }
  return args;
}

function sanitizeFilenameSegment(s) {
  return s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

// Tracks every local path this run has already written to, across all
// checkOneAsset() calls -- found necessary during a real run: two
// different newsletter "flipbook" URLs on two different hosts both ended
// in /index.html, and deriving the local filename from the URL basename
// alone collided them into the same file, silently overwriting the
// first one despite both being reported "downloaded-verified". Never
// reset between calls within one runInventory() invocation.
const writtenLocalPaths = new Map(); // localPath -> url that wrote it first

export async function checkOneAsset(entry, { commit, saveDir }) {
  const result = {
    module: entry.module,
    url: entry.url,
    expectedMimePrefix: entry.expectedMimePrefix || null,
    status: 'not-checked',
    httpStatus: null,
    contentType: null,
    contentLengthHeader: null,
    localPath: null,
    byteLength: null,
    sha256: null,
    error: null,
  };
  try {
    const headRes = await fetch(entry.url, { method: 'HEAD' });
    result.httpStatus = headRes.status;
    result.contentType = headRes.headers.get('content-type');
    result.contentLengthHeader = headRes.headers.get('content-length');
    if (!headRes.ok) {
      result.status = 'unreachable';
      return result;
    }
    if (entry.expectedMimePrefix && result.contentType && !result.contentType.startsWith(entry.expectedMimePrefix)) {
      result.status = 'unexpected-content-type';
      return result;
    }
    result.status = 'checked-not-downloaded';

    if (!commit) return result;

    const getRes = await fetch(entry.url);
    if (!getRes.ok) {
      result.status = 'download-failed';
      result.error = `GET returned HTTP ${getRes.status}`;
      return result;
    }
    const buf = Buffer.from(await getRes.arrayBuffer());
    const moduleDir = path.join(saveDir, sanitizeFilenameSegment(entry.module));
    // Local path mirrors the URL's own host + full path structure (not
    // just the basename) -- two different URLs on two different hosts
    // (or different directories on the same host) that happen to share a
    // filename, e.g. two separate ".../index.html" pages, must never
    // collide onto the same local file. See writtenLocalPaths above for
    // why this matters and the real collision it was found from.
    const u = new URL(entry.url);
    const hostSegment = sanitizeFilenameSegment(u.hostname);
    const pathSegments = u.pathname.split('/').filter(Boolean).map((s) => sanitizeFilenameSegment(decodeURIComponent(s)));
    const filename = pathSegments.length ? pathSegments[pathSegments.length - 1] : 'asset';
    const dirSegments = pathSegments.slice(0, -1);
    const targetDir = path.join(moduleDir, hostSegment, ...dirSegments);
    fs.mkdirSync(targetDir, { recursive: true });
    const localPath = path.join(targetDir, filename);

    if (writtenLocalPaths.has(localPath) && writtenLocalPaths.get(localPath) !== entry.url) {
      result.status = 'duplicate-path-collision';
      result.error = `Local path already written by a different URL this run: ${writtenLocalPaths.get(localPath)}`;
      result.localPath = localPath;
      return result;
    }
    writtenLocalPaths.set(localPath, entry.url);
    fs.writeFileSync(localPath, buf);
    const diskBuf = fs.readFileSync(localPath);
    if (Buffer.compare(diskBuf, buf) !== 0) {
      result.status = 'download-failed';
      result.error = 'Saved file did not read back byte-identical to the fetched response.';
      return result;
    }
    result.localPath = localPath;
    result.byteLength = diskBuf.length;
    result.sha256 = crypto.createHash('sha256').update(diskBuf).digest('hex');
    result.status = 'downloaded-verified';
    return result;
  } catch (err) {
    result.status = 'error';
    result.error = err?.message || String(err);
    return result;
  }
}

export async function runInventory({ manifest, commit, saveDir }) {
  writtenLocalPaths.clear(); // scoped to THIS run only, never leaks across separate runInventory() calls
  const results = [];
  for (const entry of manifest) {
    const r = await checkOneAsset(entry, { commit, saveDir });
    results.push(r);
    console.log(`  [${r.status.padEnd(24)}] ${entry.module.padEnd(20)} ${entry.url}`);
  }
  const summary = results.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1;
    return acc;
  }, {});
  return { capturedAt: new Date().toISOString(), mode: commit ? 'download-and-verify' : 'dry-run-head-check-only', totalEntries: manifest.length, summary, results };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.manifest) throw new Error('--manifest <manifest.json> is required.');
  if (args.commit && !args.saveDir) throw new Error('--save-dir is required when --commit is passed.');
  const manifest = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
  const outDir = args.outDir || 'E:\\vyoma-migration-backups';

  console.log('='.repeat(72));
  console.log(`Asset preservation inventory -- mode: ${args.commit ? 'DOWNLOAD + VERIFY' : 'DRY-RUN (HEAD check only, nothing saved)'}`);
  console.log(`Manifest entries: ${manifest.length}`);
  console.log('='.repeat(72));

  const report = await runInventory({ manifest, commit: args.commit, saveDir: args.saveDir });

  fs.mkdirSync(outDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(outDir, `asset-preservation-inventory-${timestamp}.json`);
  const text = JSON.stringify(report, null, 2);
  fs.writeFileSync(outPath, text);
  const writtenText = fs.readFileSync(outPath, 'utf8');
  if (writtenText !== text) throw new Error('FATAL: inventory report read-back did not match what was written.');

  console.log(`\n[OK] Wrote asset preservation inventory: ${outPath}`);
  console.log('[OK] Summary:', JSON.stringify(report.summary));
  console.log('\n--- ASSET PRESERVATION INVENTORY COMPLETE ---');
}

const isDirectCliInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectCliInvocation) {
  main().catch((err) => {
    console.error('FAILED:', err.message);
    process.exitCode = 1;
  });
}
