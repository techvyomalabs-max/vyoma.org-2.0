// Role choices for the Create Admin form (Super Admin user management).
// The server decides what may be assigned (Backend
// src/modules/auth/assignableRoles.js); this list mirrors it for display and
// an immediate message, and a test keeps the two identical. Super Admin is
// never offered: those accounts are not created through routine management.

export const ASSIGNABLE_ROLE_OPTIONS = Object.freeze([
  Object.freeze({ value: 'admin', label: 'Sub Admin' }),
  Object.freeze({ value: 'finance_admin', label: 'Finance Admin' }),
  Object.freeze({ value: 'marketing_admin', label: 'Marketing Admin' }),
  Object.freeze({ value: 'hr_admin', label: 'HR & Administration' }),
  Object.freeze({ value: 'blog_editor', label: 'Blog Editor' }),
]);

const ROLE_LABELS = Object.freeze({
  super_admin: 'Super Admin',
  ...Object.fromEntries(ASSIGNABLE_ROLE_OPTIONS.map((o) => [o.value, o.label])),
});

// Professional name for any stored role key; an unrecognised key is shown in
// a readable form rather than hidden.
export function roleLabel(roleKey) {
  if (typeof roleKey !== 'string' || !roleKey) return 'Unknown role';
  if (Object.prototype.hasOwnProperty.call(ROLE_LABELS, roleKey)) return ROLE_LABELS[roleKey];
  return roleKey.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function isAssignableRole(roleKey) {
  return ASSIGNABLE_ROLE_OPTIONS.some((o) => o.value === roleKey);
}

export const EMPTY_NEW_USER = Object.freeze({ name: '', email: '', password: '', roleKey: '' });

// The creation request body, or an error when no valid role is selected.
// Only these four fields are ever sent.
export function createUserRequest(form) {
  if (!isAssignableRole(form?.roleKey)) return { error: 'Select a role for the new account.' };
  return { body: { name: form.name, email: form.email, password: form.password, roleKey: form.roleKey } };
}
