// DON-01/DON-03/DON-04 regression coverage. CorpusDonateWidget.jsx is a
// client component with real JSX and no rendering harness in this project
// (see QuickDonate.validation.test.mjs's own header comment for the same
// already-established source-assertion precedent).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'CorpusDonateWidget.jsx'), 'utf8');

test('DON-01: only INR is treated as a currency with a real, approved preset amount -- no conversion rate is invented for the other 13 currencies', () => {
  assert.match(source, /const isAmountCurrencySupported = \(code\) => code === 'INR';/);
});

test('DON-01: switching to an unsupported currency hides the preset/custom-amount/Total UI and shows an honest "not available" message instead of a fabricated amount', () => {
  assert.match(source, /\{amountSupported \? \(/);
  assert.match(source, /aren&apos;t available online yet/);
  assert.doesNotMatch(source, /\{fmt\(amount\)\}.*amountSupported\s*\?\s*false/s);
});

test('DON-03/DON-04: the Donate Now button is explicitly disabled (no real Corpus Fund payment integration exists yet) and its label makes that state clear -- never a clickable button that silently does nothing', () => {
  assert.match(source, /<Button variant="solid" size="lg" className="w-full" disabled>/);
  assert.match(source, /\{amountSupported \? 'Coming soon' : 'Select a supported currency'\}/);
  assert.match(source, /Online Corpus Fund payment is not yet available\./);
});

test('existing currency list, presets, donate-once/monthly toggle, stepper, and gift checkbox are unchanged', () => {
  assert.match(source, /const CURRENCIES = \[/);
  assert.match(source, /const PRESETS = \[2500, 5000, 10000, 25000\];/);
  assert.match(source, /'once', 'Donate Once'/);
  assert.match(source, /'monthly', 'Donate Monthly'/);
  assert.match(source, /const step = \(d\) => setAmount\(\(a\) => Math\.max\(0, a \+ d\)\);/);
  assert.match(source, /Gift a Donation/);
});
