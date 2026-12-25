// Finance donation scheme proposals: permission gating, the proposal built
// from the form (changed allow-listed fields only), the exact request body,
// stale-version handling, review rows, and how the screens are wired.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canManageSchemes,
  hasActiveRequest,
  draftFromScheme,
  buildSchemeProposal,
  schemeRequestBody,
  isStaleSchemeConflict,
  schemeProposalErrorMessage,
  requestTargetLabel,
  schemeReviewRows,
  SCHEME_TARGET_KEY,
} from './donationSchemeProposal.js';
import { targetByKey, targetsFor } from './approvalWorkflow.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const FIN = { roleKey: 'finance_admin', department: 'finance', permissions: ['finance:dashboard', 'donation-schemes:manage'] };
const SCHEME = { slug: 'vidya-danam', name: 'Vidya Danam', description: 'Fund courses.', note: null, amountOptions: [1000, 2500], status: 'active', displayOrder: 0, baseVersion: 'b'.repeat(64), activeRequest: null };

test('management controls need the Finance department and the exact permission', () => {
  assert.equal(canManageSchemes(FIN, 'finance'), true);
  assert.equal(canManageSchemes({ ...FIN, permissions: ['finance:dashboard', 'donations:read'] }, 'finance'), false);
  assert.equal(canManageSchemes(FIN, 'marketing'), false, 'only on the Finance screens');
  assert.equal(canManageSchemes({ ...FIN, roleKey: 'marketing_admin', department: 'marketing' }, 'finance'), false);
  assert.equal(canManageSchemes({ roleKey: 'super_admin', department: null, permissions: ['*'] }, 'finance'), false, 'Super Admin reviews, never proposes');
  assert.equal(canManageSchemes(null, 'finance'), false);
});

test('a pending or applying request blocks another proposal for the same scheme', () => {
  assert.equal(hasActiveRequest(SCHEME), false);
  assert.equal(hasActiveRequest({ ...SCHEME, activeRequest: { status: 'pending' } }), true);
  assert.equal(hasActiveRequest({ ...SCHEME, activeRequest: { status: 'applying' } }), true);
  assert.equal(hasActiveRequest({ ...SCHEME, activeRequest: { status: 'approved' } }), false);
});

test('the proposal contains only the changed, allow-listed fields, normalised like the server', () => {
  const draft = draftFromScheme(SCHEME);
  assert.deepEqual(draft, { name: 'Vidya Danam', description: 'Fund courses.', note: '', amountOptions: '1000, 2500', status: 'active', displayOrder: '0' });
  assert.deepEqual(buildSchemeProposal(SCHEME, draft), { empty: true });
  assert.deepEqual(buildSchemeProposal(SCHEME, { ...draft, name: '  Vidya Danam Seva ', amountOptions: '1500 3000', status: 'inactive' }), {
    value: { name: 'Vidya Danam Seva', amountOptions: [1500, 3000], status: 'inactive' },
  });
  assert.deepEqual(buildSchemeProposal(SCHEME, { ...draft, note: '  ' }), { empty: true }, 'an empty note stays null');
  assert.deepEqual(buildSchemeProposal({ ...SCHEME, note: 'x' }, { ...draft, note: '' }), { value: { note: null } });
  const value = buildSchemeProposal(SCHEME, { ...draft, displayOrder: '4', slug: 'renamed', danamojoProductIds: '1,2', paymentMode: 'x' }).value;
  assert.deepEqual(Object.keys(value), ['displayOrder'], 'slug and payment fields are never proposed');
});

test('invalid form values are reported per field and nothing is proposed', () => {
  const draft = draftFromScheme(SCHEME);
  const cases = [
    [{ name: '' }, 'name'], [{ name: 'x'.repeat(121) }, 'name'], [{ description: ' ' }, 'description'],
    [{ amountOptions: '' }, 'amountOptions'], [{ amountOptions: '0' }, 'amountOptions'], [{ amountOptions: '100.5' }, 'amountOptions'],
    [{ amountOptions: '-5' }, 'amountOptions'], [{ amountOptions: '100, 100' }, 'amountOptions'], [{ amountOptions: '100000000' }, 'amountOptions'],
    [{ amountOptions: Array.from({ length: 13 }, (_, i) => i + 1).join(',') }, 'amountOptions'],
    [{ status: 'deleted' }, 'status'], [{ displayOrder: '-1' }, 'displayOrder'], [{ displayOrder: '1.5' }, 'displayOrder'], [{ displayOrder: '10000' }, 'displayOrder'],
  ];
  for (const [change, field] of cases) {
    const result = buildSchemeProposal(SCHEME, { ...draft, ...change });
    assert.ok(result.errors?.[field], JSON.stringify(change));
    assert.equal(result.value, undefined);
  }
});

test('the request body names the target, the scheme and the version the user loaded', () => {
  assert.deepEqual(schemeRequestBody(SCHEME, { name: 'X' }), { targetKey: SCHEME_TARGET_KEY, targetRef: 'vidya-danam', baseVersion: SCHEME.baseVersion, proposedValue: { name: 'X' } });
});

