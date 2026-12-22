// Structural coverage for the analytics dashboard screens (client components
// with JSX, checked by source assertions as elsewhere in this project; their
// logic lives in lib/analyticsView.js, tested in lib/analyticsView.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const code = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const VIEW = 'components/admin/analytics/AnalyticsModuleView.jsx';
const SCHEDULES = 'components/admin/analytics/AnalyticsSchedules.jsx';
const LANDING = 'app/admin/departments/[department]/analytics/page.js';
const MODULE_PAGE = 'app/admin/departments/[department]/analytics/[module]/page.js';

test('real time refreshes on an interval that is cleaned up, pauses when hidden and never overlaps', () => {
  const view = code(VIEW);
  assert.match(view, /createAutoRefresh\(\{\s*intervalMs: REALTIME_REFRESH_MS,/);
  assert.match(view, /isHidden: \(\) => document\.visibilityState === 'hidden'/);
  assert.match(view, /document\.addEventListener\('visibilitychange', onVisibility\)/);
  assert.match(view, /document\.removeEventListener\('visibilitychange', onVisibility\);\s*controller\.stop\(\);/, 'cleanup on unmount');
  assert.match(view, /if \(!realtime \|\| !autoRefresh/, 'only the real-time screen refreshes automatically, and it can be switched off');
  assert.match(view, /Refresh now/);
  assert.doesNotMatch(view, /setInterval\(/, 'no free-running interval');
  assert.match(view, /const current = \(\) => mounted\.current && id === requestId\.current;/, 'only the latest response is applied');
});

test('every module screen shows loading, error with retry, not-connected, notices and the pending verification message', () => {
  const view = code(VIEW);
  assert.match(view, /<StateBlock loading=\{loading && !data\}>/);
  assert.match(view, /Try again/);
  assert.match(view, /data\.verification\?\.message/);
  assert.match(view, /Pending live verification/);
  assert.match(view, /data\.notices\?\.map/);
  assert.match(view, /data\.unavailable\?\.length > 0/);
  assert.match(view, /UNAVAILABLE_CATEGORIES\[u\.category\]/);
  assert.match(view, /Setting names only; values are never shown/);
  assert.doesNotMatch(view, /Math\.random|mockData|faker|dangerouslySetInnerHTML/);
});

test('custom periods are validated (including future dates) before any request', () => {
  const view = code(VIEW);
  assert.match(view, /analyticsQuery\(\{ \.\.\.filters, today \}\)/);
  assert.match(view, /if \(!problem\) setApplied\(filters\)/);
  assert.match(view, /max=\{today\}/);
});

test('exports: capability-gated, busy state, analytics error wording, server filename', () => {
  const view = code(VIEW);
  assert.match(view, /const canExport = Boolean\(meta\?\.capabilities\?\.export\);/);
  assert.match(view, /\{canExport && \(/);
  assert.match(view, /disabled=\{Boolean\(exporting\) \|\| loading\}/);
  assert.match(view, /setExportError\(analyticsErrorMessage\(err\) \|\| apiErrorMessage\(err\)\)/);
  assert.match(view, /setExportDone\(file\.filename\)/);
});

test('charts and tables have text alternatives; geography never draws a map without ISO codes', () => {
  const view = code(VIEW);
  assert.match(view, /<caption className="sr-only">\{section\.title\}<\/caption>/);
  assert.match(view, /role="img" aria-label=\{`\$\{section\.title\}/);
  assert.match(view, /const groups = countryTileGroups\(section\.items\);/);
  assert.match(view, /the GA4 dimension countryId/);
  assert.match(view, /funnelSummary\(section\.steps\)/);
  assert.match(view, /item\.href\.startsWith\('https:\/\/'\)/, 'only https links are rendered');
  assert.match(view, /rel="noopener noreferrer"/);
});

test('scheduled reports: create, edit and toggle with versions; runs history; delivery banner; server recipients only', () => {
  const s = code(SCHEDULES);
  assert.match(s, /method: 'PATCH', body: \{ \.\.\.changes, version: original\.version \}/);
  assert.match(s, /body: \{ version: schedule\.version \}/);
  assert.match(s, /\/admin\/analytics\/schedules\/\$\{schedule\.id\}\/runs/);
  assert.match(s, /\/admin\/analytics\/schedules\/options/);
  assert.match(s, /!list\.deliveryEnabled/);
  assert.match(s, /Confirm delete/);
  assert.match(s, /err\?\.code === 'SCHEDULE_CONFLICT'/);
  assert.match(s, /disabled=\{atLimit && !form\.recipients\.includes\(r\.id\)\}/);
  assert.doesNotMatch(s, /type="email"|Math\.random|mockData/);
  const view = code(VIEW);
  assert.match(view, /meta\?\.capabilities\?\.schedules && <AnalyticsSchedules modules=\{meta\.modules\} \/>/);
});

test('the landing page reads availability from the server status only, with configuration names for Super Admin', () => {
  const landing = code(LANDING);
  assert.equal((landing.match(/apiFetch\(/g) || []).length, 1);
  assert.match(landing, /moduleAvailability\(ANALYTICS_MODULES, status\?\.modules \? status : null\)/);
  assert.match(landing, /config\.missing/);
  assert.doesNotMatch(landing, /secrets|privateKey|clientEmail/);
  const page = code(MODULE_PAGE);
  assert.doesNotMatch(page, /apiFetch|fetch\(/);
});

test('no analytics screen loads a Google script or stores data in the browser', () => {
  for (const rel of [VIEW, SCHEDULES, LANDING, MODULE_PAGE]) {
    const src = code(rel);
    assert.doesNotMatch(src, /googletagmanager|gtag|localStorage|sessionStorage|console\.(log|debug|info)/, rel);
  }
});
