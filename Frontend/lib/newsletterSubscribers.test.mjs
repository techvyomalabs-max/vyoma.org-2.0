// Newsletter subscribers screen: per-action permission gating, status
// labels, request bounds, validation and the reactivation confirmation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  subscriberActions,
  subscriberScreenAccess,
  subscriberStatusLabel,
  subscriberListParams,
  validateOptOut,
  validateReactivation,
  optOutBody,
  reactivationBody,
  subscriberErrorMessage,
  SUBSCRIBER_PAGE_SIZE,
} from './newsletterSubscribers.js';
import { departmentNavFor, routeAccess } from './adminAccess.js';

const marketing = (permissions) => ({ roleKey: 'marketing_admin', department: 'marketing', permissions });
const ALL = ['marketing:dashboard', 'newsletter-subscribers:read', 'newsletter-subscribers:manage', 'newsletter-subscribers:export'];
const ACTIVE = { email: 'a@example.test', status: 'active', signupAfterOptOut: false };
const OPTED_OUT = { email: 'b@example.test', status: 'unsubscribed', signupAfterOptOut: false };
const REVIEW = { email: 'c@example.test', status: 'unsubscribed', signupAfterOptOut: true };

test('actions follow the manage permission and the row status', () => {
  assert.deepEqual(subscriberActions(marketing(ALL), ACTIVE), { canOptOut: true, canReactivate: false });
  assert.deepEqual(subscriberActions(marketing(ALL), OPTED_OUT), { canOptOut: false, canReactivate: true });
  assert.deepEqual(subscriberActions(marketing(['newsletter-subscribers:read']), OPTED_OUT), { canOptOut: false, canReactivate: false });
  assert.deepEqual(subscriberActions({ permissions: ['*'] }, ACTIVE), { canOptOut: true, canReactivate: false });
  assert.deepEqual(subscriberActions(null, ACTIVE), { canOptOut: false, canReactivate: false });
});

test('screen sections follow read and export permissions separately', () => {
  assert.deepEqual(subscriberScreenAccess(marketing(['newsletter-subscribers:read'])), { canList: true, canExport: false });
  assert.deepEqual(subscriberScreenAccess(marketing(['newsletter-subscribers:export'])), { canList: false, canExport: true });
  assert.deepEqual(subscriberScreenAccess(marketing(['forms:marketing:export'])), { canList: false, canExport: false });
});

test('status labels distinguish an opt-out with a later sign-up', () => {
  assert.equal(subscriberStatusLabel(ACTIVE), 'Active');
  assert.equal(subscriberStatusLabel(OPTED_OUT), 'Opted out');
  assert.match(subscriberStatusLabel(REVIEW), /new sign-up received/);
  assert.equal(subscriberStatusLabel({ status: 'weird' }), 'Unknown');
});

test('list parameters are bounded', () => {
  assert.deepEqual(subscriberListParams({ page: 2, q: '  x@y ', status: 'review' }), { page: 2, limit: SUBSCRIBER_PAGE_SIZE, q: 'x@y', status: 'review' });
  assert.equal(subscriberListParams({ page: 0 }).page, 1);
  assert.equal(subscriberListParams({ page: 1.5 }).page, 1);
  assert.equal(subscriberListParams({ q: 'a'.repeat(300) }).q.length, 100);
  assert.equal(subscriberListParams({ status: '$ne' }).status, '');
});

test('opt-out and reactivation validation; reactivation needs the literal confirmation', () => {
  assert.equal(validateOptOut({ reason: 'Asked to stop', source: 'subscriber-request' }), null);
  assert.ok(validateOptOut({ reason: 'x', source: 'bounce' }));
  assert.ok(validateOptOut({ reason: '  ', source: 'complaint' }));
  assert.ok(validateOptOut({ reason: 'x'.repeat(501), source: 'complaint' }));
  assert.equal(validateReactivation({ reason: 'Rejoin request', confirmed: true }), null);
  for (const confirmed of [undefined, false, 'true', 1]) assert.ok(validateReactivation({ reason: 'Rejoin request', confirmed }));
  assert.deepEqual(optOutBody('a@example.test', { reason: ' r ', source: 'complaint' }), { email: 'a@example.test', reason: 'r', source: 'complaint' });
  assert.deepEqual(reactivationBody('b@example.test', { reason: ' r ', confirmed: true }), { email: 'b@example.test', reason: 'r', confirmReactivation: true });
  assert.throws(() => reactivationBody('b@example.test', { reason: 'r', confirmed: 'true' }));
});

test('error messages for subscriber-specific codes, falling back otherwise', () => {
  assert.match(subscriberErrorMessage({ code: 'ALREADY_UNSUBSCRIBED' }, () => 'x'), /already opted out/);
  assert.match(subscriberErrorMessage({ code: 'EXPORT_TOO_LARGE', fieldErrors: { maxRows: 5000 } }, () => 'x'), /5000/);
  assert.equal(subscriberErrorMessage({ code: 'FORBIDDEN' }, () => 'fallback'), 'fallback');
});

test('navigation and route access: subscribers screen only for Marketing with a subscriber permission', () => {
  const path = '/admin/departments/marketing/subscribers';
  const hrefs = (p) => (departmentNavFor(p) || []).map((i) => i.href);
  assert.ok(hrefs(marketing(ALL)).includes(path));
  assert.ok(hrefs(marketing(['marketing:dashboard', 'newsletter-subscribers:export'])).includes(path));
  assert.ok(!hrefs(marketing(['marketing:dashboard', 'forms:marketing:read'])).includes(path));
  assert.equal(routeAccess(path, marketing(ALL)).allowed, true);
  assert.equal(routeAccess(path, marketing(['marketing:dashboard'])).allowed, false);
  assert.equal(routeAccess(path, { roleKey: 'finance_admin', department: 'finance', permissions: ALL }).allowed, false);
  assert.equal(routeAccess('/admin/departments/finance/subscribers', { roleKey: 'finance_admin', department: 'finance', permissions: ALL }).allowed, false);
});

test('the page gates each action, confirms reactivation and never edits public forms', async () => {
  const source = await readFile(new URL('../app/admin/departments/[department]/subscribers/page.js', import.meta.url), 'utf8');
  assert.match(source, /subscriberActions\(/);
  assert.match(source, /subscriberScreenAccess\(/);
  assert.match(source, /<ConfirmDialog/);
  assert.match(source, /reactivationBody\(/);
  assert.match(source, /\/admin\/newsletter-subscribers/);
  assert.doesNotMatch(source, /\/forms\/newsletter\/submissions|sendMail|unsubscribe-page/);
});
