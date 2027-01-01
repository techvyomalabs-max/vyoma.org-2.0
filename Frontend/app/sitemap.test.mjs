// Task 7L — regression coverage for app/sitemap.js's fix: it previously
// imported DONATION_SCHEMES directly and unconditionally from
// lib/mockData/donate, in every environment, regardless of
// NEXT_PUBLIC_API_BASE_URL -- unlike its own blog entries, already correctly
// sourced from the real, properly-gated getBlogPosts(). A production
// sitemap (submitted to search engines) would have listed permanently
// frozen mock donation-scheme URLs forever. Now uses getDonationSchemes()
// (lib/apiConfig.js-gated, same as every other service fixed in this task).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';

register('../lib/testSupport/aliasResolver.mjs', import.meta.url);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = fs.readFileSync(path.join(__dirname, 'sitemap.js'), 'utf8');

test('no longer imports DONATION_SCHEMES directly from mock data, unconditionally', () => {
  assert.ok(!SOURCE.includes("from '@/lib/mockData/donate'"), 'sitemap.js must not import mock donation data directly/unconditionally');
  assert.match(SOURCE, /import \{ getDonationSchemes \} from '@\/services\/donationService';/);
});

// Task 7V.2 — replaces Task 7S.1's `revalidate = 3600` with force-dynamic:
// `revalidate` alone still let Next.js statically generate this route
// during `next build`, and this file's own deliberate re-throw of a genuine
// misconfiguration error (see below) then crashed the entire production
// build the moment NEXT_PUBLIC_API_BASE_URL was genuinely unset -- confirmed
// by direct testing. force-dynamic defers generation to request time, same
// as every other page in this fix lineage, so the build can never fail
// because of this file.
test("declares export const dynamic = 'force-dynamic' (the build must never fail because of this file)", () => {
  assert.match(SOURCE, /export const dynamic = ['"]force-dynamic['"];/, 'sitemap.js must defer generation to request time so a missing/unreachable backend cannot fail `next build`');
});

const ORIGINAL_ENV = { NODE_ENV: process.env.NODE_ENV, NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL };
const ORIGINAL_FETCH = global.fetch;

function setEnv(overrides) {
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeEach(() => setEnv(ORIGINAL_ENV));
afterEach(() => {
  setEnv(ORIGINAL_ENV);
  global.fetch = ORIGINAL_FETCH;
});

test('valid production API configuration: the generated sitemap includes real donation-scheme and blog-post URLs, never mock ones', async (t) => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  global.fetch = async (url) => {
    if (url.includes('/public/donation-schemes')) {
      return { ok: true, status: 200, json: async () => ({ success: true, data: [{ slug: 'real-scheme-from-backend' }] }) };
    }
    if (url.includes('/public/blog')) {
      return { ok: true, status: 200, json: async () => ({ success: true, data: [{ slug: 'real-post-from-backend', publishedAt: '2026-01-01T00:00:00.000Z' }], meta: { page: 1, limit: 50, total: 1 } }) };
    }
    throw new Error(`unexpected fetch in test: ${url}`);
  };

  const sitemap = (await import(`./sitemap.js?t=${t.name.length}-${Date.now()}`)).default;
  const entries = await sitemap();

  const schemeUrls = entries.filter((e) => e.url.startsWith('https://vyoma.org/donate/') && e.url !== 'https://vyoma.org/donate/');
  assert.deepEqual(schemeUrls.map((e) => e.url), ['https://vyoma.org/donate/real-scheme-from-backend']);

  const blogUrls = entries.filter((e) => e.url.startsWith('https://vyoma.org/blog/'));
  assert.deepEqual(blogUrls.map((e) => e.url), ['https://vyoma.org/blog/real-post-from-backend']);
});

test('production with missing API configuration: sitemap generation throws rather than silently publishing mock donation-scheme URLs', async (t) => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: undefined });
  global.fetch = () => {
    throw new Error('must not be called');
  };
  const sitemap = (await import(`./sitemap.js?t=${t.name.length}-${Date.now()}`)).default;
  await assert.rejects(() => sitemap(), /NEXT_PUBLIC_API_BASE_URL/);
});

test('network failure never publishes a partial list of active content', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  global.fetch = async () => { throw new Error('offline'); };
  await assert.rejects((await import('./sitemap.js')).default(), (err) => err.networkError === true);
});

test('unexpected programming error (reachable backend, real 500 response): re-thrown, never silently swallowed', async (t) => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1' });
  global.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({ success: false, message: 'Internal Server Error' }),
  });

  const sitemap = (await import(`./sitemap.js?t=${t.name.length}-${Date.now()}`)).default;
  await assert.rejects(() => sitemap(), (err) => {
    assert.equal(err.status, 500);
    assert.equal(err.networkError, undefined, 'a real HTTP error response must never be mistaken for a network failure');
    return true;
  });
});

test('all public routes are accounted for and live changes work beyond the first 50 posts', async () => {
  setEnv({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'https://api.vyoma.org/api/v1', DRAFT_MODE_SECRET: 'test' });
  const { setMockDraftModeEnabled } = await import('../lib/testSupport/mockNextHeaders.mjs');
  const sitemap = (await import('./sitemap.js')).default;
  const posts = Array.from({ length: 51 }, (_, n) => ({ slug: 'post-' + n }));
  const schemes = [{ slug: 'school' }];
  global.fetch = async (address) => {
    const url = new URL(address);
    assert.equal(url.searchParams.has('previewSecret'), false);
    const page = Number(url.searchParams.get('page'));
    const payload = page
      ? { data: posts.slice((page - 1) * 50, page * 50), meta: { page, limit: 50, total: posts.length } }
      : { data: schemes };
    return { ok: true, status: 200, json: async () => ({ success: true, ...payload }) };
  };
  setMockDraftModeEnabled(true);
  try {
    const paths = async () => (await sitemap()).map(e => new URL(e.url).pathname);
    const before = await paths();
    const excluded = ['/people', '/credibility/audit-reports', '/donate/online', '/media/resources', '/search'];
    const routes = fs.readdirSync(path.join(__dirname, '(public)'), { recursive: true })
      .map(f => f.split(path.sep).join('/'))
      .filter(f => /(^|\/)page\.js$/.test(f) && !f.includes('['))
      .map(f => '/' + f.replace(/\/?page\.js$/, ''))
      .filter(route => !excluded.includes(route));
    assert.deepEqual(before.filter(u => !/^\/(donate|blog)\//.test(u)).sort(), routes.sort());
    assert.ok(before.includes('/blog/post-50') && before.includes('/donate/school'));
    posts.shift();
    schemes.splice(0, 1, { slug: 'library' });
    const next = await paths();
    assert.ok(!next.includes('/blog/post-0') && !next.includes('/donate/school'));
    assert.ok(next.includes('/donate/library'));
    posts.push({ slug: 'post-51' });
    assert.ok((await paths()).includes('/blog/post-51'));
    posts.push({ slug: 'post-51' });
    await assert.rejects(paths(), /Duplicate/);
  } finally {
    setMockDraftModeEnabled(false);
  }
});
