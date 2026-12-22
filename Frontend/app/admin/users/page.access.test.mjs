// Users page access: the screen (list, search, Create Admin form and every
// /admin/users request) mounts only for a confirmed Super Admin profile.
// Source assertions (the page contains JSX, which plain Node cannot load);
// the access rules themselves are tested in lib/adminAccess.usersRoute.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('the page reuses the shared access rule and access-denied component', () => {
  assert.match(code, /import \{ canManageUsers, homePathFor \} from '@\/lib\/adminAccess';/);
  assert.match(code, /import \{ AccessDenied \} from '@\/components\/admin\/RouteAccessGate';/);
});

test('UsersContent (and so every user management request) mounts only after the profile confirms Super Admin', () => {
  const access = code.slice(code.indexOf('function UsersAccess()'), code.indexOf('export default function UsersPage()'));
  assert.match(access, /if \(profileStatus !== 'ready' \|\| !profile\) \{[\s\S]*?Checking your access/);
  assert.match(access, /if \(!canManageUsers\(profile\)\) return <AccessDenied homeHref=\{homePathFor\(profile\)\} \/>;/);
  assert.match(access, /return <UsersContent \/>;/);
  const order = ['profileStatus !== \'ready\'', '!canManageUsers(profile)', '<UsersContent />'].map((s) => access.indexOf(s));
  assert.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2], 'checks run before the content mounts');
  assert.match(code, /export default function UsersPage\(\) \{\s*return \(\s*<RequireAdminAuth>\s*<UsersAccess \/>\s*<\/RequireAdminAuth>/);
});

test('every /admin/users request lives inside UsersContent only', () => {
  const content = code.slice(code.indexOf('function UsersContent()'), code.indexOf('function UsersAccess()'));
  const outside = code.replace(content, '');
  assert.ok((content.match(/\/admin\/users/g) || []).length >= 3, 'list, create and enable/disable requests');
  assert.doesNotMatch(outside, /\/admin\/users/, 'no request outside the gated content');
});
