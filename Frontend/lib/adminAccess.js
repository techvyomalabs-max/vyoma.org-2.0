// Department-aware navigation and route access for the admin portal.
//
// Inputs are ONLY the effective session data returned by GET /auth/me
// ({ roleKey, department, permissions }). Nothing here grants anything: every
// API authorises on the server, and these checks only decide what is SHOWN
// (menu entries, screens) so a user is not offered something that would 403.
// No permission is ever inferred from a role name -- with the single
// exception of approval decisions, which the backend itself restricts to the
// super_admin role, and which therefore require that role AND the '*'
// wildcard here.
//
// Existing core-administrator (Super Admin / Admin) routes and navigation
// are unchanged: route rules below apply to department roles, to the new
// department dashboard routes, and to the new approval management route.

export const DEPARTMENTS = Object.freeze({
  finance: Object.freeze({ key: 'finance', label: 'Finance', title: 'Finance Team' }),
  marketing: Object.freeze({ key: 'marketing', label: 'Marketing', title: 'Marketing Team' }),
  hr: Object.freeze({ key: 'hr', label: 'HR & Administration', title: 'HR & Administration' }),
  blog: Object.freeze({ key: 'blog', label: 'Blog', title: 'Blog Editor' }),
});

export function isDepartmentKey(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DEPARTMENTS, value);
}

export function permissionsOf(profile) {
  return Array.isArray(profile?.permissions) ? profile.permissions : [];
}

export function hasPermission(profile, permission) {
  const held = permissionsOf(profile);
  return held.includes('*') || held.includes(permission);
}

export function hasAnyPermission(profile, permissions) {
  return permissions.some((permission) => hasPermission(profile, permission));
}

export function isDepartmentProfile(profile) {
  return isDepartmentKey(profile?.department);
}

// Approval decisions: backend-restricted to the super_admin role.
export function canDecideApprovals(profile) {
  return profile?.roleKey === 'super_admin' && permissionsOf(profile).includes('*');
}

// User management (list, search, create, enable, disable): the backend
// restricts every /admin/users endpoint to the super_admin role.
export function canManageUsers(profile) {
  return profile?.roleKey === 'super_admin' && permissionsOf(profile).includes('*');
}

const base = (department) => `/admin/departments/${department}`;

// Department screens, each shown only when the session holds ANY of the
// listed effective permissions. Dashboard-only sessions (the active cap)
// see the overview (and, for Marketing, the not-connected analytics area).
export const DEPARTMENT_SCREENS = Object.freeze({
  finance: Object.freeze([
    { key: 'overview', label: 'Overview', path: '', permissions: ['finance:dashboard'] },
    { key: 'transactions', label: 'Transactions', path: '/transactions', permissions: ['donations:read'] },
    { key: 'schemes', label: 'Donation schemes', path: '/schemes', permissions: ['donations:read'] },
    { key: 'enquiries', label: 'Finance enquiries', path: '/enquiries', permissions: ['forms:finance:read'] },
    { key: 'content', label: 'Website content', path: '/content', permissions: ['cms:finance:edit'] },
    { key: 'media', label: 'Media library', path: '/media', permissions: ['media:department:read'] },
    { key: 'settings', label: 'Finance settings', path: '/settings', permissions: ['settings:finance:read'] },
    { key: 'approvals', label: 'Change requests', path: '/approvals', permissions: ['cms:change-request', 'settings:finance:change-request'] },
    { key: 'exports', label: 'Exports', path: '/exports', permissions: ['donations:export', 'forms:finance:export'] },
    { key: 'reports', label: 'Financial reports', path: '/reports', permissions: ['finance-reports:read', 'finance-reports:export'] },
  ]),
  marketing: Object.freeze([
    { key: 'overview', label: 'Overview', path: '', permissions: ['marketing:dashboard'] },
    { key: 'enquiries', label: 'Enquiries & sign-ups', path: '/enquiries', permissions: ['forms:marketing:read'] },
    { key: 'subscribers', label: 'Newsletter subscribers', path: '/subscribers', permissions: ['newsletter-subscribers:read', 'newsletter-subscribers:export'] },
    { key: 'content', label: 'Website content', path: '/content', permissions: ['cms:marketing:edit'] },
    { key: 'media', label: 'Media library', path: '/media', permissions: ['media:department:read'] },
    { key: 'settings', label: 'Social links', path: '/settings', permissions: ['settings:marketing:read'] },
    { key: 'approvals', label: 'Change requests', path: '/approvals', permissions: ['settings:marketing:change-request'] },
    { key: 'exports', label: 'Exports', path: '/exports', permissions: ['forms:marketing:export'] },
    { key: 'analytics', label: 'Website analytics', path: '/analytics', permissions: ['analytics:read'] },
  ]),
  hr: Object.freeze([
    { key: 'overview', label: 'Overview', path: '', permissions: ['hr:dashboard'] },
    { key: 'enquiries', label: 'Applications & enquiries', path: '/enquiries', permissions: ['forms:hr:read'] },
    { key: 'content', label: 'Website content', path: '/content', permissions: ['cms:hr:edit'] },
    { key: 'media', label: 'Media library', path: '/media', permissions: ['media:department:read'] },
    { key: 'approvals', label: 'Change requests', path: '/approvals', permissions: ['cms:change-request'] },
    { key: 'exports', label: 'Exports', path: '/exports', permissions: ['forms:hr:export'] },
  ]),
  blog: Object.freeze([
    { key: 'overview', label: 'Overview', path: '', permissions: ['blog:dashboard'] },
    { key: 'posts', label: 'Blog posts', href: '/admin/content/blog', permissions: ['blog:read'] },
    { key: 'media', label: 'Media library', path: '/media', permissions: ['media:department:read'] },
  ]),
});

