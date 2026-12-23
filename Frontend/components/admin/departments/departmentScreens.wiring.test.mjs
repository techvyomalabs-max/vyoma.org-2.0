// Structural coverage for the department admin screens. These are client
// components with JSX, so -- as elsewhere in this project (see
// adminShellLayout.test.mjs) -- they are checked by source assertions; their
// logic lives in tested plain modules (lib/adminAccess.js,
// lib/departmentFormat.js, lib/approvalWorkflow.js, lib/useSectionEditor.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
// Code only: comments may legitimately mention what is NOT done.
const code = (rel) => read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const deptDir = 'app/admin/departments/[department]';
const DEPT_PAGES = ['page.js', 'transactions/page.js', 'transactions/[id]/page.js', 'schemes/page.js', 'enquiries/page.js', 'content/page.js', 'media/page.js', 'settings/page.js', 'approvals/page.js', 'exports/page.js', 'analytics/page.js'].map((p) => `${deptDir}/${p}`);
const NEW_FILES = [
  ...DEPT_PAGES,
  'app/admin/approvals/page.js',
  'app/admin/approvals/[id]/page.js',
  'components/admin/RouteAccessGate.jsx',
  'components/admin/departments/DepartmentFrame.jsx',
  'components/admin/departments/MetricBlocks.jsx',
  'components/admin/departments/GenericValueEditor.jsx',
  'components/admin/cms/RevisionSafetyNotices.jsx',
  'lib/adminAccess.js',
  'lib/departmentFormat.js',
  'lib/approvalWorkflow.js',
  'lib/useSectionEditor.js',
];

test('every admin route is wrapped in the route access gate, inside the existing shell', () => {
  const layout = read('app/admin/layout.js');
  assert.match(layout, /<AdminShell>\s*<RouteAccessGate>\{children\}<\/RouteAccessGate>\s*<\/AdminShell>/);
  const gate = read('components/admin/RouteAccessGate.jsx');
  assert.match(gate, /gateDecision\(\{ status, pathname, profile, profileStatus, user, ungatedPaths: UNGATED_PATHS \}\)/);
  assert.match(gate, /UNGATED_PATHS = Object\.freeze\(\['\/admin\/login', '\/admin\/forgot-password', '\/admin\/reset-password'\]\)/, 'sign-in pages (MFA recovery codes) are never unmounted');
  assert.match(gate, /<AccessDenied/);
  assert.match(gate, /Checking your access/);
});

test('the shell keeps the existing navigation for core administrators and adds department navigation from effective permissions', () => {
  const shell = read('components/admin/AdminShell.jsx');
  assert.match(shell, /departmentNavFor\(profile\)/);
  assert.match(shell, /coreDepartmentNavFor\(profile\)/);
  assert.match(shell, /\{ type: 'link', href: '\/admin\/users', label: 'Users', Icon: UsersIcon, roles: \['super_admin'\] \}/, 'existing Users entry unchanged');
  assert.match(shell, /\{ type: 'link', href: '\/admin\/audit-logs', label: 'Audit Logs', Icon: AuditIcon, roles: \['super_admin'\] \}/);
  // relative: positioned so screen-reader-only content stays inside the scroll area (adminShellLayout.test.mjs).
  assert.match(shell, /<main className="relative min-w-0 flex-1 overflow-y-auto bg-sky-tint">\{children\}<\/main>/, 'layout structure unchanged apart from positioning');
});

test('the session profile comes from GET /auth/me and is never persisted in browser storage', () => {
  const ctx = code('lib/AdminAuthContext.jsx');
  assert.match(ctx, /authedFetch\('\/auth\/me', accessTokenRef\.current\)/);
  assert.match(ctx, /DEPARTMENT_ACCESS_INACTIVE/);
  assert.doesNotMatch(ctx, /localStorage|sessionStorage/);
  assert.match(read('app/admin/login/page.js'), /sessionNotice/);
});

