import { departmentOf } from '../auth/departmentScopes.js';

// Who may use website analytics, and for what. Checked on every analytics
// endpoint before configuration, cache or any upstream call, and again for
// every scheduled-report recipient.
//
//   Super Admin ('*')            read, export, schedules, configuration
//   Marketing + analytics:read   read; export with analytics:export; schedules
//                                with analytics:schedules:manage
//   everyone else                no access (Admin, Finance, HR, Blog Editor, and
//                                a Marketing session with only marketing:dashboard)
//
// marketing:dashboard alone never opens analytics. The analytics permissions
// are proposed only (departmentPermissionGrants.js): the approved cap is
// dashboard-only, so no production Marketing session carries them yet.
// Configuration details are Super Admin only (analytics:configure is not
// grantable to any department role).
export function analyticsAccessFor(user) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  if (user?.roleKey === 'super_admin' && permissions.includes('*')) {
    return { kind: 'admin', read: true, export: true, schedules: true, configure: true };
  }
  if (departmentOf(user?.roleKey) === 'marketing' && permissions.includes('analytics:read')) {
    return {
      kind: 'viewer',
      read: true,
      export: permissions.includes('analytics:export'),
      schedules: permissions.includes('analytics:schedules:manage'),
      configure: false,
    };
  }
  return null;
}
