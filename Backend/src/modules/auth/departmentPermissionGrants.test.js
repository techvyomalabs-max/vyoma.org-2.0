// Versioned department grant sets: structure, approval state and the
// permission cap derived from them. Pure -- no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEPARTMENT_GRANT_SETS,
  DEPARTMENT_PERMISSION_CATALOGUE,
  GRANT_SET_STATUS,
  NON_GRANTABLE_PERMISSIONS,
  approvedPermissionsFor,
  findGrantSet,
  grantSetsFor,
  highestApprovedGrantSet,
  validateGrantSets,
} from './departmentPermissionGrants.js';
import { DEPARTMENT_ROLE_DEFINITIONS, DEPARTMENT_ROLE_KEYS } from './roleDefinitions.js';
import { effectivePermissions } from './departmentAccess.js';

const DASHBOARD = { finance_admin: 'finance:dashboard', marketing_admin: 'marketing:dashboard', hr_admin: 'hr:dashboard', blog_editor: 'blog:dashboard' };

test('the grant-set table is structurally valid', () => {
  assert.deepEqual(validateGrantSets(), []);
});

test('grant sets exist for exactly the four department roles and never for core roles', () => {
  assert.deepEqual(Object.keys(DEPARTMENT_GRANT_SETS).sort(), [...DEPARTMENT_ROLE_KEYS].sort());
  assert.equal(highestApprovedGrantSet('super_admin'), null);
  assert.equal(highestApprovedGrantSet('admin'), null);
  assert.equal(approvedPermissionsFor('admin'), null);
});

test('only version 1 (dashboard only) is approved for every department role -- no additional permission is active', () => {
  for (const roleKey of DEPARTMENT_ROLE_KEYS) {
    const approved = DEPARTMENT_GRANT_SETS[roleKey].filter((grantSet) => grantSet.status === GRANT_SET_STATUS.APPROVED);
    assert.deepEqual(approved.map((grantSet) => grantSet.version), [1], roleKey);
    assert.deepEqual([...approvedPermissionsFor(roleKey)], [DASHBOARD[roleKey]], roleKey);
  }
});

test('version 1 equals the provisioned role definition exactly', () => {
  for (const definition of DEPARTMENT_ROLE_DEFINITIONS) {
    assert.deepEqual([...findGrantSet(definition.key, 1).permissions], [...definition.permissions], definition.key);
  }
});

test('the permission cap still equals the dashboard permission only', () => {
  for (const roleKey of DEPARTMENT_ROLE_KEYS) {
    const everyCataloguePermission = Object.keys(DEPARTMENT_PERMISSION_CATALOGUE);
    assert.deepEqual(effectivePermissions(roleKey, everyCataloguePermission), [DASHBOARD[roleKey]], roleKey);
  }
});

test('no grant set contains a wildcard or a non-grantable permission', () => {
  for (const [roleKey, sets] of Object.entries(DEPARTMENT_GRANT_SETS)) {
    for (const grantSet of sets) {
      for (const permission of grantSet.permissions) {
        assert.ok(!permission.includes('*'), `${roleKey} v${grantSet.version}: ${permission}`);
        assert.ok(!NON_GRANTABLE_PERMISSIONS.includes(permission), `${roleKey} v${grantSet.version}: ${permission}`);
      }
    }
  }
});

test('each department grant set holds only its own dashboard permission', () => {
  for (const [roleKey, sets] of Object.entries(DEPARTMENT_GRANT_SETS)) {
    for (const grantSet of sets) {
      const dashboards = grantSet.permissions.filter((permission) => permission.endsWith(':dashboard'));
      assert.deepEqual(dashboards, [DASHBOARD[roleKey]], `${roleKey} v${grantSet.version}`);
    }
  }
});

test('sensitive permissions are never in the same version as their first non-sensitive grant set', () => {
  for (const [roleKey, sets] of Object.entries(DEPARTMENT_GRANT_SETS)) {
    const firstSensitive = sets.find((grantSet) => grantSet.permissions.some((p) => DEPARTMENT_PERMISSION_CATALOGUE[p].sensitive));
    if (!firstSensitive) continue;
    const previous = sets.find((grantSet) => grantSet.version === firstSensitive.version - 1);
    assert.ok(previous && previous.version >= 2, `${roleKey}: sensitive permissions must be staged after a non-sensitive scoped version`);
    assert.ok(previous.permissions.every((p) => !DEPARTMENT_PERMISSION_CATALOGUE[p].sensitive), roleKey);
  }
});