test('department screens never offer permanent deletion, refunds, payment-status changes, scheme changes or receipt regeneration; receipt delivery retry only on the Finance transaction screen', () => {
  const RESEND_ALLOWED = `${deptDir}/transactions/[id]/page.js`;
  for (const file of [...DEPT_PAGES, 'components/admin/departments/DepartmentFrame.jsx']) {
    const src = code(file);
    assert.doesNotMatch(src, /method: 'DELETE'/, file);
    assert.doesNotMatch(src, /onDelete=/, file);
    assert.doesNotMatch(src, /refund|\/admin\/donations\/schemes', \{ method/, file);
    if (file !== RESEND_ALLOWED) assert.doesNotMatch(src, /resend-receipt/, file);
    assert.doesNotMatch(src, /method: 'PATCH'/, file);
  }
  // The retry is gated by receipts:resend and an eligible receipt (server re-checks).
  assert.match(code(RESEND_ALLOWED), /hasPermission\(profile, RECEIPT_RESEND_PERMISSION\) && canRetryReceiptDelivery/);
  const library = read('components/admin/media/MediaLibrary.jsx');
  assert.match(library, /\{onDelete && \(/, 'delete control only when the caller allows deletion');
  assert.match(read('app/admin/media/page.js'), /onDelete=\{handleDelete\}|onDelete=/, 'the core media screen keeps deletion');
});

test('FIN-001: the receipt download control requires a stored original and receipts:download; no copy is generated otherwise', () => {
  const detail = read(`${deptDir}/transactions/[id]/page.js`);
  assert.match(detail, /receipt\.copyDownloadable === true && hasPermission\(profile, 'receipts:download'\)/);
  assert.match(detail, /issued before receipts were stored/);
});

test('currencies are never combined in Finance screens', () => {
  for (const file of [`${deptDir}/page.js`, `${deptDir}/transactions/page.js`, `${deptDir}/schemes/page.js`, 'components/admin/departments/MetricBlocks.jsx']) {
    const src = read(file);
    assert.doesNotMatch(src, /reduce\(\(\w+, \w+\) => \w+ \+ \w+\.amount/, `${file} sums amounts`);
  }
  assert.match(read('components/admin/departments/MetricBlocks.jsx'), /formatMoney\(row\.amount, row\.currency\)/);
});

test('approval decisions send the loaded fingerprint once, and lock after an unresolved result', () => {
  const review = read('app/admin/approvals/[id]/page.js');
  assert.match(review, /decisionBody\(request,/);
  assert.match(review, /if \(lock\.current \|\| !request\) return;/);
  assert.match(review, /if \(err\.code === 'APPROVAL_APPLY_UNRESOLVED'\) setUnresolved\(true\);/);
  assert.match(review, /if \(loaded\.status !== 'applying'\) setUnresolved\(false\);/);
});

test('the analytics landing page reads only the server connection status, never figures', () => {
  const analytics = code(`${deptDir}/analytics/page.js`);
  assert.match(analytics, /apiFetch\('\/admin\/analytics\/status'\)/);
  assert.equal((analytics.match(/apiFetch\(/g) || []).length, 1);
  assert.match(analytics, /Google Analytics is not connected/);
});

test('core CMS editors show pending department drafts and conflicts, and restore with the reviewed token', () => {
  for (const file of ['components/admin/cms/ContentEditorShell.jsx', 'components/admin/cms/legal/LegalPageEditor.jsx']) {
    const src = read(file);
    assert.match(src, /<RevisionSafetyNotices/, file);
    assert.match(src, /reviewedToken: pendingDepartmentDrafts\?\.confirmationToken/, file);
    assert.match(src, /restore\(confirmRestore, confirmRestore\.reviewedToken\)/, file);
  }
});

test('new files contain no console logging, browser storage or embedded secrets', () => {
  for (const file of NEW_FILES) {
    const src = code(file);
    assert.doesNotMatch(src, /console\.(log|debug|info)/, file);
    assert.doesNotMatch(src, /localStorage|sessionStorage/, file);
    assert.doesNotMatch(src, /(secret|api[_-]?key)\s*[:=]\s*['"][^'"]+['"]/i, file);
  }
});

test('department CMS editing reuses the existing per-page section editors where they are importable', () => {
  const registry = code('components/admin/departments/sectionFormRegistry.js');
  for (const form of ['HeroSlidesForm', 'PeopleForm', 'CoreTeamsForm', 'EventListForm', 'GalleryAlbumsForm', 'TestimonialsAllForm', 'NewsletterArchiveForm', 'FaqGroupsForm']) {
    assert.match(registry, new RegExp(`import \\{ ${form} \\} from '@/components/admin/cms/`), form);
  }
  const page = code(`${deptDir}/content/page.js`);
  assert.match(page, /sectionFormFor\(type, key\)/);
  assert.match(page, /<Form value=\{editor\.draft\?\.\[key\]\} onChange=\{\(v\) => editor\.setSection\(key, v\)\} \/>/);
  assert.match(page, /missingRequired\(editor\.draft\?\.\[key\]/, 'required fields checked before saving');
  assert.match(page, /if \(!problems\.length\) editor\.save\(\);/);
  assert.match(page, /Unsaved changes/);
  assert.match(page, /Saved draft — not published/);
  assert.match(page, /TYPES_WITH_PUBLIC_TWIN_NOTICE\.includes\(type\)/, 'CMS-006 notice');
  assert.match(page, /Approval-controlled sections \(read-only\)/);
});

test('the generic editor uses the existing image field (media picker) and rich-text editor', () => {
  const editor = code('components/admin/departments/GenericValueEditor.jsx');
  assert.match(editor, /import \{ ImageField \} from '@\/components\/admin\/ui\/ImageField';/);
  assert.match(editor, /import \{ RichTextEditor \} from '@\/components\/admin\/cms\/blog\/RichTextEditor';/);
  assert.match(editor, /onChange=\{\(next\) => onChange\(next\?\.url \?\? ''\)\}/, 'URL strings stay strings');
  assert.match(editor, /aria-invalid/);
});

test('the media picker searches within the authorised list, gates department uploads, and never offers deletion or sharing', () => {
  const picker = code('components/admin/ui/MediaPicker.jsx');
  assert.match(picker, /const canUpload = !profile\?\.department \|\| hasPermission\(profile, 'media:department:upload'\);/);
  assert.match(picker, /\{canUpload && \(/);
  assert.match(picker, /\/admin\/media\?q=\$\{encodeURIComponent\(term\)\}/);
  assert.doesNotMatch(picker, /method: 'DELETE'|\/sharing/);
  const imageField = code('components/admin/ui/ImageField.jsx');
  assert.match(imageField, /const enableBackgroundRemoval = requestedBackgroundRemoval && !profile\?\.department;/, 'departments never start photo processing');
});

test('implemented analytics modules render the analytics API; the others show not-connected and fetch nothing', () => {
  const page = code(`${deptDir}/analytics/[module]/page.js`);
  assert.match(page, /if \(analyticsModule\.implemented\)/);
  assert.match(page, /<AnalyticsModuleView moduleKey=\{analyticsModule\.key\} \/>/);
  assert.match(page, /is not connected/);
  assert.doesNotMatch(page, /apiFetch|fetch\(/, 'the page itself fetches nothing');
  const view = code('components/admin/analytics/AnalyticsModuleView.jsx');
  // The report query, plus refresh=1 only for a manual refresh (refreshQuery in lib/analyticsView.js).
  assert.match(view, /apiFetch\(\`\/admin\/analytics\/modules\/\$\{moduleKey\}\$\{refreshQuery\(query, fresh\)\}\`\)/);
  assert.match(view, /data\?\.state === 'not-connected'/);
  assert.match(view, /No analytics figures are shown/);
  assert.doesNotMatch(view, /Math\.random|mock|fixture/i, 'no fabricated figures in production code');
});

test('analytics exports, schedules and tracking: server endpoints only, no invented data, no free-text recipients, no Google script', () => {
  const view = code('components/admin/analytics/AnalyticsModuleView.jsx');
  assert.match(view, /apiFetchBlob\(exportPath\(moduleKey, query, format\)\)/, 'exports download exactly the report query');
  assert.match(view, /meta\?\.capabilities\?\.export/, 'export controls follow the server capability');
  assert.doesNotMatch(view, /Math\.random|mockData|faker/);
  const schedules = code('components/admin/analytics/AnalyticsSchedules.jsx');
  assert.doesNotMatch(schedules, /type="email"/, 'recipients are chosen from server-offered administrators, never typed');
  assert.match(schedules, /\/admin\/analytics\/schedules\/options/);
  assert.match(schedules, /body: \{ version: schedule\.version \}/, 'enable, disable and delete are version-checked');
  assert.doesNotMatch(schedules, /Math\.random|mockData/);
  const tracking = code('lib/analyticsTracking.js');
  assert.doesNotMatch(tracking, /googletagmanager|gtag\/js|createElement\(['"]script|fetch\(|XMLHttpRequest|sendBeacon/, 'the tracking layer never loads Google scripts or makes requests');
  for (const rel of ['app/layout.js', 'app/(public)/layout.js']) {
    if (fs.existsSync(path.join(root, rel))) assert.doesNotMatch(read(rel), /analyticsTracking|googletagmanager|gtag/, `${rel}: no tracking wired into the public site`);
  }
});
