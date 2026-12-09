import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DANAMOJO_SCHEMES, DEFAULT_DANAMOJO_SCHEME, resolveDanamojoScheme, danamojoHref, chooseDanamojoProducts } from './danamojoProducts.mjs';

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

test('danamojoHref links any well-formed scheme slug to its own DanaMojo page; anything else to the plain page', () => {
  assert.equal(danamojoHref('guru-dakshina'), '/donate/online?scheme=guru-dakshina');
  assert.equal(danamojoHref('corpus'), '/donate/online?scheme=corpus');
  assert.equal(danamojoHref('a-new-admin-scheme'), '/donate/online?scheme=a-new-admin-scheme');
  assert.equal(danamojoHref(null), '/donate/online');
  assert.equal(danamojoHref('Bad Slug/<x>'), '/donate/online');
});

test('chooseDanamojoProducts: admin-set IDs win, then the built-in list, then General Donation', () => {
  const admin = chooseDanamojoProducts('anna-danam', { name: 'Anna Dānam', danamojoProductIds: [111, 222] });
  assert.equal(admin.productIds, '111,222');
  assert.equal(admin.source, 'admin');
  assert.equal(admin.title, 'Anna Dānam');
  assert.equal(admin.qrCode, 'NO', 'keeps the scheme\'s QR setting');

  const builtIn = chooseDanamojoProducts('anna-danam', { name: 'Anna Dānam' });
  assert.equal(builtIn.productIds, '7883,7884,7885');
  assert.equal(builtIn.source, 'built-in');

  assert.equal(chooseDanamojoProducts('anna-danam', null).productIds, '7883,7884,7885', 'Backend down -> built-in');
  assert.equal(chooseDanamojoProducts('corpus', null).productIds, '9448,7833');

  const newScheme = chooseDanamojoProducts('a-new-admin-scheme', { name: 'New', danamojoProductIds: [999] });
  assert.equal(newScheme.productIds, '999');
  assert.equal(newScheme.qrCode, 'YES');

  assert.equal(chooseDanamojoProducts('unknown', null).slug, 'general-donation');
  assert.equal(chooseDanamojoProducts('unknown', { name: 'X', danamojoProductIds: [] }).slug, 'general-donation');
  assert.equal(chooseDanamojoProducts('anna-danam', { danamojoProductIds: [0, -1, 'x'] }).source, 'built-in', 'junk IDs ignored');
});

test('/donate/online reads ?scheme= and passes that scheme\'s products, QR setting and layout to the widget', () => {
  assert.match(onlinePage, /chooseDanamojoProducts\(slug, apiScheme\)/);
  assert.match(onlinePage, /getDonationSchemeBySlug\(slug\)\.catch\(\(\) => null\)/);
  assert.match(onlinePage, /apiScheme\.status !== 'active'/);
  assert.match(onlinePage, /<DanamojoWidget productIds=\{scheme\.productIds\} qrCode=\{scheme\.qrCode\} layout=\{DANAMOJO_LAYOUT\} \/>/);
});
