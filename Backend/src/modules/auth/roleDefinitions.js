// Canonical administrator role definitions (Phase 2 Decision D8: RBAC as
// data). This module is the single source of truth for which roles the
// application provisions; roleProvisioning.js inserts any that are missing
// and never modifies a role record that already exists.
//
// CORE roles are the two launch roles. Their definitions are reproduced
// exactly as originally shipped and must not be changed here: existing
// databases already hold these records, and provisioning never rewrites
// them, so editing a core definition would only create reported drift, not
// change any live permission.
//
// DEPARTMENT roles grant only their own department dashboard permission.
// No existing admin route checks these permissions, so a department
// administrator is denied every existing admin API by default. Module
// permissions (for example donations:read, blog:read/write, media:read and
// the planned media:upload) are intentionally withheld until department-
// level endpoint and data-access restrictions have been implemented and
// verified; each will be added in its own approved implementation phase.

function deepFreezeRole(role) {
  return Object.freeze({ ...role, permissions: Object.freeze([...role.permissions]) });
}

export const CORE_ROLE_DEFINITIONS = Object.freeze(
  [
    { key: 'super_admin', name: 'Super Admin', permissions: ['*'], mfaRequired: true },
    {
      key: 'admin',
      name: 'Admin',
      permissions: [
        'content:read', 'content:write',
        'forms:read', 'forms:write',
        'donations:read', 'donations:write',
        'media:read', 'media:write',
        'redirects:read', 'redirects:write',
        'settings:read', 'settings:write',
        'blog:read', 'blog:write',
      ],
      mfaRequired: false,
    },
  ].map(deepFreezeRole)
);

export const DEPARTMENT_DASHBOARD_PERMISSIONS = Object.freeze({
  finance_admin: 'finance:dashboard',
  marketing_admin: 'marketing:dashboard',
  hr_admin: 'hr:dashboard',
  blog_editor: 'blog:dashboard',
});

export const DEPARTMENT_ROLE_DEFINITIONS = Object.freeze(
  [
    { key: 'finance_admin', name: 'Finance Team Admin' },
    { key: 'marketing_admin', name: 'Marketing Team Admin' },
    { key: 'hr_admin', name: 'HR & Administration' },
    { key: 'blog_editor', name: 'Blog Editor' },
  ].map((role) =>
    deepFreezeRole({ ...role, permissions: [DEPARTMENT_DASHBOARD_PERMISSIONS[role.key]], mfaRequired: false })
  )
);

export const ROLE_DEFINITIONS = Object.freeze([...CORE_ROLE_DEFINITIONS, ...DEPARTMENT_ROLE_DEFINITIONS]);

export const DEPARTMENT_ROLE_KEYS = Object.freeze(DEPARTMENT_ROLE_DEFINITIONS.map((role) => role.key));
