// Create Admin role selection: options, labels, request building and the
// match with the server's assignable roles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASSIGNABLE_ROLE_OPTIONS, EMPTY_NEW_USER, createUserRequest, isAssignableRole, roleLabel } from './adminUserRoles.js';
import { ASSIGNABLE_ROLE_KEYS } from '../../Backend/src/modules/auth/assignableRoles.js';

test('the dropdown offers exactly the five assignable roles with professional names, never Super Admin', () => {
  assert.deepEqual(
    ASSIGNABLE_ROLE_OPTIONS.map((o) => [o.value, o.label]),
    [
      ['admin', 'Sub Admin'],
      ['finance_admin', 'Finance Admin'],
      ['marketing_admin', 'Marketing Admin'],
      ['hr_admin', 'HR & Administration'],
      ['blog_editor', 'Blog Editor'],
    ]
  );
  assert.ok(!ASSIGNABLE_ROLE_OPTIONS.some((o) => o.value === 'super_admin'));
});

test('the frontend options match the server assignable roles one for one', () => {
  assert.deepEqual(ASSIGNABLE_ROLE_OPTIONS.map((o) => o.value), [...ASSIGNABLE_ROLE_KEYS]);
});

test('the listing shows professional role names for every role, including Super Admin and unknown keys', () => {
  assert.equal(roleLabel('super_admin'), 'Super Admin');
  assert.equal(roleLabel('admin'), 'Sub Admin');
  assert.equal(roleLabel('hr_admin'), 'HR & Administration');
  assert.equal(roleLabel('blog_editor'), 'Blog Editor');
  assert.equal(roleLabel('some_future_role'), 'Some Future Role');
  assert.equal(roleLabel(''), 'Unknown role');
  assert.equal(roleLabel(undefined), 'Unknown role');
  assert.equal(roleLabel('__proto__'), '  Proto  ', 'no prototype lookup');
});

test('submission is blocked without a valid role; the request carries only the four fields', () => {
  const form = { name: 'Asha', email: 'asha@example.test', password: 'LongEnough123!' };
  assert.match(createUserRequest({ ...form, roleKey: '' }).error, /Select a role/);
  assert.match(createUserRequest({ ...form, roleKey: 'super_admin' }).error, /Select a role/);
  assert.match(createUserRequest({ ...form, roleKey: 'owner' }).error, /Select a role/);
  assert.match(createUserRequest(undefined).error, /Select a role/);
  const ok = createUserRequest({ ...form, roleKey: 'finance_admin', permissions: ['*'], mfaEnabled: true });
  assert.deepEqual(ok, { body: { ...form, roleKey: 'finance_admin' } }, 'nothing else is ever sent');
  assert.equal(isAssignableRole('admin'), true);
});

test('the empty form, used for the initial state and after creation, clears every field including the role', () => {
  assert.deepEqual({ ...EMPTY_NEW_USER }, { name: '', email: '', password: '', roleKey: '' });
  assert.ok(Object.isFrozen(EMPTY_NEW_USER));
});
