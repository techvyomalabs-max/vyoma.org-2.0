// requireAnyPermission: unit coverage, plus evidence that the existing
// requireRole/requirePermission guards behave exactly as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireAnyPermission, requirePermission, requireRole } from './requireRole.js';

function run(middleware, user) {
  return new Promise((resolve) => {
    middleware({ user }, {}, (err) => resolve(err || null));
  });
}

test('passes when the caller holds any one of the listed permissions', async () => {
  const guard = requireAnyPermission('content:write', 'cms:hr:edit');
  assert.equal(await run(guard, { permissions: ['cms:hr:edit'] }), null);
  assert.equal(await run(guard, { permissions: ['content:write'] }), null);
});

test('passes for the wildcard holder (Super Admin)', async () => {
  assert.equal(await run(requireAnyPermission('donations:export'), { permissions: ['*'] }), null);
});

test('rejects with 403 when none of the listed permissions is held', async () => {
  const err = await run(requireAnyPermission('content:write', 'cms:hr:edit'), { permissions: ['hr:dashboard', 'cms:marketing:edit'] });
  assert.equal(err.status ?? err.statusCode, 403);
  assert.equal(err.code, 'FORBIDDEN');
});

test('rejects with 401 when there is no authenticated user', async () => {
  const err = await run(requireAnyPermission('content:read'), undefined);
  assert.equal(err.status ?? err.statusCode, 401);
  assert.equal(err.code, 'UNAUTHENTICATED');
});

test('prefix or partial matches never pass (exact strings only)', async () => {
  const guard = requireAnyPermission('cms:hr:edit');
  for (const held of [['cms:hr'], ['cms:hr:edit:extra'], ['cms:'], ['CMS:HR:EDIT'], ['cms:*']]) {
    const err = await run(guard, { permissions: held });
    assert.equal(err?.code, 'FORBIDDEN', JSON.stringify(held));
  }
});

test('missing or malformed permissions on the user are treated as none', async () => {
  for (const user of [{}, { permissions: null }, { permissions: [] }]) {
    const err = await run(requireAnyPermission('content:read'), user);
    assert.equal(err?.code, 'FORBIDDEN');
  }
});

test('route definitions with no permission, a wildcard or a non-string are configuration errors', () => {
  assert.throws(() => requireAnyPermission(), /at least one permission/);
  assert.throws(() => requireAnyPermission('*'), /invalid permission/);
  assert.throws(() => requireAnyPermission('content:*'), /invalid permission/);
  assert.throws(() => requireAnyPermission('content:read', ''), /invalid permission/);
  assert.throws(() => requireAnyPermission('content:read', null), /invalid permission/);
});

test('existing requirePermission and requireRole behave exactly as before', async () => {
  assert.equal(await run(requirePermission('content:read'), { permissions: ['content:read'] }), null);
  assert.equal(await run(requirePermission('content:read'), { permissions: ['*'] }), null);
  assert.equal((await run(requirePermission('content:read'), { permissions: ['content:write'] })).code, 'FORBIDDEN');
  assert.equal(await run(requireRole('super_admin'), { roleKey: 'super_admin' }), null);
  assert.equal((await run(requireRole('super_admin'), { roleKey: 'admin' })).code, 'FORBIDDEN');
});
