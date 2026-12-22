// Field-level validation for Finance donation scheme proposals (pure; no
// database).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateSchemeProposal,
  schemeState,
  isSchemeNoOp,
  isSchemeSlug,
  SCHEME_PROPOSABLE_FIELDS,
  SCHEME_CORE_ONLY_FIELDS,
  SCHEME_VERSION_FIELDS,
  SCHEME_LIMITS,
} from './donationSchemeChanges.js';

const SECRET = 'confidential-proposed-text';

test('the proposable allow-list is exactly the six content fields; slug, payment configuration and image are core-only', () => {
  assert.deepEqual([...SCHEME_PROPOSABLE_FIELDS].sort(), ['amountOptions', 'description', 'displayOrder', 'name', 'note', 'status']);
  assert.deepEqual([...SCHEME_CORE_ONLY_FIELDS].sort(), ['danamojoProductIds', 'image', 'paymentMode', 'slug']);
  for (const field of SCHEME_CORE_ONLY_FIELDS) assert.ok(!SCHEME_PROPOSABLE_FIELDS.includes(field), field);
  for (const field of [...SCHEME_PROPOSABLE_FIELDS, ...SCHEME_CORE_ONLY_FIELDS]) assert.ok(SCHEME_VERSION_FIELDS.includes(field), `${field} is versioned`);
});

test('valid proposals are normalised (trimmed text, empty note becomes null)', () => {
  const result = validateSchemeProposal({ name: '  Vidya Danam  ', description: 'Line one\nLine two', note: '   ', amountOptions: [500, 1000], status: 'inactive', displayOrder: 3 });
  assert.deepEqual(result, { ok: true, value: { name: 'Vidya Danam', description: 'Line one\nLine two', note: null, amountOptions: [500, 1000], status: 'inactive', displayOrder: 3 } });
  assert.deepEqual(validateSchemeProposal({ note: null }), { ok: true, value: { note: null } });
  assert.deepEqual(validateSchemeProposal({ status: 'active' }), { ok: true, value: { status: 'active' } });
});

test('slug, payment configuration, image and every unlisted field are refused', () => {
  const cases = [
    [{ slug: 'new-slug' }, /slug .* never be changed/],
    [{ name: 'x', slug: 'new-slug' }, /slug/],
    [{ paymentMode: 'other-gateway' }, /payment configuration/],
    [{ danamojoProductIds: [1, 2] }, /payment configuration/],
    [{ danamojoProductIds: '7883' }, /payment configuration/],
    [{ image: { url: 'https://example.test/x.jpg' } }, /image/],
    [{ _id: 'x' }, /allowed fields/],
    [{ createdAt: '2026-01-01' }, /allowed fields/],
    [{ recentOperationIds: ['x'] }, /allowed fields/],
    [{ fenceEpoch: 0 }, /allowed fields/],
    [{ $set: { slug: 'x' } }, /allowed fields/],
    [{ 'name.first': 'x' }, /allowed fields/],
    [{}, /at least one/],
    [null, /object/],
    [[{ name: 'x' }], /object/],
    ['name', /object/],
  ];
  for (const [proposal, reason] of cases) {
    const result = validateSchemeProposal(proposal);
    assert.equal(result.ok, false, JSON.stringify(proposal));
    assert.match(result.reason, reason, JSON.stringify(proposal));
  }
});

test('amounts must be a short list of distinct whole positive numbers within the limit', () => {
  const bad = [
    [], [0], [-100], [1.5], ['1000'], [null], [Number.NaN], [Infinity], [SCHEME_LIMITS.amountMax + 1],
    Array.from({ length: SCHEME_LIMITS.amountOptionsMax + 1 }, (_, i) => (i + 1) * 100), [1000, 1000], 1000, '1000,2000', { 0: 1000 },
  ];
  for (const amountOptions of bad) {
    assert.equal(validateSchemeProposal({ amountOptions }).ok, false, JSON.stringify(amountOptions));
  }
  assert.equal(validateSchemeProposal({ amountOptions: [1, SCHEME_LIMITS.amountMax] }).ok, true);
});

test('text, status and order fields are type- and length-checked, and reasons never echo the value', () => {
  const bad = [
    { name: '' }, { name: '   ' }, { name: 42 }, { name: null }, { name: 'x'.repeat(SCHEME_LIMITS.name + 1) }, { name: `bad\u0000${SECRET}` },
    { description: '' }, { description: ['x'] }, { description: 'x'.repeat(SCHEME_LIMITS.description + 1) }, { description: `${SECRET}\u0007` },
    { note: 5 }, { note: 'x'.repeat(SCHEME_LIMITS.note + 1) }, { note: { text: SECRET } },
    { status: 'archived' }, { status: 'ACTIVE' }, { status: null }, { status: true },
    { displayOrder: -1 }, { displayOrder: 1.5 }, { displayOrder: '2' }, { displayOrder: SCHEME_LIMITS.displayOrderMax + 1 },
  ];
  for (const proposal of bad) {
    const result = validateSchemeProposal(proposal);
    assert.equal(result.ok, false, JSON.stringify(proposal).slice(0, 80));
    assert.ok(!result.reason.includes(SECRET), 'the proposed value is never echoed');
  }
});

test('scheme state covers every versioned field (absent and null alike) and the no-op check compares only proposed fields', () => {
  const doc = { _id: 'abc', slug: 's', name: 'N', description: 'D', amountOptions: [1000], status: 'active', displayOrder: 2, paymentMode: 'razorpay', recentOperationIds: ['x'], fenceEpoch: 3 };
  const state = schemeState(doc);
  assert.deepEqual(Object.keys(state).sort(), ['id', ...SCHEME_VERSION_FIELDS].sort());
  assert.equal(state.note, null);
  assert.equal(state.danamojoProductIds, null);
  assert.equal(schemeState(null), null);
  assert.equal(isSchemeNoOp(state, { name: 'N', status: 'active' }), true);
  assert.equal(isSchemeNoOp(state, { name: 'N', status: 'inactive' }), false);
  assert.equal(isSchemeNoOp(state, { note: null }), true);
  assert.equal(isSchemeNoOp(null, { name: 'N' }), false);
});

test('scheme slugs are validated before any lookup', () => {
  for (const ok of ['general-donation', 'a', 'vidya-danam-2']) assert.equal(isSchemeSlug(ok), true, ok);
  for (const bad of ['', 'Has-Caps', '../x', 'a b', 'a--b', '-a', { $ne: null }, ['a'], 42, 'a'.repeat(101)]) assert.equal(isSchemeSlug(bad), false, JSON.stringify(bad));
});

test('the change-controlled scheme resource lists exactly the proposable fields and belongs to the Finance scheme approval target', async () => {
  const { CHANGE_CONTROLLED_RESOURCES } = await import('../auth/departmentScopes.js');
  const { APPROVAL_TARGETS } = await import('../approvals/approvalTargets.js');
  const resource = CHANGE_CONTROLLED_RESOURCES.find((r) => r.id === 'donations.scheme-fields');
  assert.deepEqual(resource.fields, [...SCHEME_PROPOSABLE_FIELDS]);
  for (const field of SCHEME_CORE_ONLY_FIELDS) assert.ok(!resource.fields.includes(field), field);
  const owners = Object.entries(APPROVAL_TARGETS).filter(([, t]) => t.resources.includes('donations.scheme-fields'));
  assert.deepEqual(owners.map(([key, t]) => [key, t.department, t.permission, t.keyed]), [['finance.donation-scheme', 'finance', 'donation-schemes:manage', true]]);
});
