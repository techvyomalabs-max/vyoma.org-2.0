// User management route access: /admin/users is Super Admin only. Covers
// direct URL access, page refresh (session and profile still loading) and
// session changes (a profile left over from a previous account).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeAccess, gateDecision, canManageUsers } from './adminAccess.js';

const SUPER = { roleKey: 'super_admin', department: null, permissions: ['*'], email: 'super@example.test' };
const ADMIN = { roleKey: 'admin', department: null, permissions: ['content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write', 'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write'], email: 'sub@example.test' };
const DEPARTMENTS = [
  { roleKey: 'finance_admin', department: 'finance', permissions: ['finance:dashboard'] },
  { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard', 'analytics:read'] },
  { roleKey: 'hr_admin', department: 'hr', permissions: ['hr:dashboard'] },
  { roleKey: 'blog_editor', department: 'blog', permissions: ['blog:dashboard', 'blog:read', 'blog:write'] },
];
const UNGATED = ['/admin/login', '/admin/forgot-password', '/admin/reset-password'];
const gate = (over) => gateDecision({ status: 'authenticated', pathname: '/admin/users', profileStatus: 'ready', ungatedPaths: UNGATED, ...over });

test('direct URL access: only a Super Admin may open /admin/users (and anything beneath it)', () => {
  for (const path of ['/admin/users', '/admin/users/', '/admin/users/123']) {
    assert.deepEqual(routeAccess(path, SUPER), { allowed: true }, path);
    assert.deepEqual(routeAccess(path, ADMIN), { allowed: false }, `Sub Admin: ${path}`);
    for (const p of DEPARTMENTS) assert.deepEqual(routeAccess(path, p), { allowed: false }, `${p.roleKey}: ${path}`);
  }
  assert.equal(canManageUsers({ roleKey: 'super_admin', permissions: [] }), false, 'the role alone is not enough without the full permission set');
  assert.equal(canManageUsers({ roleKey: 'admin', permissions: ['*'] }), false, 'a wildcard on another role is not enough');
  assert.equal(canManageUsers(null), false);
});

test('Sub Admin access to every other existing core screen is unchanged', () => {
  for (const path of ['/admin', '/admin/dashboard', '/admin/content', '/admin/forms', '/admin/donations', '/admin/media', '/admin/settings', '/admin/redirects', '/admin/profile', '/admin/usersettings']) {
    assert.deepEqual(routeAccess(path, ADMIN), { allowed: true }, path);
  }
  assert.deepEqual(routeAccess('/admin/approvals', ADMIN), { allowed: false }, 'approvals stay Super Admin only');
});

test('the gate renders nothing of the page until the decision is known; Sub Admin is denied; Super Admin is allowed', () => {
  assert.deepEqual(gate({ profile: ADMIN, user: ADMIN }), { kind: 'denied' });
  assert.deepEqual(gate({ profile: SUPER, user: SUPER }), { kind: 'allowed' });
  for (const p of DEPARTMENTS) assert.deepEqual(gate({ profile: p, user: p }), { kind: 'denied' }, p.roleKey);
});

test('page refresh: while the session or profile is still loading the page is not rendered', () => {
  assert.deepEqual(gate({ status: 'loading', profile: null, profileStatus: 'idle' }), { kind: 'pass' }, 'RequireAdminAuth shows its own loading state');
  assert.deepEqual(gate({ profile: null, profileStatus: 'idle', user: ADMIN }), { kind: 'checking' });
  assert.deepEqual(gate({ profile: null, profileStatus: 'loading', user: ADMIN }), { kind: 'checking' });
  assert.deepEqual(gate({ profile: null, profileStatus: 'ready', user: ADMIN }), { kind: 'checking' }, 'ready without a profile is not a decision');
  assert.deepEqual(gate({ profile: null, profileStatus: 'error', user: ADMIN }), { kind: 'error' });
});

test('session change: a Super Admin profile left over from a previous sign-in never opens the page for a new Sub Admin session', () => {
  assert.deepEqual(gate({ profile: SUPER, user: { email: 'sub@example.test', roleKey: 'admin' } }), { kind: 'checking' });
  assert.deepEqual(gate({ profile: SUPER, user: { email: 'super@example.test', roleKey: 'admin' } }), { kind: 'checking' }, 'role changed for the same account');
  assert.deepEqual(gate({ profile: SUPER, user: { email: 'SUPER@example.test', roleKey: 'super_admin' } }), { kind: 'allowed' }, 'email comparison ignores case');
  assert.deepEqual(gate({ profile: ADMIN, user: { email: 'sub@example.test', roleKey: 'admin' } }), { kind: 'denied' }, 'once the new profile arrives');
  assert.deepEqual(gate({ status: 'unauthenticated', profile: null, profileStatus: 'idle' }), { kind: 'pass' }, 'after sign-out the sign-in redirect takes over');
});

test('sign-in and password pages are never gated', () => {
  for (const pathname of UNGATED) assert.deepEqual(gate({ pathname, profile: ADMIN, user: ADMIN }), { kind: 'pass' });
});
