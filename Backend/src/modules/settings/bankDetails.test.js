// BUG-05: the shared bank-detail rules (bankDetails.js) and the Finance
// change-request target that uses them (approvals/approvalTargets.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANK_ACCOUNT_KEYS, BANK_DETAIL_KEYS, BANK_NAME_KEYS, normalizeBankDetail } from './bankDetails.js';
import { validateProposal } from '../approvals/approvalTargets.js';

test('the domestic and FCRA accounts keep separate fields, names first and unchanged', () => {
  assert.deepEqual([...BANK_NAME_KEYS], ['indiaAccountName', 'indiaBankName', 'fcraAccountName', 'fcraBankName']);
  assert.deepEqual([...BANK_ACCOUNT_KEYS], ['indiaAccountNumber', 'indiaBranch', 'indiaIfsc', 'fcraAccountNumber', 'fcraBranch', 'fcraIfsc', 'fcraSwift']);
  assert.equal(BANK_DETAIL_KEYS.length, 11);
});

test('normalizeBankDetail accepts and normalises valid formats', () => {
  assert.deepEqual(normalizeBankDetail('indiaAccountNumber', ' 1234 5678 9012 '), { ok: true, value: '123456789012' });
  assert.deepEqual(normalizeBankDetail('indiaIfsc', 'abcd0123456'), { ok: true, value: 'ABCD0123456' });
  assert.deepEqual(normalizeBankDetail('fcraSwift', 'testinbb'), { ok: true, value: 'TESTINBB' });
  assert.deepEqual(normalizeBankDetail('fcraSwift', 'TESTINBBXXX'), { ok: true, value: 'TESTINBBXXX' });
  assert.deepEqual(normalizeBankDetail('fcraBranch', '  New Delhi Main  '), { ok: true, value: 'New Delhi Main' });
  assert.deepEqual(normalizeBankDetail('indiaBranch', ''), { ok: true, value: null });
  assert.deepEqual(normalizeBankDetail('indiaIfsc', null), { ok: true, value: null });
});

test('normalizeBankDetail refuses bad formats without echoing the value, and never handles name keys', () => {
  for (const [key, value] of [
    ['indiaAccountNumber', '12AB34'],
    ['indiaAccountNumber', '12345'],
    ['indiaAccountNumber', '1'.repeat(21)],
    ['indiaIfsc', 'ABCD1234567'],
    ['fcraIfsc', 'ABC0123456'],
    ['fcraSwift', 'TESTIN'],
    ['fcraSwift', 'TESTINBB1'],
    ['fcraAccountNumber', 12345678],
    ['indiaBranch', 'x'.repeat(201)],
  ]) {
    const result = normalizeBankDetail(key, value);
    assert.equal(result.ok, false, `${key}=${value}`);
    assert.doesNotMatch(result.error, new RegExp(String(value).slice(0, 6)));
  }
  assert.equal(normalizeBankDetail('indiaAccountName', 'x').ok, false);
});

test('Finance change requests: new fields validated, blank new fields allowed, name-field rules unchanged', () => {
  const full = {
    indiaAccountName: 'Foundation',
    indiaBankName: 'Bank',
    indiaAccountNumber: '',
    indiaBranch: '',
    indiaIfsc: 'abcd0123456',
    fcraAccountName: 'Foundation',
    fcraBankName: 'FCRA Bank',
    fcraAccountNumber: '',
    fcraBranch: '',
    fcraIfsc: '',
    fcraSwift: '',
  };
  const ok = validateProposal('finance.donation-bank-details', full);
  assert.equal(ok.ok, true, ok.reason);
  assert.equal(ok.value.indiaIfsc, 'ABCD0123456');
  assert.equal(ok.value.fcraSwift, null);
  assert.equal(ok.value.indiaAccountName, 'Foundation');

  const badIfsc = validateProposal('finance.donation-bank-details', { ...full, indiaIfsc: 'NOPE' });
  assert.equal(badIfsc.ok, false);
  assert.doesNotMatch(badIfsc.reason, /NOPE/);

  // Existing rule kept: a blank NAME is still refused (null clears it).
  assert.equal(validateProposal('finance.donation-bank-details', { ...full, indiaBankName: '' }).ok, false);
  assert.equal(validateProposal('finance.donation-bank-details', { ...full, indiaBankName: null }).ok, true);
  assert.equal(validateProposal('finance.donation-bank-details', { ...full, unknownField: 'x' }).ok, false);
});