// Change-request permission per department and kind of approval-controlled
// item (mirrors the backend approval targets: settings fields use the
// department's settings change-request permission, CMS sections use
// cms:change-request; Marketing has no CMS approval target and the Blog
// Editor has no approval targets at all).
export const CHANGE_REQUEST_PERMISSIONS = Object.freeze({
  settings: Object.freeze({ finance: 'settings:finance:change-request', marketing: 'settings:marketing:change-request' }),
  cms: Object.freeze({ finance: 'cms:change-request', hr: 'cms:change-request' }),
});

export const CHANGE_REQUEST_UNAVAILABLE_MESSAGE = Object.freeze({
  settings: 'Changes to this field need Super Admin approval; your role cannot submit requests yet.',
  cms: 'These sections change only through a change request approved by a Super Admin; your role cannot submit requests yet.',
});

// Display hint only (the server authorises every change request): the
// department approvals link, or null when the session lacks the effective
// change-request permission for this kind of item or could not open the
// approvals screen anyway. A null result means: show read-only guidance
// (CHANGE_REQUEST_UNAVAILABLE_MESSAGE), never a link that would be refused.
export function changeRequestHref(profile, department, kind) {
  if (!isDepartmentKey(department)) return null;
  const permission = CHANGE_REQUEST_PERMISSIONS[kind]?.[department];
  if (!permission || !hasPermission(profile, permission)) return null;
  const href = `${base(department)}/approvals`;
  return routeAccess(href, profile).allowed ? href : null;
}

export function screenHref(department, screen) {
  return screen.href || `${base(department)}${screen.path}`;
}

export function visibleDepartmentScreens(profile, department) {
  const screens = DEPARTMENT_SCREENS[department] || [];
  return screens.filter((screen) => hasAnyPermission(profile, screen.permissions));
}

// Navigation for a department session (null for core administrators, who
// keep the existing navigation unchanged).
export function departmentNavFor(profile) {
  if (!isDepartmentProfile(profile)) return null;
  const { department } = profile;
  return visibleDepartmentScreens(profile, department).map((screen) => ({ key: screen.key, label: screen.label, href: screenHref(department, screen) }));
}

// Additional grouped navigation for core administrators: department
// dashboards they may open, and approval management for reviewers. Admin
// (no department dashboard permissions) receives nothing.
export function coreDepartmentNavFor(profile) {
  if (isDepartmentProfile(profile)) return [];
  const items = Object.values(DEPARTMENTS)
    .filter((d) => hasPermission(profile, `${d.key}:dashboard`))
    .map((d) => ({ key: `dept-${d.key}`, label: `${d.label} dashboard`, href: base(d.key) }));
  if (canViewAnalytics(profile)) items.push({ key: 'analytics', label: 'Website analytics', href: '/admin/departments/marketing/analytics' });
  if (canDecideApprovals(profile)) items.push({ key: 'approvals', label: 'Approval requests', href: '/admin/approvals' });
  return items;
}

export function homePathFor(profile) {
  return isDepartmentProfile(profile) ? base(profile.department) : '/admin/dashboard';
}

const ALWAYS_ALLOWED = ['/admin/profile'];

