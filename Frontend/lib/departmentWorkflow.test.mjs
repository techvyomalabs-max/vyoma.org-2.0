// Pure helpers behind the department screens: per-currency money display,
// export range validation, query building, error messages, and the approval
// workflow decision rules (fingerprint, duplicate and unresolved locks).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, validateExportRange, buildQuery, apiErrorMessage, seriesByCurrency, isUnavailable, humanizeKey } from './departmentFormat.js';
import { targetsFor, initialProposal, decisionState, decisionBody, statusInfo, canCancel, targetByKey } from './approvalWorkflow.js';

test('money is formatted per currency and never combined', () => {
  assert.match(formatMoney(1000, 'INR'), /₹/);
  assert.match(formatMoney(50, 'USD'), /\$|US/);
  assert.equal(formatMoney(undefined, 'INR'), '—');
  assert.equal(formatMoney(12, 'not-a-code'), '12');
  const series = seriesByCurrency([
    { day: '2026-12-01', currency: 'INR', amount: 100, donations: 1 },
    { day: '2026-12-01', currency: 'USD', amount: 5, donations: 1 },
    { day: '2026-12-02', currency: 'INR', amount: 300, donations: 2 },
  ]);
  assert.deepEqual(series.map((s) => [s.currency, s.points.length, s.max]), [['INR', 2, 300], ['USD', 1, 5]]);
});

test('export date ranges mirror the server bounds', () => {
  assert.match(validateExportRange('', '2026-12-01'), /both/);
  assert.match(validateExportRange('2026-12-02', '2026-12-01'), /not be after/);
  assert.match(validateExportRange('2025-01-01', '2026-12-01'), /366 days/);
  assert.equal(validateExportRange('2026-01-01', '2026-12-31'), null);
});

test('queries omit empty filters; unavailable metrics are recognised', () => {
  assert.equal(buildQuery({ a: '', b: undefined, c: null, d: 'x', page: 2 }), '?d=x&page=2');
  assert.equal(buildQuery({}), '');
  assert.equal(isUnavailable({ status: 'unavailable', reason: 'x' }), true);
  assert.equal(isUnavailable({ status: 'available', items: 0 }), false, 'zero is available, not unavailable');
  assert.equal(humanizeKey('publishesLastWindow'), 'Publishes (last 30 days)');
  assert.equal(humanizeKey('PRESS_RADIO'), 'Press radio', 'section keys are readable');
  assert.equal(humanizeKey('applyUrl'), 'Apply URL');
  assert.equal(humanizeKey('dept'), 'Department');
  assert.equal(humanizeKey('signUpSubmissions'), 'Sign up submissions');
});

test('API error codes map to specific, data-free messages', () => {
  assert.match(apiErrorMessage({ code: 'EXPORT_TOO_LARGE', fieldErrors: { matched: 6000, maxRows: 5000 } }), /6000 records \(limit 5000\)/);
  assert.match(apiErrorMessage({ code: 'CONTENT_CONFLICT' }), /edits are kept/);
  assert.match(apiErrorMessage({ code: 'PRECONDITION_REQUIRED' }), /reloaded/);
  assert.match(apiErrorMessage({ code: 'APPROVAL_REQUIRED' }), /change request/);
  assert.match(apiErrorMessage({ code: 'APPROVAL_APPLY_UNRESOLVED' }), /do not approve again/);
  assert.equal(apiErrorMessage({ message: 'Server text' }), 'Server text');
});

const FIN = { roleKey: 'finance_admin', department: 'finance', permissions: ['finance:dashboard', 'settings:finance:change-request'] };

test('approval targets follow the effective change-request permissions of the own department only', () => {
  assert.deepEqual(targetsFor(FIN, 'finance').map((t) => t.key), ['finance.donation-bank-details', 'finance.finance-contact-email']);
  assert.deepEqual(targetsFor({ ...FIN, permissions: ['finance:dashboard'] }, 'finance'), [], 'dashboard-only: no requests');
  assert.deepEqual(targetsFor(FIN, 'hr'), []);
  assert.deepEqual(targetsFor({ roleKey: 'super_admin', department: null, permissions: ['*'] }, 'finance'), [], 'Super Admin reviews, never requests');
});

test('initial proposals start from the readable current value, or an empty value of the right shape', () => {
  const bank = targetByKey('finance.donation-bank-details');
  // BUG-05: the Finance proposal also offers the optional account details.
  assert.deepEqual(initialProposal(bank, { indiaBankName: 'X', indiaIfsc: 'ABCD0123456', other: 'ignored' }), {
    indiaAccountName: '',
    indiaBankName: 'X',
    indiaAccountNumber: '',
    indiaBranch: '',
    indiaIfsc: 'ABCD0123456',
    fcraAccountName: '',
    fcraBankName: '',
    fcraAccountNumber: '',
    fcraBranch: '',
    fcraIfsc: '',
    fcraSwift: '',
  });
  assert.equal(initialProposal(targetByKey('finance.finance-contact-email'), undefined), '');
  assert.deepEqual(initialProposal(targetByKey('hr.privacy-policy'), { BODY: '<p>x</p>' }), { TITLE: '', BODY: '<p>x</p>', EFFECTIVE_DATE: '' });
});

test('decisions: only pending requests; locked while in flight and after an unresolved result; stale target warned', () => {
  const pending = { _id: '1', status: 'pending', proposalFingerprint: 'f'.repeat(64), isCurrent: true };
  assert.deepEqual(decisionState(pending), { allowed: true });
  assert.equal(decisionState(pending, { inFlight: true }).allowed, false, 'no duplicate submission');
  assert.equal(decisionState(pending, { unresolved: true }).allowed, false, 'unresolved locks until reloaded and settled');
  assert.equal(decisionState({ ...pending, status: 'applying' }).allowed, false);
  assert.equal(decisionState({ ...pending, status: 'approved' }).allowed, false);
  assert.match(decisionState({ ...pending, isCurrent: false }).warning, /out of date/);
  assert.equal(canCancel(pending), true);
  assert.equal(canCancel({ status: 'approved' }), false);
  assert.equal(statusInfo('stale').label, 'Out of date (target changed)');
});

test('the decision payload carries the fingerprint of the request as loaded, and nothing else but an optional note', () => {
  const loaded = { _id: '1', status: 'pending', proposalFingerprint: 'a'.repeat(64), proposedValue: 'x' };
  assert.deepEqual(decisionBody(loaded), { proposalFingerprint: 'a'.repeat(64) });
  assert.deepEqual(decisionBody(loaded, '  reason  '), { proposalFingerprint: 'a'.repeat(64), note: 'reason' });
  assert.deepEqual(decisionBody(loaded, '   '), { proposalFingerprint: 'a'.repeat(64) });
});
