// BLOG-MIG-07/08 — regression tests for the shared production URL mapping
// safety helpers added to blogImageManifest.js: the fail-closed
// status/source provenance gate in buildProductionImageUrlMap(), the
// exclusive lock (acquireProductionUrlMapLock/releaseProductionUrlMapLock),
// assertCompatibleExistingProductionUrlMap(), and the atomic
// write-then-rename writer (writeProductionUrlMapAtomic()).
//
// Every test here uses an isolated, disposable path under os.tmpdir() --
// never the real, shared, gitignored blog-image-production-urls.json (or
// its .lock) that a real migration run may have legitimately already
// populated. No database, no network, no real S3/AWS access anywhere in
// this file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildProductionImageUrlMap,
  KNOWN_PRODUCTION_URL_MAP_SOURCES,
  acquireProductionUrlMapLock,
  releaseProductionUrlMapLock,
  assertCompatibleExistingProductionUrlMap,
  writeProductionUrlMapAtomic,
} from '../../../scripts/wordpress/import/blogImageManifest.js';

function isolatedPath(label) {
  return path.join(os.tmpdir(), `vyoma-test-${label}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
}

// ---------------------------------------------------------------------------
// 1. buildProductionImageUrlMap — fail-closed status/source gate
// ---------------------------------------------------------------------------

test('buildProductionImageUrlMap rejects the entire mapping when status/source is missing (legacy/hand-edited shape)', () => {
  const manifest = { rows: [{ postSlug: 'a', originalUrl: 'https://x.test/1', productionUrl: 'https://good.example/1.png' }] };
  const { productionUrlMap, invalidRows } = buildProductionImageUrlMap(manifest);
  assert.equal(productionUrlMap.size, 0, 'no row may be trusted when the whole mapping has no verified provenance');
  assert.equal(invalidRows.length, 1, 'the whole mapping is rejected as a single reason, not per-row');
  assert.match(invalidRows[0].reason, /unknown or missing provenance/);
});

test('buildProductionImageUrlMap rejects a mapping whose source is not a known migration method', () => {
  const manifest = { status: 'verified', source: 'someUnknownScript', rows: [{ postSlug: 'a', originalUrl: 'https://x.test/1', productionUrl: 'https://good.example/1.png' }] };
  const { productionUrlMap, invalidRows } = buildProductionImageUrlMap(manifest);
  assert.equal(productionUrlMap.size, 0);
  assert.equal(invalidRows.length, 1);
});

test('buildProductionImageUrlMap rejects a mapping whose status is present but not exactly "verified"', () => {
  const manifest = { status: 'partial', source: 'uploadBlogImagesToS3', rows: [{ postSlug: 'a', originalUrl: 'https://x.test/1', productionUrl: 'https://good.example/1.png' }] };
  const { productionUrlMap, invalidRows } = buildProductionImageUrlMap(manifest);
  assert.equal(productionUrlMap.size, 0);
  assert.equal(invalidRows.length, 1);
});

test('buildProductionImageUrlMap accepts and processes rows normally once status/source are verified and known', () => {
  for (const source of KNOWN_PRODUCTION_URL_MAP_SOURCES) {
    const manifest = {
      status: 'verified',
      source,
      rows: [{ postSlug: 'a', originalUrl: 'https://x.test/1', productionUrl: 'https://good.example/1.png' }],
    };
    const { productionUrlMap, invalidRows } = buildProductionImageUrlMap(manifest);
    assert.deepEqual(invalidRows, [], `source "${source}" must be recognized`);
    assert.equal(productionUrlMap.get('a|https://x.test/1'), 'https://good.example/1.png');
  }
});

// ---------------------------------------------------------------------------
// 2. Exclusive lock
// ---------------------------------------------------------------------------

test('acquireProductionUrlMapLock/releaseProductionUrlMapLock: a normal acquire-then-release round trip leaves no lock file behind', () => {
  const lockPath = isolatedPath('lock-roundtrip');
  assert.equal(fs.existsSync(lockPath), false);
  acquireProductionUrlMapLock(lockPath);
  assert.equal(fs.existsSync(lockPath), true);
  releaseProductionUrlMapLock(lockPath);
  assert.equal(fs.existsSync(lockPath), false);
});

test('acquireProductionUrlMapLock refuses (throws) when a lock already exists, and never removes or modifies it', () => {
  const lockPath = isolatedPath('lock-conflict');
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  fs.writeFileSync(lockPath, 'pre-existing-lock-content-from-a-crashed-or-concurrent-run');
  try {
    assert.throws(() => acquireProductionUrlMapLock(lockPath), /lock already exists/);
    assert.equal(fs.readFileSync(lockPath, 'utf8'), 'pre-existing-lock-content-from-a-crashed-or-concurrent-run', 'the existing lock must never be overwritten by a failed acquire attempt');
  } finally {
    fs.unlinkSync(lockPath);
  }
});

test('releaseProductionUrlMapLock is a safe no-op when no lock file exists', () => {
  const lockPath = isolatedPath('lock-absent');
  assert.equal(fs.existsSync(lockPath), false);
  assert.doesNotThrow(() => releaseProductionUrlMapLock(lockPath));
});

// ---------------------------------------------------------------------------
// 3. assertCompatibleExistingProductionUrlMap — provenance gate
// ---------------------------------------------------------------------------

test('assertCompatibleExistingProductionUrlMap does not throw when no mapping file exists yet', () => {
  const mapPath = isolatedPath('provenance-absent');
  assert.equal(fs.existsSync(mapPath), false);
  assert.doesNotThrow(() => assertCompatibleExistingProductionUrlMap('uploadBlogImagesToS3', mapPath));
});

test('assertCompatibleExistingProductionUrlMap does not throw when the existing file has the SAME known source', () => {
  const mapPath = isolatedPath('provenance-same-source');
  fs.mkdirSync(path.dirname(mapPath), { recursive: true });
  fs.writeFileSync(mapPath, JSON.stringify({ source: 'uploadBlogImagesToS3', status: 'verified', rows: [] }));
  try {
    assert.doesNotThrow(() => assertCompatibleExistingProductionUrlMap('uploadBlogImagesToS3', mapPath));
  } finally {
    fs.unlinkSync(mapPath);
  }
});

test('assertCompatibleExistingProductionUrlMap throws, and never touches the file, when the existing source is a DIFFERENT known method', () => {
  const mapPath = isolatedPath('provenance-different-source');
  const original = JSON.stringify({ source: 'seedBlogInlineImages', status: 'verified', rows: [] });
  fs.mkdirSync(path.dirname(mapPath), { recursive: true });
  fs.writeFileSync(mapPath, original);
  try {
    assert.throws(() => assertCompatibleExistingProductionUrlMap('uploadBlogImagesToS3', mapPath), /different method/);
    assert.equal(fs.readFileSync(mapPath, 'utf8'), original, 'the existing file must be byte-for-byte unchanged');
  } finally {
    fs.unlinkSync(mapPath);
  }
});

test('assertCompatibleExistingProductionUrlMap throws, and never touches the file, when the existing source is missing/unknown (legacy or hand-edited)', () => {
  const mapPath = isolatedPath('provenance-unknown-source');
  const original = JSON.stringify({ rows: [] }); // no source field at all -- a legacy, pre-BLOG-MIG-07 shape
  fs.mkdirSync(path.dirname(mapPath), { recursive: true });
  fs.writeFileSync(mapPath, original);
  try {
    assert.throws(() => assertCompatibleExistingProductionUrlMap('uploadBlogImagesToS3', mapPath), /unknown or missing "source"/);
    assert.equal(fs.readFileSync(mapPath, 'utf8'), original);
  } finally {
    fs.unlinkSync(mapPath);
  }
});

test('assertCompatibleExistingProductionUrlMap throws, and never touches the file, when the existing file is not valid JSON', () => {
  const mapPath = isolatedPath('provenance-malformed');
  const original = '{ this is not valid JSON';
  fs.mkdirSync(path.dirname(mapPath), { recursive: true });
  fs.writeFileSync(mapPath, original);
  try {
    assert.throws(() => assertCompatibleExistingProductionUrlMap('uploadBlogImagesToS3', mapPath), /not valid JSON/);
    assert.equal(fs.readFileSync(mapPath, 'utf8'), original);
  } finally {
    fs.unlinkSync(mapPath);
  }
});

// ---------------------------------------------------------------------------
// 4. writeProductionUrlMapAtomic — atomic write-then-rename
// ---------------------------------------------------------------------------

test('writeProductionUrlMapAtomic writes the {source, status, generatedAt, rows} shape and leaves no stray temp file behind', () => {
  const mapPath = isolatedPath('atomic-write-happy');
  const rows = [{ postSlug: 'a', originalUrl: 'https://x.test/1', productionUrl: 'https://good.example/1.png' }];
  try {
    writeProductionUrlMapAtomic(rows, { source: 'uploadBlogImagesToS3', mapPath });
    const written = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
    assert.equal(written.source, 'uploadBlogImagesToS3');
    assert.equal(written.status, 'verified');
    assert.equal(typeof written.generatedAt, 'string');
    assert.deepEqual(written.rows, rows);

    const dirEntries = fs.readdirSync(path.dirname(mapPath));
    const strayTempFiles = dirEntries.filter((name) => name.startsWith(`.${path.basename(mapPath)}.tmp-`));
    assert.deepEqual(strayTempFiles, [], 'no .tmp- file may remain after a successful write');
  } finally {
    fs.unlinkSync(mapPath);
  }
});

test('writeProductionUrlMapAtomic never touches the previous file when the payload itself cannot be serialized', () => {
  const mapPath = isolatedPath('atomic-write-crash-before-rename');
  const originalContent = JSON.stringify({ source: 'uploadBlogImagesToS3', status: 'verified', generatedAt: '2020-01-01T00:00:00.000Z', rows: [] });
  fs.mkdirSync(path.dirname(mapPath), { recursive: true });
  fs.writeFileSync(mapPath, originalContent);
  try {
    // A circular reference makes JSON.stringify throw BEFORE any file write
    // is attempted -- proves the original file survives a failure that
    // happens before the temp-file write, not just after it.
    const circular = {};
    circular.self = circular;
    assert.throws(() => writeProductionUrlMapAtomic([circular], { source: 'uploadBlogImagesToS3', mapPath }));
    assert.equal(fs.readFileSync(mapPath, 'utf8'), originalContent, 'the original file must be completely unaffected by a failed write attempt');

    const dirEntries = fs.readdirSync(path.dirname(mapPath));
    const strayTempFiles = dirEntries.filter((name) => name.startsWith(`.${path.basename(mapPath)}.tmp-`));
    assert.deepEqual(strayTempFiles, [], 'a failure before any file write must never leave a stray temp file either');
  } finally {
    fs.unlinkSync(mapPath);
  }
});
