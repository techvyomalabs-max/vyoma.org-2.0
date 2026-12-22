// Create Admin form wiring for role selection. Source assertions (the page
// contains JSX, which plain Node cannot load); the role logic itself is
// tested in lib/adminUserRoles.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('renders a required, labelled Role dropdown with a Select Role placeholder and the shared options', () => {
  assert.match(code, /<label htmlFor="new-user-role"[^>]*>\s*Role\s*<\/label>/);
  assert.match(code, /<select\s[\s\S]*?id="new-user-role"[\s\S]*?value=\{newUser\.roleKey\}[\s\S]*?required[\s\S]*?aria-required="true"/);
  assert.match(code, /<option value="" disabled>\s*Select Role\s*<\/option>/);
  assert.match(code, /ASSIGNABLE_ROLE_OPTIONS\.map\(\(option\) => \(\s*<option key=\{option\.value\} value=\{option\.value\}>\s*\{option\.label\}/);
  assert.doesNotMatch(code, /value="super_admin"|'super_admin'/, 'Super Admin is never offered');
});

test('selecting a role updates the form and clears a role error', () => {
  assert.match(code, /setNewUser\(\(s\) => \(\{ \.\.\.s, roleKey \}\)\);\s*setRoleError\(null\);/);
});

test('submission uses the selected role only, never a hardcoded one, and is blocked without a valid role', () => {
  assert.doesNotMatch(code, /roleKey: 'admin'/, 'the hardcoded role is removed');
  assert.match(code, /const \{ body, error: problem \} = createUserRequest\(newUser\);\s*if \(problem\) \{\s*setRoleError\(problem\);\s*return;\s*\}/);
  assert.match(code, /apiFetch\('\/admin\/users', \{ method: 'POST', body \}\)/);
  assert.match(code, /aria-describedby=\{roleError \? 'new-user-role-error' : undefined\}/);
  assert.match(code, /<p id="new-user-role-error" role="alert"/);
});

test('after a successful creation every field, including the role, is reset; failures keep the form and show a toast', () => {
  assert.match(code, /toast\.success\(`\$\{roleLabel\(body\.roleKey\)\} account created\.`\);\s*setNewUser\(\{ \.\.\.EMPTY_NEW_USER \}\);\s*setRoleError\(null\);/);
  assert.match(code, /useState\(\{ \.\.\.EMPTY_NEW_USER \}\)/);
  assert.match(code, /catch \(err\) \{\s*toast\.error\(err\.message\);/);
});

test('the listing shows professional role names', () => {
  assert.match(code, /\{ key: 'roleKey', label: 'Role', render: \(u\) => roleLabel\(u\.roleKey\) \}/);
});

test('search, pagination, enable and disable are unchanged', () => {
  assert.match(code, /qs\.set\('q', query\.trim\(\)\)/);
  assert.match(code, /<Pagination page=\{meta\.page\}/);
  assert.match(code, /apiFetch\(`\/admin\/users\/\$\{target\.id\}\/\$\{type\}`, \{ method: 'PATCH' \}\)/);
});