test('proposed grant sets list their verification prerequisites and are approved for no environment', () => {
  for (const [roleKey, sets] of Object.entries(DEPARTMENT_GRANT_SETS)) {
    for (const grantSet of sets.filter((s) => s.status === GRANT_SET_STATUS.PROPOSED)) {
      assert.ok(grantSet.prerequisites.length > 0, `${roleKey} v${grantSet.version}`);
      assert.deepEqual([...grantSet.approvedEnvironments], [], `${roleKey} v${grantSet.version}`);
    }
  }
});

test('the sensitive operations each have their own permission', () => {
  const sensitive = Object.entries(DEPARTMENT_PERMISSION_CATALOGUE).filter(([, entry]) => entry.sensitive).map(([p]) => p).sort();
  assert.deepEqual(sensitive, [
    'analytics:export',
    'analytics:schedules:manage',
    'cms:change-request',
    'donation-schemes:manage',
    'donations:export',
    'finance-reports:export',
    'finance-reports:read',
    'forms:finance:export',
    'forms:hr:export',
    'forms:marketing:export',
    'hr-records:documents:read',
    'hr-records:documents:upload',
    'hr-records:read',
    'hr-records:write',
    'newsletter-subscribers:export',
    'newsletter-subscribers:manage',
    'receipts:download',
    'receipts:resend',
    'settings:finance:change-request',
    'settings:marketing:change-request',
  ]);
  // Legal publishing and private HR documents are reserved, not grantable.
  for (const reserved of ['legal:publish', 'change-requests:approve', 'hr-documents:read', 'hr-documents:upload', 'analytics:configure']) {
    assert.ok(NON_GRANTABLE_PERMISSIONS.includes(reserved), reserved);
  }
});

test('validateGrantSets rejects wildcards, unknown or non-grantable permissions, dropped permissions and out-of-order approval', () => {
  const freeze = (o) => o;
  const bad = {
    finance_admin: [
      freeze({ version: 1, status: 'approved', permissions: ['finance:dashboard'], prerequisites: [], approvedEnvironments: [] }),
      freeze({ version: 2, status: 'proposed', permissions: ['finance:dashboard', 'content:*', 'users:write', 'made:up'], prerequisites: [], approvedEnvironments: [] }),
      freeze({ version: 3, status: 'approved', permissions: ['donations:read'], prerequisites: [], approvedEnvironments: [] }),
    ],
  };
  const problems = validateGrantSets(bad).join('\n');
  assert.match(problems, /wildcard "content:\*"/);
  assert.match(problems, /non-grantable "users:write"/);
  assert.match(problems, /not in catalogue "made:up"/);
  assert.match(problems, /approved after a proposed version/);
  assert.match(problems, /drops permissions from v2/);
});

test('the grant-set table cannot be mutated at runtime', () => {
  assert.ok(Object.isFrozen(DEPARTMENT_GRANT_SETS));
  assert.ok(Object.isFrozen(DEPARTMENT_GRANT_SETS.finance_admin));
  assert.throws(() => DEPARTMENT_GRANT_SETS.finance_admin[0].permissions.push('*'), TypeError);
  assert.throws(() => { DEPARTMENT_GRANT_SETS.finance_admin[1].status = 'approved'; }, TypeError);
});

test('analytics permissions are kept in their own Marketing set, blocked from approval, and absent from every cap', () => {
  for (const roleKey of Object.keys(DEPARTMENT_GRANT_SETS)) {
    for (const environment of [null, 'local']) {
      const approved = approvedPermissionsFor(roleKey, environment);
      assert.ok(!approved.some((p) => p.startsWith('analytics:')), `${roleKey} ${environment}`);
    }
  }
  const marketing = grantSetsFor('marketing_admin');
  assert.equal(marketing.length, 4);
  for (const version of [1, 2, 3]) assert.ok(!findGrantSet('marketing_admin', version).permissions.some((p) => p.startsWith('analytics:')), `v${version} has no analytics`);
  assert.deepEqual(['analytics:read', 'analytics:export', 'analytics:schedules:manage'].map((p) => findGrantSet('marketing_admin', 4).permissions.includes(p)), [true, true, true]);
  assert.equal(findGrantSet('marketing_admin', 4).status, 'proposed');
  for (const p of ['analytics:read', 'analytics:export', 'analytics:schedules:manage']) assert.ok(DEPARTMENT_PERMISSION_CATALOGUE[p].blockedReason, p);
  for (const roleKey of ['finance_admin', 'hr_admin', 'blog_editor']) {
    for (const s of grantSetsFor(roleKey)) assert.ok(!s.permissions.some((p) => p.startsWith('analytics:')), `${roleKey} v${s.version}`);
  }
});
