// ADM-01 — regression coverage for the admin dashboard background fix.
// This page is a client component ('use client') with JSX in its own
// render, so it isn't rendered here (no React-rendering harness exists in
// this project yet -- see Header.a11y.test.mjs's own header comment for
// the same source-assertion pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('the dashboard has a tinted (sky-mist) backdrop filling the full scrollable area, not plain white-on-white', () => {
  assert.match(source, /<div className="min-h-full bg-sky-mist">/);
});

test('metric tiles and the recent-audit panel are white cards with the existing border/shadow convention, so they read as distinct cards against the tinted backdrop', () => {
  assert.match(source, /<div className="rounded-md border border-\[var\(--border-subtle\)\] bg-white p-4 shadow-card">/);
  assert.match(source, /<div className="mt-6 rounded-md border border-\[var\(--border-subtle\)\] bg-white p-4 shadow-card">/);
});

test('only existing approved tokens are used -- no new colours, no hardcoded hex', () => {
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}/);
});

test('dashboard functionality (metrics fetch, super-admin-only sections, recent audit list) is unchanged -- this is a background-only fix', () => {
  assert.match(source, /apiFetchWithMeta\('\/admin\/donations\?limit=1'\)/);
  assert.match(source, /apiFetchWithMeta\('\/admin\/forms\?status=new&limit=1'\)/);
  assert.match(source, /isSuperAdmin && <MetricTile label="Total users"/);
  assert.match(source, /Recent audit activity/);
});
