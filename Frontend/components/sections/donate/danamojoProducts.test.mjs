import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DANAMOJO_SCHEMES, DEFAULT_DANAMOJO_SCHEME, resolveDanamojoScheme, danamojoHref } from './danamojoProducts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const onlinePage = fs.readFileSync(path.join(__dirname, '../../../app/(public)/donate/online/page.js'), 'utf8');

// The site's donation-scheme slugs (public API, Dec 2026) + the old /corpus/ page.
const SITE_SCHEMES = [
  'guru-dakshina', 'vidya-danam', 'grantha-danam', 'vidyarthi-nidhi', 'sabha-ujjivanam',
  'anna-danam', 'bala-gurukulam', 'events-and-projects', 'general-donation',
];

test('every donation scheme on the site, and the Corpus Fund, has DanaMojo products', () => {
  for (const slug of [...SITE_SCHEMES, 'corpus']) {
    const s = DANAMOJO_SCHEMES[slug];
    assert.ok(s, `missing ${slug}`);
    assert.ok(s.products.length > 0, `${slug} has no products`);
    assert.ok(s.products.every((id) => Number.isInteger(id) && id > 0), `${slug} has a non-numeric product id`);
    assert.ok(['YES', 'NO'].includes(s.qrCode));
  }
});

test('the product lists match the old vyoma.org pages (spot checks)', () => {
  assert.deepEqual(DANAMOJO_SCHEMES['guru-dakshina'].products, [7873]);
  assert.deepEqual(DANAMOJO_SCHEMES['general-donation'].products, [7832]);
  assert.deepEqual(DANAMOJO_SCHEMES.corpus.products, [9448, 7833]);
  assert.deepEqual(DANAMOJO_SCHEMES['anna-danam'].products, [7883, 7884, 7885]);
  assert.equal(DANAMOJO_SCHEMES['vidya-danam'].products.length, 42);
  assert.equal(DANAMOJO_SCHEMES['grantha-danam'].products.length, 22);
});

test('resolveDanamojoScheme returns a comma-separated id list, and falls back to General Donation', () => {
  assert.equal(resolveDanamojoScheme('sabha-ujjivanam').productIds, '7886,7887,7888,7889,7890');
  assert.equal(resolveDanamojoScheme('guru-dakshina').qrCode, 'YES');
  assert.equal(DEFAULT_DANAMOJO_SCHEME, 'general-donation');
  for (const bad of [undefined, '', 'unknown', 'constructor', '__proto__', '<script>']) {
    assert.equal(resolveDanamojoScheme(bad).slug, 'general-donation', String(bad));
  }
});

test('danamojoHref links a known scheme to its own DanaMojo page, anything else to the plain page', () => {
  assert.equal(danamojoHref('guru-dakshina'), '/donate/online?scheme=guru-dakshina');
  assert.equal(danamojoHref('corpus'), '/donate/online?scheme=corpus');
  assert.equal(danamojoHref(null), '/donate/online');
  assert.equal(danamojoHref('unknown'), '/donate/online');
});

test('/donate/online reads ?scheme= and passes that scheme\'s products, QR setting and layout to the widget', () => {
  assert.match(onlinePage, /resolveDanamojoScheme\(/);
  assert.match(onlinePage, /<DanamojoWidget productIds=\{scheme\.productIds\} qrCode=\{scheme\.qrCode\} layout=\{DANAMOJO_LAYOUT\} \/>/);
});
