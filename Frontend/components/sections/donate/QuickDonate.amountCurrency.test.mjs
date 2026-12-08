// DON-05/DON-06 regression coverage. QuickDonate.jsx is a client component
// with real JSX and no rendering harness in this project (see
// QuickDonate.validation.test.mjs's own header comment for the same
// already-established source-assertion precedent); sanitizeAmountInput is
// pure and JSX-free, so it gets real behavioral coverage by extracting its
// exact source text and executing it directly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'QuickDonate.jsx'), 'utf8');

function extractRealFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} not found`);
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  let i = braceStart;
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  const body = source.slice(start, i + 1);
  // eslint-disable-next-line no-eval -- deliberate: executing the real,
  // verbatim-extracted source text as real code, not a re-implementation.
  return (0, eval)(`(${body})`);
}

const sanitizeAmountInput = extractRealFunction('sanitizeAmountInput');

test('DON-06: sanitizeAmountInput strips a leading zero (the "0500" bug) but keeps a bare "0"', () => {
  assert.equal(sanitizeAmountInput('0500'), '500');
  assert.equal(sanitizeAmountInput('00'), '0');
  assert.equal(sanitizeAmountInput('0'), '0');
  assert.equal(sanitizeAmountInput('5000'), '5000');
});

test('DON-06: sanitizeAmountInput allows a fully-cleared field (empty string), never forcing it back to "0"', () => {
  assert.equal(sanitizeAmountInput(''), '');
});

test('DON-06: sanitizeAmountInput strips any non-digit character (no negative sign, decimal point, or letters)', () => {
  assert.equal(sanitizeAmountInput('-50'), '50');
  assert.equal(sanitizeAmountInput('12.5'), '125');
  assert.equal(sanitizeAmountInput('abc123'), '123');
});

test('DON-05: the INR preset buttons and the custom amount input are only rendered for the Indian/80G path -- the foreign/NRI path never shows a misleadingly-labeled "$" amount for numbers that have no approved USD equivalent', () => {
  const presetsBlockStart = source.indexOf("{path === 'india' && (");
  assert.notEqual(presetsBlockStart, -1);
  const presetsBlockEnd = source.indexOf('{schemeSlug && path === ', presetsBlockStart);
  const presetsBlock = source.slice(presetsBlockStart, presetsBlockEnd);
  assert.match(presetsBlock, /PRESETS\.map/);
  assert.match(presetsBlock, /aria-label="Donation amount"/);
});

test('DON-06: the amount field is a sanitized text input (inputMode="numeric"), not a raw type="number" input, and is controlled by amountInput state', () => {
  assert.match(source, /type="text"\s*\n\s*inputMode="numeric"\s*\n\s*aria-label="Donation amount"\s*\n\s*value=\{amountInput\}\s*\n\s*onChange=\{\(e\) => setAmountInput\(sanitizeAmountInput\(e\.target\.value\)\)\}/);
  assert.doesNotMatch(source, /<input\s+type="number"/);
});

test('DON-06: initialAmount (from the URL) seeds the starting amount, falling back to the existing 2500 default when absent/invalid', () => {
  // The on-site checkout lives in QuickDonateCheckout (used when
  // NEXT_PUBLIC_DONATE_MODE=checkout); the exported QuickDonate passes all
  // props through to it, so initialAmount still arrives.
  assert.match(source, /function QuickDonateCheckout\(\{ schemeSlug = null, initialAmount = null \}\)/);
  assert.match(source, /<QuickDonateCheckout \{\.\.\.props\} \/>/);
  assert.match(source, /Number\.isFinite\(initialAmount\) && initialAmount > 0 \? String\(initialAmount\) : '2500'/);
});

test('DON-06: choosing a scheme from the generic /donate page carries the current amount forward via the URL before scrolling to the scheme picker', () => {
  const body = source.slice(source.indexOf('if (!schemeSlug) {'), source.indexOf("router.push('/donate#bank-transfer')"));
  assert.match(body, /router\.replace\(`\/donate\?amount=\$\{amount\}`, \{ scroll: false \}\);/);
  assert.match(body, /document\.getElementById\('schemes'\)\?\.scrollIntoView\(\{ behavior: 'smooth' \}\);/);
});
