import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDonateMode, resolveDanamojoNgoId, DEFAULT_DANAMOJO_NGO_ID, DANAMOJO_WIDGET_SRC } from './donationPaymentPages.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const widget = fs.readFileSync(path.join(__dirname, 'DanamojoWidget.jsx'), 'utf8');
const quickDonate = fs.readFileSync(path.join(__dirname, 'QuickDonate.jsx'), 'utf8');
const onlinePage = fs.readFileSync(path.join(__dirname, '../../../app/(public)/donate/online/page.js'), 'utf8');

test('danamojo is an accepted donate mode and the fallback for missing/unknown values', () => {
  assert.equal(resolveDonateMode('danamojo'), 'danamojo');
  assert.equal(resolveDonateMode(' DanaMojo '), 'danamojo');
  assert.equal(resolveDonateMode('checkout'), 'checkout');
  assert.equal(resolveDonateMode('danamojo-typo'), 'danamojo');
  assert.equal(resolveDonateMode(undefined), 'danamojo');
});

test('the DanaMojo NGO ID defaults to Vyoma\'s (1142) and only accepts digits', () => {
  assert.equal(DEFAULT_DANAMOJO_NGO_ID, '1142');
  assert.equal(resolveDanamojoNgoId(undefined), '1142');
  assert.equal(resolveDanamojoNgoId(''), '1142');
  assert.equal(resolveDanamojoNgoId('2045'), '2045');
  assert.equal(resolveDanamojoNgoId('0'), '1142');
  assert.equal(resolveDanamojoNgoId('1142" onload="x'), '1142');
  assert.equal(resolveDanamojoNgoId('abc'), '1142');
});

test('the widget uses DanaMojo\'s own script and container attributes from the dashboard embed code', () => {
  assert.equal(DANAMOJO_WIDGET_SRC, 'https://danamojo.org/dm/js/widget.js');
  assert.match(widget, /id="ngoContentContainer"/);
  assert.match(widget, /ingoid=\{NGO_ID\}/);
  assert.match(widget, /odisplay="product"/);
  assert.match(widget, /odisplaytab="once,monthly"/);
  assert.match(widget, /oqrcode=\{qrCode\}/);
  assert.match(widget, /olayout=\{layout\}/);
  assert.match(widget, /iproductid=\{productIds \|\| undefined\}/);
  assert.match(widget, /id="dmScriptContainer"/);
  assert.match(widget, /resolveDanamojoNgoId\(process\.env\.NEXT_PUBLIC_DANAMOJO_NGO_ID\)/);
});

test('the widget can only initialise on a fresh page load, so a second mount in the same tab reloads the page', () => {
  assert.match(widget, /if \(window\[LOADED_FLAG\]\) \{\s*window\.location\.reload\(\);/);
  // Defers script injection via setTimeout(..., 0) cleared on cleanup so React
  // StrictMode double-effect in dev never injects twice or triggers a reload loop.
  assert.match(widget, /const initTimer = setTimeout\(/);
  assert.match(widget, /clearTimeout\(initTimer\)/);
});

test('a widget that never renders shows a fallback with the bank-transfer option, after DanaMojo\'s own 20s', () => {
  assert.match(widget, /const FALLBACK_AFTER_MS = 20000;/);
  assert.match(widget, /\/donate#bank-transfer/);
});

test('danamojo mode: the Donate box links to /donate/online with a full page load (plain <a>, not next/link)', () => {
  assert.match(quickDonate, /if \(props\.schemeSlug \|\| QUICK_DONATE_MODE === 'danamojo'\) \{\s*return <QuickDonateDanamojo schemeSlug=\{props\.schemeSlug\} \/>;/);
  assert.match(quickDonate, /<a\s+href=\{danamojoHref\(schemeSlug\)\}/);
  assert.doesNotMatch(quickDonate, /<Link[^>]*href=\{danamojoHref/);
});

test('/donate/online hosts exactly one widget', () => {
  assert.equal((onlinePage.match(/<DanamojoWidget[ >]/g) || []).length, 1);
});

test('danamojo mode: each scheme card on /donate opens that scheme\'s DanaMojo page directly, with a Read more link', () => {
  const grid = fs.readFileSync(path.join(__dirname, 'SchemesGrid.jsx'), 'utf8');
  assert.match(grid, /const DIRECT_TO_DANAMOJO = resolveDonateMode\(process\.env\.NEXT_PUBLIC_DONATE_MODE\) === 'danamojo';/);
  assert.match(grid, /<a href=\{danamojoHref\(s\.slug\)\} className=\{DONATION_LINK_CLASS\}>/);
  assert.match(grid, /<a href=\{`\/donate\/\$\{s\.slug\}`\}/);
});

test('danamojo mode, like the old /donors/ page: the general Quick Donate box on /donate shows the Razorpay Indian/Foreign links (and the Annual Subscription Plan); scheme pages stay on DanaMojo', async () => {
  const { resolveQuickDonateMode, DEFAULT_PAYMENT_PAGE_URLS } = await import('./donationPaymentPages.mjs');
  assert.equal(resolveQuickDonateMode(undefined), 'razorpay');
  assert.equal(resolveQuickDonateMode(''), 'razorpay');
  assert.equal(resolveQuickDonateMode('danamojo'), 'danamojo');
  assert.equal(resolveQuickDonateMode('anything-else'), 'razorpay');
  assert.equal(DEFAULT_PAYMENT_PAGE_URLS.subscription, 'https://pages.razorpay.com/pl_NzykS36jImWiGD/view');
  assert.match(quickDonate, /QUICK_DONATE_MODE = resolveQuickDonateMode\(process\.env\.NEXT_PUBLIC_QUICK_DONATE\)/);
  assert.match(quickDonate, /href=\{PAYMENT_PAGE_URLS\.subscription\}/);
  // falls through to the Razorpay box when there is no scheme
  assert.match(quickDonate, /\r?\n  return <QuickDonatePaymentPages \/>;\r?\n\}/);
});
