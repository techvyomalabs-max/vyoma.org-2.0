// Permission-aware approval links on the department settings and website
// content screens: an actionable "Request a change" link only with the
// effective change-request permission (and an approvals screen the session
// may open); read-only guidance otherwise. Display only: the server
// authorises every change request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { changeRequestHref, CHANGE_REQUEST_PERMISSIONS, CHANGE_REQUEST_UNAVAILABLE_MESSAGE, routeAccess } from './adminAccess.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// v2-like sets (approved locally): no change-request permission.
const V2 = {
  finance: { roleKey: 'finance_admin', department: 'finance', permissions: ['finance:dashboard', 'donations:read', 'cms:finance:edit', 'cms:finance:publish', 'forms:finance:read', 'forms:finance:update', 'media:department:read', 'media:department:upload', 'settings:finance:read'] },
  marketing: { roleKey: 'marketing_admin', department: 'marketing', permissions: ['marketing:dashboard', 'cms:marketing:edit', 'cms:marketing:publish', 'forms:marketing:read', 'forms:marketing:update', 'media:department:read', 'media:department:upload', 'settings:marketing:read', 'settings:marketing:write'] },
  hr: { roleKey: 'hr_admin', department: 'hr', permissions: ['hr:dashboard', 'cms:hr:edit', 'cms:hr:publish', 'forms:hr:read', 'forms:hr:update', 'media:department:read', 'media:department:upload'] },
};
const withPerms = (profile, extra) => ({ ...profile, permissions: [...profile.permissions, ...extra] });
const SUPER = { roleKey: 'super_admin', department: null, permissions: ['*'] };
const ADMIN = { roleKey: 'admin', department: null, permissions: ['settings:read', 'settings:write', 'content:read', 'content:write'] };

test('settings: no approval link without the department settings change-request permission', () => {
  assert.equal(changeRequestHref(V2.finance, 'finance', 'settings'), null);
  assert.equal(changeRequestHref(V2.marketing, 'marketing', 'settings'), null);
  // cms:change-request does not cover settings fields.
  assert.equal(changeRequestHref(withPerms(V2.finance, ['cms:change-request']), 'finance', 'settings'), null);
  // Another department's settings permission does not count.
  assert.equal(changeRequestHref(withPerms(V2.finance, ['settings:marketing:change-request']), 'finance', 'settings'), null);
});

test('settings: approval link with the effective permission', () => {
  assert.equal(changeRequestHref(withPerms(V2.finance, ['settings:finance:change-request']), 'finance', 'settings'), '/admin/departments/finance/approvals');
  assert.equal(changeRequestHref(withPerms(V2.marketing, ['settings:marketing:change-request']), 'marketing', 'settings'), '/admin/departments/marketing/approvals');
});

test('cms: link only with cms:change-request, and never for departments without CMS approval targets', () => {
  assert.equal(changeRequestHref(V2.finance, 'finance', 'cms'), null);
  assert.equal(changeRequestHref(V2.hr, 'hr', 'cms'), null);
  assert.equal(changeRequestHref(withPerms(V2.finance, ['cms:change-request']), 'finance', 'cms'), '/admin/departments/finance/approvals');
  assert.equal(changeRequestHref(withPerms(V2.hr, ['cms:change-request']), 'hr', 'cms'), '/admin/departments/hr/approvals');
  assert.equal(changeRequestHref(withPerms(V2.marketing, ['cms:change-request', 'settings:marketing:change-request']), 'marketing', 'cms'), null);
  assert.equal(CHANGE_REQUEST_PERMISSIONS.cms.blog, undefined);
});

test('the link is offered only where the destination route itself would be allowed', () => {
  for (const [department, profile] of Object.entries(V2)) {
    for (const kind of ['settings', 'cms']) {
      const permission = CHANGE_REQUEST_PERMISSIONS[kind][department];
      if (!permission) continue;
      const href = changeRequestHref(withPerms(profile, [permission]), department, kind);
      assert.ok(href && routeAccess(href, withPerms(profile, [permission])).allowed, `${department}/${kind}`);
      assert.equal(routeAccess(`/admin/departments/${department}/approvals`, profile).allowed, false, `${department} v2 cannot open approvals`);
    }
  }
  // A session for another department never gets a link to this one.
  assert.equal(changeRequestHref(withPerms(V2.hr, ['cms:change-request']), 'finance', 'cms'), null);
});

test('unknown departments or kinds and missing profiles yield no link', () => {
  assert.equal(changeRequestHref(null, 'finance', 'settings'), null);
  assert.equal(changeRequestHref(withPerms(V2.finance, ['settings:finance:change-request']), 'nope', 'settings'), null);
  assert.equal(changeRequestHref(withPerms(V2.finance, ['settings:finance:change-request']), 'finance', '__proto__'), null);
  assert.equal(changeRequestHref(withPerms(V2.finance, ['settings:finance:change-request']), '__proto__', 'settings'), null);
});

test('Super Admin and Admin behaviour follows the existing route rules (department approvals screens are department-only)', () => {
  assert.equal(changeRequestHref(SUPER, 'finance', 'settings'), routeAccess('/admin/departments/finance/approvals', SUPER).allowed ? '/admin/departments/finance/approvals' : null);
  assert.equal(changeRequestHref(ADMIN, 'finance', 'settings'), null);
});

test('read-only guidance wording', () => {
  assert.equal(CHANGE_REQUEST_UNAVAILABLE_MESSAGE.settings, 'Changes to this field need Super Admin approval; your role cannot submit requests yet.');
  assert.match(CHANGE_REQUEST_UNAVAILABLE_MESSAGE.cms, /your role cannot submit requests yet\.$/);
});

test('settings and content screens render approval links only through changeRequestHref', () => {
  const settings = code('app/admin/departments/[department]/settings/page.js');
  assert.match(settings, /const changeHref = changeRequestHref\(profile, department, 'settings'\);/);
  assert.match(settings, /\{changeHref \? \(/);
  assert.match(settings, /CHANGE_REQUEST_UNAVAILABLE_MESSAGE\.settings/);
  const content = code('app/admin/departments/[department]/content/page.js');
  assert.match(content, /const changeHref = changeRequestHref\(profile, department, 'cms'\);/);
  assert.equal((content.match(/CHANGE_REQUEST_UNAVAILABLE_MESSAGE\.cms/g) || []).length, 2);
  for (const src of [settings, content]) {
    assert.doesNotMatch(src, /href=\{`\/admin\/departments\/\$\{department\}\/approvals`\}/, 'no unconditional approvals link');
    const links = src.match(/<Link href=\{changeHref\}/g) || [];
    assert.ok(links.length >= 1);
  }
});
