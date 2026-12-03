// UI-05 — sitewide regression guard for the shared public-page section
// spacing convention. Establishes a single standard main-section vertical
// padding (py-12 / pb-12, down from the previous py-14/py-16/pb-14/pb-16
// mix) and asserts it stuck everywhere it was applied: PageHero.jsx (the
// shared hero band reused by ~25 public routes), HeroCarousel.jsx, the
// homepage's own sections, and every other public page/section-component
// file that previously used the old values. No React-rendering harness
// exists in this project (see Header.a11y.test.mjs's own header comment
// for the same source-assertion pattern); this scans real source files on
// disk rather than rendering them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const frontendRoot = path.join(repoRoot, 'Frontend');

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue;
      walk(full, results);
    } else if (/\.(js|jsx)$/.test(entry.name) && !/\.test\.(mjs|js)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const publicPageFiles = walk(path.join(frontendRoot, 'app', '(public)'));
const sectionComponentFiles = walk(path.join(frontendRoot, 'components', 'sections'));
const allFiles = [...publicPageFiles, ...sectionComponentFiles];

test('no public page or section component still uses the old oversized section padding (py-14/py-16/pb-14/pb-16)', () => {
  const offenders = [];
  for (const file of allFiles) {
    const src = fs.readFileSync(file, 'utf8');
    if (/\bpy-14\b|\bpy-16\b|\bpb-14\b|\bpb-16\b/.test(src)) {
      offenders.push(path.relative(frontendRoot, file));
    }
  }
  assert.deepEqual(offenders, []);
});

test('the shared PageHero band (reused across ~25 public routes) uses the new standard py-12', () => {
  const source = fs.readFileSync(path.join(frontendRoot, 'components', 'sections', 'PageHero.jsx'), 'utf8');
  assert.match(source, /bg-vyoma-blue px-8 py-12 text-center/);
});

test('this spacing scan is actually scoped to the public site -- app/admin is a disjoint directory and was never a candidate file for it', () => {
  assert.ok(allFiles.every((f) => !f.includes(`${path.sep}app${path.sep}admin${path.sep}`)));
  assert.ok(allFiles.length > 30, 'sanity: the scan actually covered a substantial number of public files');
});
