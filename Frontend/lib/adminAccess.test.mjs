// Department navigation and direct-URL route access, driven only by the
// effective session profile from GET /auth/me. Fixture profiles: the active
// dashboard-only cap, PROPOSED (not active) permission sets, Super Admin and
// Admin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  departmentNavFor,
  coreDepartmentNavFor,
  routeAccess,
  homePathFor,
  hasPermission,
  canDecideApprovals,
  exportsFor,
  roleLabelFor,
  DEPARTMENT_FORM_FILTERS,
  ANALYTICS_MODULES,
  ANALYTICS_MODULE_COUNT,
  canViewAnalytics,
  analyticsModuleByKey,
  canExportAnalytics,
  canManageAnalyticsSchedules,
} from './adminAccess.js';

const ADMIN_PERMS = ['content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write', 'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write'];
const SUPER = { roleKey: 'super_admin', department: null, permissions: ['*'] };
const ADMIN = { roleKey: 'admin', department: null, permissions: ADMIN_PERMS };
// Active cap: dashboard only.
const CAPPED = {
  finance: { roleKey: 'finance_admin', department: 'finance', permissions: ['finance:dashboard'] },
  marketing: { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard'] },
  hr: { roleKey: 'hr_admin', department: 'hr', permissions: ['hr:dashboard'] },
  blog: { roleKey: 'blog_editor', department: 'blog', permissions: ['blog:dashboard'] },
};
// PROPOSED (v3-like) fixture sets -- test-only, never active.
const PROPOSED = {
  finance: { roleKey: 'finance_admin', department: 'finance', permissions: ['finance:dashboard', 'donations:read', 'forms:finance:read', 'forms:finance:update', 'cms:finance:edit', 'cms:finance:publish', 'media:department:read', 'media:department:upload', 'settings:finance:read', 'donations:export', 'forms:finance:export', 'receipts:download', 'cms:change-request', 'settings:finance:change-request'] },
  marketing: { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard', 'forms:marketing:read', 'cms:marketing:edit', 'media:department:read', 'settings:marketing:read', 'settings:marketing:write', 'forms:marketing:export', 'settings:marketing:change-request'] },
  hr: { roleKey: 'hr_admin', department: 'hr', permissions: ['hr:dashboard', 'forms:hr:read', 'cms:hr:edit', 'media:department:read', 'forms:hr:export', 'cms:change-request'] },
  blog: { roleKey: 'blog_editor', department: 'blog', permissions: ['blog:dashboard', 'blog:read', 'blog:write', 'media:department:read', 'media:department:upload', 'media:shared-images:read'] },
};
const hrefs = (items) => items.map((i) => i.href);

test('dashboard-only (active cap) sessions see only their overview; the dashboard permission alone never opens analytics', () => {
  assert.deepEqual(hrefs(departmentNavFor(CAPPED.finance)), ['/admin/departments/finance']);
  assert.deepEqual(hrefs(departmentNavFor(CAPPED.marketing)), ['/admin/departments/marketing']);
  assert.deepEqual(hrefs(departmentNavFor(CAPPED.hr)), ['/admin/departments/hr']);
  assert.deepEqual(hrefs(departmentNavFor(CAPPED.blog)), ['/admin/departments/blog']);
});

test('proposed permission fixtures reveal exactly the screens whose APIs they cover', () => {
  assert.deepEqual(hrefs(departmentNavFor(PROPOSED.finance)), [
    '/admin/departments/finance',
    '/admin/departments/finance/transactions',
    '/admin/departments/finance/schemes',
    '/admin/departments/finance/enquiries',
    '/admin/departments/finance/content',
    '/admin/departments/finance/media',
    '/admin/departments/finance/settings',
    '/admin/departments/finance/approvals',
    '/admin/departments/finance/exports',
  ]);
  assert.ok(hrefs(departmentNavFor(PROPOSED.blog)).includes('/admin/content/blog'), 'Blog uses the existing blog editor');
  assert.ok(!hrefs(departmentNavFor(PROPOSED.hr)).some((h) => h.endsWith('/settings')), 'HR has no settings fields');
});

test('core administrators keep the existing navigation; only Super Admin gains the grouped department section', () => {
  assert.equal(departmentNavFor(SUPER), null);
  assert.equal(departmentNavFor(ADMIN), null);
  assert.deepEqual(hrefs(coreDepartmentNavFor(SUPER)), [
    '/admin/departments/finance',
    '/admin/departments/marketing',
    '/admin/departments/hr',
    '/admin/departments/blog',
    '/admin/departments/marketing/analytics',
    '/admin/approvals',
  ]);
  assert.deepEqual(coreDepartmentNavFor(ADMIN), [], 'Admin gains no department dashboards or approval authority');
  assert.equal(canDecideApprovals(ADMIN), false);
  assert.equal(canDecideApprovals({ roleKey: 'admin', permissions: ['*'] }), false, 'not decided by permissions alone');
  assert.equal(canDecideApprovals({ roleKey: 'super_admin', permissions: [] }), false, 'not decided by role name alone');
});

test('direct URL access: department sessions are confined to their own permitted screens', () => {
  const f = CAPPED.finance;
  assert.deepEqual(routeAccess('/admin/departments/finance', f), { allowed: true });
  for (const path of [
    '/admin/departments/finance/transactions',
    '/admin/departments/finance/transactions/abc',
    '/admin/departments/finance/exports',
    '/admin/departments/marketing',
    '/admin/departments/unknown',
    '/admin/users',
    '/admin/audit-logs',
    '/admin/settings',
    '/admin/forms',
    '/admin/forms/123',
    '/admin/media',
    '/admin/content/home',
    '/admin/donations/transactions',
    '/admin/approvals',
    '/admin/content/blog',
  ]) {
    assert.equal(routeAccess(path, f).allowed, false, path);
  }
  assert.deepEqual(routeAccess('/admin/dashboard', f), { allowed: false, redirect: '/admin/departments/finance' }, 'the generic home redirects');
  assert.deepEqual(routeAccess('/admin', f), { allowed: false, redirect: '/admin/departments/finance' });
  assert.equal(routeAccess('/admin/profile', f).allowed, true, 'profile and logout always available');
  assert.equal(routeAccess('/admin/departments/finance/transactions/abc', PROPOSED.finance).allowed, true);
  assert.equal(routeAccess('/admin/forms/123', PROPOSED.finance).allowed, true, 'reused submission detail screen with the read permission');
  assert.equal(routeAccess('/admin/forms', PROPOSED.finance).allowed, false, 'core forms list is not reused');
  assert.equal(routeAccess('/admin/content/blog/xyz', PROPOSED.blog).allowed, true);
  assert.equal(routeAccess('/admin/content/blog', PROPOSED.finance).allowed, false);
  assert.equal(routeAccess('/admin/departments/finance/transactions', PROPOSED.marketing).allowed, false);
  // A misassigned permission never opens another department: the route's
  // department must be the session's own department.
  const misassigned = { roleKey: 'finance_admin', department: 'finance', permissions: ['finance:dashboard', 'marketing:dashboard', 'forms:marketing:read'] };
  assert.equal(routeAccess('/admin/departments/marketing', misassigned).allowed, false);
  assert.equal(routeAccess('/admin/departments/marketing/enquiries', misassigned).allowed, false);
  assert.ok(!hrefs(departmentNavFor(misassigned)).some((h) => h.includes('/marketing')));
});

test('direct URL access for core administrators: existing routes unchanged; department and approval routes need permission', () => {
  for (const path of ['/admin/dashboard', '/admin/forms', '/admin/content/home', '/admin/donations/transactions', '/admin/settings']) {
    assert.equal(routeAccess(path, ADMIN).allowed, true, path);
    assert.equal(routeAccess(path, SUPER).allowed, true, path);
  }
  // User management is Super Admin only, matching the backend.
  assert.equal(routeAccess('/admin/users', SUPER).allowed, true);
  assert.equal(routeAccess('/admin/users', ADMIN).allowed, false);
  for (const d of ['finance', 'marketing', 'hr', 'blog']) {
    assert.equal(routeAccess(`/admin/departments/${d}`, SUPER).allowed, true, d);
    assert.equal(routeAccess(`/admin/departments/${d}`, ADMIN).allowed, false, d);
    assert.equal(routeAccess(`/admin/departments/${d}/media`, SUPER).allowed, false, 'core admins use their existing record screens');
  }
  assert.equal(routeAccess('/admin/approvals', SUPER).allowed, true);
  assert.equal(routeAccess('/admin/approvals/abc', SUPER).allowed, true);
  assert.equal(routeAccess('/admin/approvals', ADMIN).allowed, false);
  assert.equal(routeAccess('/admin/approvals', CAPPED.finance).allowed, false);
});

test('missing profile denies everything; home paths and labels follow the effective profile', () => {
  assert.equal(routeAccess('/admin/dashboard', null).allowed, false);
  assert.equal(homePathFor(CAPPED.hr), '/admin/departments/hr');
  assert.equal(homePathFor(ADMIN), '/admin/dashboard');
  assert.equal(homePathFor(SUPER), '/admin/dashboard');
  assert.equal(roleLabelFor(CAPPED.hr), 'HR & Administration');
  assert.equal(roleLabelFor(SUPER), 'Super Admin');
  assert.equal(hasPermission(CAPPED.finance, 'donations:read'), false);
  assert.equal(hasPermission({ department: 'finance', roleKey: 'finance_admin' }, 'finance:dashboard'), false, 'no permission inferred from the role name');
});

test('exports appear only with their own export permission and only for the own department', () => {
  assert.deepEqual(exportsFor(CAPPED.finance, 'finance'), []);
  assert.deepEqual(exportsFor(PROPOSED.finance, 'finance').map((e) => e.key), ['donations', 'finance-enquiries']);
  assert.deepEqual(exportsFor(PROPOSED.finance, 'marketing'), []);
  assert.deepEqual(exportsFor(PROPOSED.blog, 'blog'), [], 'Blog has no exports');
  assert.deepEqual(exportsFor(PROPOSED.hr, 'hr').map((e) => e.key), ['career-applications', 'internship-applications', 'volunteer-enquiries']);
});

test('form filter contract: donation-enquiry for Finance; no payment/receipt categories; no CSR for any department', () => {
  assert.ok(DEPARTMENT_FORM_FILTERS.finance.categories.some((c) => c.value === 'donation-enquiry'));
  const all = Object.values(DEPARTMENT_FORM_FILTERS).flatMap((d) => d.categories.map((c) => c.value));
  for (const absent of ['payment-enquiry', 'receipt-enquiry', 'csr-partnership', 'general-inquiry']) assert.ok(!all.includes(absent), absent);
  assert.match(DEPARTMENT_FORM_FILTERS.marketing.formKeys[0].label, /sign-up submissions/);
});

test('analytics: exactly the 15 approved modules, each with a screen and its own route, all not connected until the server is', () => {
  assert.equal(ANALYTICS_MODULE_COUNT, 15);
  assert.deepEqual(ANALYTICS_MODULES.map((m) => m.label), [
    'Website Overview', 'Real-time Analytics', 'Audience Analytics', 'Geographic Analytics', 'Traffic Acquisition',
    'Device & Technology', 'Page Performance', 'Conversion Analytics', 'Donation Funnel', 'Event Tracking',
    'Campaign Analytics', 'SEO & Search Console', 'Content & Blog Analytics', 'User Behaviour & Retention', 'Reports & Export',
  ]);
  assert.ok(ANALYTICS_MODULES.every((m) => m.status === 'not-connected' && m.implemented));
  assert.equal(new Set(ANALYTICS_MODULES.map((m) => m.href)).size, 15);
});

test('analytics access: Super Admin, and Marketing with the proposed analytics:read only; dashboard-only Marketing, Finance, HR, Blog and Admin are refused', () => {
  const area = '/admin/departments/marketing/analytics';
  const moduleRoute = `${area}/donation-funnel`;
  // PROPOSED analytics permissions, test fixture only.
  const marketingReader = { ...CAPPED.marketing, permissions: ['marketing:dashboard', 'analytics:read'] };
  const marketingExporter = { ...CAPPED.marketing, permissions: ['marketing:dashboard', 'analytics:read', 'analytics:export'] };
  assert.equal(canViewAnalytics(CAPPED.marketing), false, 'dashboard-only Marketing (the active cap) has no analytics');
  assert.equal(canViewAnalytics(marketingReader), true);
  assert.equal(canViewAnalytics(SUPER), true);
  const financeWithAnalytics = { ...CAPPED.finance, permissions: ['finance:dashboard', 'analytics:read', 'analytics:export'] };
  for (const p of [CAPPED.finance, CAPPED.hr, CAPPED.blog, PROPOSED.finance, ADMIN, financeWithAnalytics]) assert.equal(canViewAnalytics(p), false);
  assert.equal(canExportAnalytics(marketingReader), false);
  assert.equal(canExportAnalytics(marketingExporter), true);
  assert.equal(canExportAnalytics(SUPER), true);
  assert.equal(canManageAnalyticsSchedules(marketingExporter), false);
  assert.equal(canManageAnalyticsSchedules(SUPER), true);
  assert.equal(canExportAnalytics(financeWithAnalytics), false);
  for (const path of [area, moduleRoute]) {
    assert.equal(routeAccess(path, CAPPED.marketing).allowed, false, path);
    assert.equal(routeAccess(path, marketingReader).allowed, true, path);
    assert.equal(routeAccess(path, SUPER).allowed, true, path);
    assert.equal(routeAccess(path, ADMIN).allowed, false, path);
    assert.equal(routeAccess(path, CAPPED.finance).allowed, false, path);
    assert.equal(routeAccess(path, CAPPED.hr).allowed, false, path);
    assert.equal(routeAccess(path, CAPPED.blog).allowed, false, path);
  }
  assert.equal(routeAccess('/admin/departments/finance/analytics', SUPER).allowed, false, 'analytics lives under Marketing only');
  assert.ok(coreDepartmentNavFor(SUPER).some((i) => i.href === area));
  assert.ok(!coreDepartmentNavFor(ADMIN).some((i) => i.href === area));
  assert.ok(!departmentNavFor(CAPPED.marketing).some((i) => i.href === area));
  assert.ok(departmentNavFor(marketingReader).some((i) => i.href === area));
  for (const p of [CAPPED.finance, CAPPED.hr, CAPPED.blog]) assert.ok(!departmentNavFor(p).some((i) => i.href.includes('analytics')));
  assert.equal(analyticsModuleByKey('donation-funnel').label, 'Donation Funnel');
  assert.equal(analyticsModuleByKey('__proto__'), null);
});
