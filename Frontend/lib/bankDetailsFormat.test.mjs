// BUG-05: optional donation bank account details (Admin form rules and the
// Donate page rows). Mirrors Backend/src/modules/settings/bankDetails.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BANK_ACCOUNT_FIELDS, bankDetailFormatError, bankAccountRows } from './bankDetailsFormat.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('the Admin fields match the backend keys, domestic and FCRA kept separate', () => {
  const backend = fs.readFileSync(path.join(__dirname, '..', '..', 'Backend', 'src', 'modules', 'settings', 'bankDetails.js'), 'utf8');
  for (const [key] of BANK_ACCOUNT_FIELDS) assert.ok(backend.includes(`'${key}'`), key);
  assert.deepEqual(BANK_ACCOUNT_FIELDS.map(([k]) => k), ['indiaAccountNumber', 'indiaBranch', 'indiaIfsc', 'fcraAccountNumber', 'fcraBranch', 'fcraIfsc', 'fcraSwift']);
  const approval = fs.readFileSync(path.join(__dirname, 'approvalWorkflow.js'), 'utf8');
  for (const [key] of BANK_ACCOUNT_FIELDS) assert.ok(approval.includes(`'${key}'`), `Finance proposal editor offers ${key}`);
});

test('format errors', () => {
  assert.equal(bankDetailFormatError('indiaAccountNumber', ''), null);
  assert.equal(bankDetailFormatError('indiaAccountNumber', '1234 5678 9012'), null);
  assert.match(bankDetailFormatError('indiaAccountNumber', '12AB'), /6 to 20 digits/);
  assert.equal(bankDetailFormatError('indiaIfsc', 'abcd0123456'), null);
  assert.match(bankDetailFormatError('indiaIfsc', 'ABCD1234567'), /IFSC/);
  assert.equal(bankDetailFormatError('fcraSwift', 'TESTINBB'), null);
  assert.match(bankDetailFormatError('fcraSwift', 'TEST'), /SWIFT/);
  assert.equal(bankDetailFormatError('fcraBranch', 'Any branch text'), null);
});

test('Donate page: nothing entered keeps today\'s single "Provided on request" row for each account', () => {
  assert.deepEqual(bankAccountRows({ indiaAccountName: 'A', indiaBankName: 'B' }, 'india'), [{ label: 'Branch & IFSC', value: null }]);
  assert.deepEqual(bankAccountRows({}, 'fcra'), [{ label: 'Branch & SWIFT', value: null }]);
  assert.deepEqual(bankAccountRows(undefined, 'india'), [{ label: 'Branch & IFSC', value: null }]);
});

test('Donate page: entered details are shown per field, missing ones as "Provided on request", accounts independent', () => {
  const bank = { indiaAccountNumber: '123456789012', indiaIfsc: 'ABCD0123456', fcraSwift: 'TESTINBB' };
  assert.deepEqual(bankAccountRows(bank, 'india'), [
    { label: 'Account number', value: '123456789012' },
    { label: 'Branch', value: null },
    { label: 'IFSC', value: 'ABCD0123456' },
  ]);
  assert.deepEqual(bankAccountRows(bank, 'fcra'), [
    { label: 'Account number', value: null },
    { label: 'Branch', value: null },
    { label: 'IFSC', value: null },
    { label: 'SWIFT', value: 'TESTINBB' },
  ]);
  const page = fs.readFileSync(path.join(__dirname, '..', 'app', '(public)', 'donate', 'page.js'), 'utf8');
  assert.match(page, /bankAccountRows\(bank, 'india'\)/);
  assert.match(page, /bankAccountRows\(bank, 'fcra'\)/);
  assert.match(page, /\{row\.value \|\| 'Provided on request'\}/);
});
