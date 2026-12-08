import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PAYMENT_PAGE_URLS, resolveDonateMode, resolvePaymentPageUrl } from './donationPaymentPages.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const quickDonate = fs.readFileSync(path.join(__dirname, 'QuickDonate.jsx'), 'utf8');

test('defaults to the original vyoma.org Payment Pages (Indian/80G and Foreign/FCRA)', () => {
  assert.equal(DEFAULT_PAYMENT_PAGE_URLS.india, 'https://pages.razorpay.com/pl_NfPR7nCZCLOj6m/view');
  assert.equal(DEFAULT_PAYMENT_PAGE_URLS.foreign, 'https://pages.razorpay.com/pl_NpHy5BACaUHqnH/view');
});

test('payment-pages is the default mode; only an explicit "checkout" turns the on-site form on', () => {
  assert.equal(resolveDonateMode(undefined), 'payment-pages');
  assert.equal(resolveDonateMode(''), 'payment-pages');
  assert.equal(resolveDonateMode('payment-pages'), 'payment-pages');
  assert.equal(resolveDonateMode('something-else'), 'payment-pages');
  assert.equal(resolveDonateMode('checkout'), 'checkout');
  assert.equal(resolveDonateMode(' Checkout '), 'checkout');
});

test('a configured page URL is used only when it is an https Razorpay-hosted link', () => {
  const fallback = DEFAULT_PAYMENT_PAGE_URLS.india;
  assert.equal(resolvePaymentPageUrl('', fallback), fallback);
  assert.equal(resolvePaymentPageUrl(undefined, fallback), fallback);
  assert.equal(resolvePaymentPageUrl('https://pages.razorpay.com/pl_TEST123/view', fallback), 'https://pages.razorpay.com/pl_TEST123/view');
  assert.equal(resolvePaymentPageUrl('https://rzp.io/l/abc', fallback), 'https://rzp.io/l/abc');
  assert.equal(resolvePaymentPageUrl('http://pages.razorpay.com/pl_X/view', fallback), fallback);
  assert.equal(resolvePaymentPageUrl('https://evil.example.com/pl_X', fallback), fallback);
  assert.equal(resolvePaymentPageUrl('https://pages.razorpay.com.evil.example/x', fallback), fallback);
  assert.equal(resolvePaymentPageUrl('not a url', fallback), fallback);
});

test('QuickDonate reads the env values literally (Next inlines NEXT_PUBLIC_* only when written out in full)', () => {
  assert.match(quickDonate, /resolveDonateMode\(process\.env\.NEXT_PUBLIC_DONATE_MODE\)/);
  assert.match(quickDonate, /process\.env\.NEXT_PUBLIC_RAZORPAY_PAGE_URL_INDIA/);
  assert.match(quickDonate, /process\.env\.NEXT_PUBLIC_RAZORPAY_PAGE_URL_FOREIGN/);
});

test('the Payment Page buttons open Razorpay in a new tab without leaking the opener', () => {
  assert.match(quickDonate, /target="_blank"/);
  assert.match(quickDonate, /rel="noopener noreferrer"/);
});
