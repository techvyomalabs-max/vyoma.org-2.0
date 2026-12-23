// Department-wise analytics access, as the dashboard decides it (navigation,
// route access, export and schedule controls). Display decisions only: the
// server enforces the same matrix (Backend analytics.permissionMatrix.test.js).
// The Marketing analytics permissions are PROPOSED (grant set v4); they exist
// here only as test profiles and are not active in any environment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canViewAnalytics, canExportAnalytics, canManageAnalyticsSchedules, coreDepartmentNavFor, departmentNavFor, routeAccess } from './adminAccess.js';

const ANALYTICS = '/admin/departments/marketing/analytics';
const MODULE = `${ANALYTICS}/event-tracking`;

// [label, profile, view, export, schedules]
const MATRIX = [
  ['Super Admin', { roleKey: 'super_admin', permissions: ['*'] }, true, true, true],
  ['Marketing Admin with analytics read, export and schedules', { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage'] }, true, true, true],
  ['Marketing Admin with analytics read and export', { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard', 'analytics:read', 'analytics:export'] }, true, true, false],
  ['Marketing Admin with analytics read only', { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard', 'analytics:read'] }, true, false, false],
  ['Marketing Admin with schedules but no export', { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard', 'analytics:read', 'analytics:schedules:manage'] }, true, false, false],
  ['Marketing Admin, dashboard only (approved cap)', { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard'] }, false, false, false],
  ['Admin', { roleKey: 'admin', permissions: ['content:read', 'content:write', 'settings:read', 'settings:write'] }, false, false, false],
  ['Finance Admin holding analytics permissions', { roleKey: 'finance_admin', department: 'finance', permissions: ['finance:dashboard', 'analytics:read', 'analytics:export', 'analytics:schedules:manage'] }, false, false, false],
  ['HR Admin holding analytics permissions', { roleKey: 'hr_admin', department: 'hr', permissions: ['hr:dashboard', 'analytics:read', 'analytics:export'] }, false, false, false],
  ['Blog Editor holding analytics permissions', { roleKey: 'blog_editor', department: 'blog', permissions: ['blog:dashboard', 'analytics:read', 'analytics:export'] }, false, false, false],
];

for (const [label, profile, view, exportAllowed, schedules] of MATRIX) {
  test(`analytics access matrix (dashboard): ${label}`, () => {
    assert.equal(canViewAnalytics(profile), view, 'view');
    assert.equal(canExportAnalytics(profile), exportAllowed, 'export');
    assert.equal(canManageAnalyticsSchedules(profile), schedules, 'schedules');
    assert.equal(routeAccess(ANALYTICS, profile).allowed, view, 'analytics landing route');
    assert.equal(routeAccess(MODULE, profile).allowed, view, 'analytics module route');
    const nav = [...coreDepartmentNavFor(profile), ...(departmentNavFor(profile) || [])]; // departmentNavFor is for department sessions only
    assert.equal(nav.some((item) => item.href === ANALYTICS), view, 'navigation link');
  });
}
