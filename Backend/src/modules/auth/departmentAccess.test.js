// Pure unit coverage for the department permission cap and MFA rules.
// No database connection is used in this file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  effectivePermissions,
  excludedPermissions,
  effectiveMfaRequired,
  isDepartmentRole,
  isMfaEnrolmentPermitted,
} from './departmentAccess.js';
import { CORE_ROLE_DEFINITIONS } from './roleDefinitions.js';

const DEPARTMENT_DASHBOARD = {
  finance_admin: 'finance:dashboard',
  marketing_admin: 'marketing:dashboard',
  hr_admin: 'hr:dashboard',
  blog_editor: 'blog:dashboard',
};

test('only the four department roles are treated as department roles', () => {
  for (const key of Object.keys(DEPARTMENT_DASHBOARD)) assert.equal(isDepartmentRole(key), true, key);
  for (const key of ['super_admin', 'admin', 'no_perms_role', '', undefined, null, 'FINANCE_ADMIN']) {
    assert.equal(isDepartmentRole(key), false, String(key));
  }
});

test('the cap never grants a permission outside the approved definition, including the wildcard', () => {
  for (const [key, approved] of Object.entries(DEPARTMENT_DASHBOARD)) {
    const stored = [approved, '*', 'users:write', 'audit:read', 'donations:read', 'settings:write', 'media:write', 'media:upload', 'blog:write'];
    assert.deepEqual(effectivePermissions(key, stored), [approved], key);
    assert.deepEqual(
      excludedPermissions(key, stored),
      ['*', 'audit:read', 'blog:write', 'donations:read', 'media:upload', 'media:write', 'settings:write', 'users:write'],
      key
    );
  }
});

test('the cap never restores a permission removed from the stored role', () => {
  for (const key of Object.keys(DEPARTMENT_DASHBOARD)) {
    assert.deepEqual(effectivePermissions(key, []), [], key);
    assert.deepEqual(effectivePermissions(key, ['*']), [], key);
    assert.deepEqual(effectivePermissions(key, undefined), [], key);
    assert.deepEqual(effectivePermissions(key, null), [], key);
  }
});

test('the cap de-duplicates and ignores non-array stored values safely', () => {
  assert.deepEqual(effectivePermissions('hr_admin', ['hr:dashboard', 'hr:dashboard']), ['hr:dashboard']);
  assert.deepEqual(effectivePermissions('hr_admin', 'hr:dashboard'), []);
});

test('core and other stored roles pass through the cap unchanged', () => {
  for (const role of CORE_ROLE_DEFINITIONS) {
    const stored = [...role.permissions];
    assert.deepEqual(effectivePermissions(role.key, stored), stored, role.key);
    assert.deepEqual(excludedPermissions(role.key, stored), [], role.key);
  }
  const customised = ['content:read', 'audit:read', 'anything:else'];
  assert.deepEqual(effectivePermissions('admin', customised), customised);
  assert.deepEqual(effectivePermissions('no_perms_role', []), []);
});

test('department roles never require MFA, even if the stored role says so', () => {
  for (const key of Object.keys(DEPARTMENT_DASHBOARD)) {
    assert.equal(effectiveMfaRequired(key, { mfaRequired: true }), false, key);
    assert.equal(effectiveMfaRequired(key, null), false, key);
  }
});

test('core roles keep the stored MFA requirement exactly', () => {
  assert.equal(effectiveMfaRequired('super_admin', { mfaRequired: true }), true);
  assert.equal(effectiveMfaRequired('super_admin', { mfaRequired: false }), false);
  assert.equal(effectiveMfaRequired('admin', { mfaRequired: false }), false);
  assert.equal(effectiveMfaRequired('admin', { mfaRequired: true }), true);
  assert.equal(effectiveMfaRequired('admin', null), false);
});

test('MFA enrolment is refused only for department roles', () => {
  for (const key of Object.keys(DEPARTMENT_DASHBOARD)) assert.equal(isMfaEnrolmentPermitted(key), false, key);
  for (const key of ['super_admin', 'admin', 'no_perms_role']) assert.equal(isMfaEnrolmentPermitted(key), true, key);
});
