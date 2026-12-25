// Regression coverage for withdrawing Audit Reports from the public website
// while keeping its CMS content. Root cause of the original report: the
// admin "Visible" checkbox only sets `active: false` on individual list
// items, so it could never remove the hardcoded nav entry, the page shell
// (hero + CTA rendered regardless of items) or the Audit Reports tile that
// the migration appended to the stored CREDIBILITY_SECTIONS grid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isHiddenCredibilityPath, HIDDEN_CREDIBILITY_PATHS } from '../../../lib/navConfig.js';
import { credibilityContentToSearchEntries } from '../../../lib/searchAdapters.js';
import { SEARCH_REGISTRY } from '../../../lib/searchRegistry.js';
import { toActiveContentArray } from '../../../lib/contentArrays.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '../../..');
const read = (relative) => fs.readFileSync(path.join(FRONTEND_DIR, relative), 'utf8');

const doc = (title) => ({ title, body: '', document: { url: `https://example.test/${encodeURIComponent(title)}.pdf` }, active: true });

// Disposable fixture shaped like the stored Credibility Content document
// after the Audit Reports migration (6 tiles, including Audit Reports).
const FIXTURE = {
  CREDIBILITY_SECTIONS: [
    { title: 'Collaterals', href: '/credibility/collaterals', cta: 'View', body: '', active: true },
    { title: 'Annual Reports', href: '/credibility/annual-reports', cta: 'View', body: '', active: true },
    { title: 'Social Impact Report', href: '/credibility/social-impact-report', cta: 'View', body: '', active: true },
    { title: 'Compliances & Registrations', href: '/credibility/compliances-registrations', cta: 'View', body: '', active: true },
    { title: 'Awards & Recognition', href: '/credibility/awards-recognition', cta: 'View', body: '', active: true },
    { title: 'Audit Reports', href: '/credibility/audit-reports/', cta: 'View', body: '', active: true },
  ],
  COLLATERALS_ITEMS: [doc('Brochure')],
  ANNUAL_REPORTS_ITEMS: [doc('Annual Report 2024-25')],
  AUDIT_REPORTS_ITEMS: [doc('Audit Report 2021-22'), doc('Audit Report 2020-21')],
  SOCIAL_IMPACT_ITEMS: [doc('Social Impact FY25')],
  COMPLIANCES_ITEMS: [doc('80G Certificate')],
  AWARDS_ITEMS: [{ title: 'Award A', active: true }],
};

test('landing grid filter drops only the Audit Reports tile and keeps the other five in order', () => {
  const visible = toActiveContentArray(FIXTURE.CREDIBILITY_SECTIONS).filter((s) => !isHiddenCredibilityPath(s.href));
  assert.deepEqual(
    visible.map((s) => s.title),
    ['Collaterals', 'Annual Reports', 'Social Impact Report', 'Compliances & Registrations', 'Awards & Recognition']
  );
  // The source data itself is not mutated (nothing is deleted).
  assert.equal(FIXTURE.CREDIBILITY_SECTIONS.length, 6);
});

test('credibility/page.js applies the hidden-path filter to the stored grid', () => {
  const source = read('app/(public)/credibility/page.js');
  assert.match(source, /import \{ isHiddenCredibilityPath \} from '@\/lib\/navConfig';/);
  assert.match(source, /toActiveContentArray\(SECTIONS_ALL\)\.filter\(\(s\) => !isHiddenCredibilityPath\(s\.href\)\)/);
});

test('audit-reports route redirects to /credibility and renders no empty section shell', () => {
  const source = read('app/(public)/credibility/audit-reports/page.js');
  assert.match(source, /import \{ redirect \} from 'next\/navigation';/);
  assert.match(source, /redirect\('\/credibility'\);/);
  assert.doesNotMatch(source, /permanentRedirect/, 'must stay a temporary redirect so the page can be restored');
  assert.doesNotMatch(source, /DocBlocks|PageHero|CtaStrip|getCredibilityContent/);
  assert.match(source, /index: false/);
});

test('next.config.mjs issues a temporary routing-level redirect for every hidden Credibility path', async () => {
  const { default: nextConfig } = await import('../../../next.config.mjs');
  const rules = await nextConfig.redirects();
  for (const hidden of HIDDEN_CREDIBILITY_PATHS) {
    const rule = rules.find((r) => r.source === hidden);
    assert.ok(rule, `expected a redirect rule for ${hidden}`);
    assert.equal(rule.destination, '/credibility');
    assert.equal(rule.permanent, false);
  }
  // No other Credibility route is redirected.
  assert.equal(rules.filter((r) => r.source.startsWith('/credibility')).length, HIDDEN_CREDIBILITY_PATHS.length);
});

test('site search no longer indexes Audit Reports (static registry or CMS items); other Credibility lists still indexed', () => {
  assert.equal(SEARCH_REGISTRY.some((e) => isHiddenCredibilityPath(e.path)), false);
  const entries = credibilityContentToSearchEntries(FIXTURE);
  assert.equal(entries.some((e) => isHiddenCredibilityPath(e.href) || /Audit Report/.test(e.title)), false);
  for (const href of [
    '/credibility/collaterals',
    '/credibility/annual-reports',
    '/credibility/social-impact-report',
    '/credibility/compliances-registrations',
    '/credibility/awards-recognition',
  ]) {
    assert.ok(entries.some((e) => e.href === href), `expected search entries for ${href}`);
  }
});

test('sitemap does not list the withdrawn route', () => {
  assert.doesNotMatch(read('app/sitemap.js'), /\/credibility\/audit-reports/);
});

test('CMS editing for Audit Reports is preserved (admin section and data key unchanged)', () => {
  const admin = read('app/admin/content/credibility/page.js');
  assert.match(admin, /key: 'AUDIT_REPORTS_ITEMS', label: 'Audit Reports'/);
  assert.match(admin, /Form: DocListForm \},\s*\n?\s*\{ key: 'AWARDS_ITEMS'/);
});