test('stale-version and duplicate errors get specific messages that keep the user\'s edits', () => {
  assert.equal(isStaleSchemeConflict({ code: 'TARGET_CHANGED' }), true);
  assert.equal(isStaleSchemeConflict({ code: 'PENDING_REQUEST_EXISTS' }), false);
  const fallback = (err) => `fallback:${err?.code}`;
  assert.match(schemeProposalErrorMessage({ code: 'TARGET_CHANGED' }, fallback), /edits are kept.*Reload the latest values, review/s);
  assert.match(schemeProposalErrorMessage({ code: 'PENDING_REQUEST_EXISTS' }, fallback), /already awaiting review/);
  assert.match(schemeProposalErrorMessage({ code: 'NO_CHANGE' }, fallback), /does not change anything/);
  assert.equal(schemeProposalErrorMessage({ code: 'FORBIDDEN' }, fallback), 'fallback:FORBIDDEN');
});

test('the scheme target is keyed and named in request lists; the generic request form never offers it', () => {
  const target = targetByKey(SCHEME_TARGET_KEY);
  assert.equal(target.keyed, true);
  assert.equal(target.permission, 'donation-schemes:manage');
  assert.equal(requestTargetLabel({ targetKey: SCHEME_TARGET_KEY, targetRef: 'vidya-danam' }, target), 'Donation scheme: vidya-danam');
  assert.equal(requestTargetLabel({ targetKey: 'finance.finance-contact-email' }, targetByKey('finance.finance-contact-email')), 'Finance contact email');
  assert.deepEqual(targetsFor(FIN, 'finance').map((t) => t.key), [SCHEME_TARGET_KEY]);
  assert.deepEqual(targetsFor({ ...FIN, permissions: ['settings:finance:change-request'] }, 'finance').map((t) => t.key), ['finance.donation-bank-details', 'finance.finance-contact-email']);
});

test('review rows show proposed fields before/after against the current scheme, then the rest as context', () => {
  const current = { id: 'x', slug: 'vidya-danam', name: 'Vidya Danam', description: 'D', note: null, image: { url: '/m/v.jpg' }, amountOptions: [1000], paymentMode: 'razorpay', status: 'active', displayOrder: 0, danamojoProductIds: [7883] };
  const rows = schemeReviewRows(current, { name: 'Vidya Danam Seva', status: 'active', amountOptions: [500, 1000] });
  assert.deepEqual(rows.filter((r) => r.proposed).map((r) => [r.field, r.before, r.after, r.changed]), [
    ['name', 'Vidya Danam', 'Vidya Danam Seva', true],
    ['amountOptions', '1000', '500, 1000', true],
    ['status', 'active', 'active', false],
  ]);
  const context = rows.filter((r) => !r.proposed);
  assert.deepEqual(context.map((r) => r.field), ['slug', 'description', 'note', 'displayOrder', 'paymentMode', 'danamojoProductIds', 'image']);
  assert.equal(context.find((r) => r.field === 'danamojoProductIds').before, '7883');
  assert.equal(context.find((r) => r.field === 'note').before, '—');
  assert.ok(!context.some((r) => r.field === 'id'));
  assert.ok(schemeReviewRows(null, { name: 'X' }).every((r) => r.before === '—'), 'a missing scheme is shown as empty');
});

test('screens: gated proposal UI posts change requests only; history and review name the scheme', () => {
  const schemes = code('app/admin/departments/[department]/schemes/page.js');
  assert.match(schemes, /canManageSchemes\(profile, department\)/);
  assert.match(schemes, /if \(!allowed\) return null;/);
  assert.match(schemes, /apiFetch\('\/admin\/approval-requests', \{ method: 'POST', body: schemeRequestBody\(loaded, proposal\.value\) \}\)/);
  assert.match(schemes, /disabled=\{active\}/, 'no second proposal while one awaits review');
  assert.match(schemes, /if \(isStaleSchemeConflict\(err\)\) setConflict\(true\);/);
  assert.match(schemes, /const blocked = conflict \|\| \(needsReview && !reviewed\) \|\| hasActiveRequest\(loaded\);/, 'a stale conflict blocks resubmission until reloaded and reviewed');
  assert.doesNotMatch(schemes, /method: '(PATCH|PUT|DELETE)'/);
  assert.doesNotMatch(schemes, /\/admin\/donations\/schemes', \{ method|\/admin\/donations\/schemes\/\$\{/);
  assert.match(schemes, /<CurrencyTotals rows=\{totals\.byCurrency\}/, 'verified totals remain');
  assert.match(schemes, /apiFetch\('\/admin\/donations\/schemes'\)/, 'the read-only scheme list remains');

  const history = code('app/admin/departments/[department]/approvals/page.js');
  assert.match(history, /requestTargetLabel\(r, targetByKey\(r\.targetKey\)\)/);
  assert.match(history, /allTargets\.filter\(\(t\) => !t\.keyed\)/);
  assert.match(code('app/admin/approvals/page.js'), /requestTargetLabel\(r, targetByKey\(r\.targetKey\)\)/);
  const review = code('app/admin/approvals/[id]/page.js');
  assert.match(review, /target\?\.kind === 'donation-scheme' \?/);
  assert.match(review, /schemeReviewRows\(request\.currentValue, request\.proposedValue\)/);
  assert.match(review, /requestTargetLabel\(request, target\)/);
});