function matches(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

// Decides whether the current route may be shown for this session.
// Returns { allowed: true } or { allowed: false, redirect?: string }.
export function routeAccess(pathname, profile) {
  if (!pathname || !profile) return { allowed: false };
  if (ALWAYS_ALLOWED.some((p) => matches(pathname, p))) return { allowed: true };

  const deptMatch = /^\/admin\/departments\/([^/]+)(\/[^/]+)?/.exec(pathname);
  if (deptMatch) {
    const [, department, sub = ''] = deptMatch;
    if (!isDepartmentKey(department)) return { allowed: false };
    if (isDepartmentProfile(profile)) {
      if (profile.department !== department) return { allowed: false };
      const screen = (DEPARTMENT_SCREENS[department] || []).find((s) => !s.href && s.path === sub);
      return screen && hasAnyPermission(profile, screen.permissions) ? { allowed: true } : { allowed: false };
    }
    // Core administrators: department OVERVIEW dashboards only (their
    // record-level work stays in the existing core screens), plus the
    // analytics area for sessions allowed to view analytics (Super Admin).
    if (department === 'marketing' && sub === '/analytics') return canViewAnalytics(profile) ? { allowed: true } : { allowed: false };
    return sub === '' && hasPermission(profile, `${department}:dashboard`) ? { allowed: true } : { allowed: false };
  }

  if (matches(pathname, '/admin/approvals')) return canDecideApprovals(profile) ? { allowed: true } : { allowed: false };
  if (matches(pathname, '/admin/users')) return canManageUsers(profile) ? { allowed: true } : { allowed: false };

  if (!isDepartmentProfile(profile)) return { allowed: true }; // existing core routes: unchanged

  // Department sessions: the generic admin home sends them to their own
  // dashboard; reused core screens are allowed only with the permission the
  // backend checks for them; everything else is refused.
  if (pathname === '/admin' || matches(pathname, '/admin/dashboard')) return { allowed: false, redirect: homePathFor(profile) };
  const { department } = profile;
  if (/^\/admin\/forms\/[^/]+$/.test(pathname) && hasPermission(profile, `forms:${department}:read`)) return { allowed: true };
  if (department === 'blog' && matches(pathname, '/admin/content/blog') && hasPermission(profile, 'blog:read')) return { allowed: true };
  return { allowed: false };
}

// What the route gate (components/admin/RouteAccessGate.jsx) shows:
//   'pass'     not signed in, or a sign-in/password page: render as before
//   'error'    the access profile could not be loaded
//   'checking' the profile is loading, or still belongs to a previous account
//              (after a sign-in as someone else): render NOTHING of the page,
//              so the page makes no API request with the wrong expectations
//   'redirect' / 'denied' / 'allowed' from routeAccess()
export function gateDecision({ status, pathname, profile, profileStatus, user, ungatedPaths = [] }) {
  if (status !== 'authenticated' || ungatedPaths.includes(pathname)) return { kind: 'pass' };
  if (profileStatus === 'error') return { kind: 'error' };
  if (profileStatus !== 'ready' || !profile) return { kind: 'checking' };
  const same = (a, b) => !a || !b || String(a).toLowerCase() === String(b).toLowerCase();
  if (user && (!same(user.email, profile.email) || !same(user.roleKey, profile.roleKey))) return { kind: 'checking' };
  const decision = routeAccess(pathname, profile);
  if (decision.redirect) return { kind: 'redirect', redirect: decision.redirect };
  return { kind: decision.allowed ? 'allowed' : 'denied' };
}

// Human-readable role label for the session header.
export function roleLabelFor(profile) {
  if (isDepartmentProfile(profile)) return DEPARTMENTS[profile.department].title;
  if (profile?.roleKey === 'super_admin') return 'Super Admin';
  if (profile?.roleKey === 'admin') return 'Admin';
  return profile?.roleKey || '';
}

// Form filter contract per department (mirrors the backend FORM_SCOPES;
// the server applies the scope regardless of what is sent). Payment and
// receipt enquiry categories are not offered: they do not exist yet and
// await a management decision. CSR ownership is pending (core only).
export const DEPARTMENT_FORM_FILTERS = Object.freeze({
  finance: Object.freeze({
    categories: Object.freeze([
      { value: 'corpus-fund', label: 'Corpus fund' },
      { value: 'donation-enquiry', label: 'Donation enquiry' },
    ]),
    formKeys: Object.freeze([]),
  }),
  marketing: Object.freeze({
    categories: Object.freeze([
      { value: 'press-media', label: 'Press & media' },
      { value: 'testimonial-submission', label: 'Testimonial submission' },
      { value: 'institutional-partnership', label: 'Institutional partnership' },
    ]),
    formKeys: Object.freeze([{ value: 'newsletter', label: 'Newsletter sign-up submissions' }]),
  }),
  hr: Object.freeze({
    categories: Object.freeze([
      { value: 'careers', label: 'Career applications' },
      { value: 'internships', label: 'Internship applications' },
      { value: 'volunteering', label: 'Volunteer enquiries' },
    ]),
    formKeys: Object.freeze([]),
  }),
  blog: Object.freeze({ categories: Object.freeze([]), formKeys: Object.freeze([]) }),
});

// Scoped CSV exports per department, each shown only with its own export
// permission (all currently PROPOSED, not active for any role).
export const DEPARTMENT_EXPORTS = Object.freeze({
  finance: Object.freeze([
    { key: 'donations', label: 'Donation transactions', path: '/admin/exports/donations', permission: 'donations:export' },
    { key: 'finance-enquiries', label: 'Finance enquiries', path: '/admin/exports/forms/finance-enquiries', permission: 'forms:finance:export' },
  ]),
  marketing: Object.freeze([
    { key: 'marketing-enquiries', label: 'Marketing enquiries', path: '/admin/exports/forms/marketing-enquiries', permission: 'forms:marketing:export' },
    { key: 'newsletter-signups', label: 'Newsletter sign-up submissions', path: '/admin/exports/forms/newsletter-signups', permission: 'forms:marketing:export' },
  ]),
  hr: Object.freeze([
    { key: 'career-applications', label: 'Career applications', path: '/admin/exports/forms/career-applications', permission: 'forms:hr:export' },
    { key: 'internship-applications', label: 'Internship applications', path: '/admin/exports/forms/internship-applications', permission: 'forms:hr:export' },
    { key: 'volunteer-enquiries', label: 'Volunteer enquiries', path: '/admin/exports/forms/volunteer-enquiries', permission: 'forms:hr:export' },
  ]),
  blog: Object.freeze([]),
});

export function exportsFor(profile, department) {
  if (profile?.department !== department) return [];
  return (DEPARTMENT_EXPORTS[department] || []).filter((e) => hasPermission(profile, e.permission));
}

// The 15 approved website-analytics modules (frozen requirement, names as
// finalised in the original requirements). Every module has a screen backed
// by the analytics API; each shows "not connected" (and no figures) until
// the server's Google connection is approved and configured.
export const ANALYTICS_MODULE_COUNT = 15;
export const ANALYTICS_IMPLEMENTED = Object.freeze([
  'website-overview', 'real-time', 'audience', 'geographic', 'traffic-acquisition',
  'device-technology', 'page-performance', 'conversion', 'donation-funnel', 'event-tracking',
  'campaign', 'seo-search-console', 'content-blog', 'user-behaviour-retention', 'reports-export',
]);
export const ANALYTICS_MODULES = Object.freeze(
  [
    ['website-overview', 'Website Overview'],
    ['real-time', 'Real-time Analytics'],
    ['audience', 'Audience Analytics'],
    ['geographic', 'Geographic Analytics'],
    ['traffic-acquisition', 'Traffic Acquisition'],
    ['device-technology', 'Device & Technology'],
    ['page-performance', 'Page Performance'],
    ['conversion', 'Conversion Analytics'],
    ['donation-funnel', 'Donation Funnel'],
    ['event-tracking', 'Event Tracking'],
    ['campaign', 'Campaign Analytics'],
    ['seo-search-console', 'SEO & Search Console'],
    ['content-blog', 'Content & Blog Analytics'],
    ['user-behaviour-retention', 'User Behaviour & Retention'],
    ['reports-export', 'Reports & Export'],
  ].map(([key, label]) =>
    Object.freeze({ key, label, implemented: ANALYTICS_IMPLEMENTED.includes(key), status: 'not-connected', href: `/admin/departments/marketing/analytics/${key}` })
  )
);

export function analyticsModuleByKey(key) {
  return ANALYTICS_MODULES.find((m) => m.key === key) || null;
}

// The analytics area: Super Admin, and a Marketing session holding
// analytics:read (a PROPOSED permission: the approved permission cap does not
// include it, so production Marketing sessions do not see analytics yet).
// The dashboard permission alone never opens analytics. Other departments
// and Admin have no analytics access. The server enforces the same rules.
export function canViewAnalytics(profile) {
  if (isDepartmentProfile(profile)) return profile.department === 'marketing' && hasPermission(profile, 'analytics:read');
  return permissionsOf(profile).includes('*');
}

// Display hints only (the server checks every export and schedule request).
export function canExportAnalytics(profile) {
  return canViewAnalytics(profile) && (permissionsOf(profile).includes('*') || hasPermission(profile, 'analytics:export'));
}
// A scheduled report delivers an export, so managing schedules also needs
// the export permission.
export function canManageAnalyticsSchedules(profile) {
  return canExportAnalytics(profile) && (permissionsOf(profile).includes('*') || hasPermission(profile, 'analytics:schedules:manage'));
}
