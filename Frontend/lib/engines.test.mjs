import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectEdgeRequest } from './securityWaf.js';
import {
  parseUpstreamPool,
  selectOrderedNodes,
  recordNodeFailure,
  recordNodeSuccess,
  coalesceInflight,
  getCachedEntry,
  setCachedGet,
  setFrontendCacheEnabled,
  isFrontendCacheEnabled,
  syncBackendCacheHeaders,
  clearFrontendCache,
  resetBalancerState,
} from './upstreamBalancer.js';
import { websiteJsonLd, faqPageJsonLd } from './seo.js';
import { apiRequest, toFastSsrBase } from '../services/apiClient.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORIGINAL_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
  API_UPSTREAM_POOL: process.env.API_UPSTREAM_POOL,
};
const ORIGINAL_FETCH = global.fetch;

beforeEach(() => {
  resetBalancerState();
});

afterEach(() => {
  for (const [k, v] of Object.entries(ORIGINAL_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  global.fetch = ORIGINAL_FETCH;
});

test('Edge WAF: blocks scanner probes, traversal, XSS, SQLi, and NoSQL operator URLs while allowing clean traffic', () => {
  assert.equal(inspectEdgeRequest('/.env', '').blocked, true);
  assert.equal(inspectEdgeRequest('/wp-admin/install.php', '').blocked, true);
  assert.equal(inspectEdgeRequest('/../../etc/passwd', '').blocked, true);
  assert.equal(inspectEdgeRequest('/search', '?q=<script>alert(1)</script>').blocked, true);
  assert.equal(inspectEdgeRequest('/search', '?q=1 UNION SELECT * FROM users').blocked, true);
  assert.equal(inspectEdgeRequest('/api/search-suggest', '?q=$where=1').blocked, true);

  assert.equal(inspectEdgeRequest('/about/core-team', '').blocked, false);
  assert.equal(inspectEdgeRequest('/search', '?q=sanskrit+courses').blocked, false);
});

test('Upstream Load Balancer: distributes across pool, opens circuit after 3 failures, and fails over automatically', async () => {
  process.env.NODE_ENV = 'production';
  process.env.NEXT_PUBLIC_API_BASE_URL = 'https://node1.vyoma.org/api/v1';
  process.env.API_UPSTREAM_POOL = 'https://node1.vyoma.org/api/v1, https://node2.vyoma.org/api/v1';

  const pool = parseUpstreamPool('https://node1.vyoma.org/api/v1');
  assert.deepEqual(pool, ['https://node1.vyoma.org/api/v1', 'https://node2.vyoma.org/api/v1']);

  // Trigger circuit breaker on node1
  recordNodeFailure('https://node1.vyoma.org/api/v1');
  recordNodeFailure('https://node1.vyoma.org/api/v1');
  recordNodeFailure('https://node1.vyoma.org/api/v1');
  recordNodeSuccess('https://node2.vyoma.org/api/v1', 20);

  const ordered = selectOrderedNodes(pool);
  assert.equal(ordered[0], 'https://node2.vyoma.org/api/v1', 'healthy node2 must be prioritized when node1 circuit is open');

  const calledUrls = [];
  global.fetch = async (url) => {
    calledUrls.push(url);
    if (url.startsWith('https://node1')) throw new Error('node1 down');
    return { ok: true, status: 200, json: async () => ({ success: true, data: { ok: true } }) };
  };

  const data = await apiRequest('/public/about');
  assert.equal(data.ok, true);
  assert.equal(calledUrls[0], 'https://node2.vyoma.org/api/v1/public/about');
});

test('Upstream Balancer singleflight: coalesces concurrent identical calls into one upstream fetch', async () => {
  let executions = 0;
  const loader = async () => {
    executions += 1;
    await new Promise((r) => setTimeout(r, 15));
    return 'shared-result';
  };

  const results = await Promise.all([
    coalesceInflight('key-1', loader),
    coalesceInflight('key-1', loader),
    coalesceInflight('key-1', loader),
  ]);

  assert.equal(executions, 1);
  assert.deepEqual(results, ['shared-result', 'shared-result', 'shared-result']);
});

test('SEO & GEO structured data & crawler manifests are properly configured', () => {
  const siteLd = websiteJsonLd();
  assert.equal(siteLd['@type'], 'WebSite');
  assert.equal(siteLd.potentialAction['@type'], 'SearchAction');
  assert.match(siteLd.potentialAction.target, /\/search\?q=\{search_term_string\}/);

  const faqLd = faqPageJsonLd([
    {
      group: 'Donations',
      items: [
        { q: 'Are donations 80G exempt?', a: 'Yes, Vyoma is 80G registered.', active: true },
        { q: 'Draft Q', a: 'Hidden', active: false },
      ],
    },
  ]);
  assert.equal(faqLd['@type'], 'FAQPage');
  assert.equal(faqLd.mainEntity.length, 1);
  assert.equal(faqLd.mainEntity[0].name, 'Are donations 80G exempt?');

  const robotsSrc = fs.readFileSync(path.join(__dirname, '..', 'app', 'robots.js'), 'utf8');
  assert.match(robotsSrc, /OAI-SearchBot/);
  assert.match(robotsSrc, /PerplexityBot/);
  assert.match(robotsSrc, /\/llms\.txt/);
  assert.match(robotsSrc, /sitemap\.xml/);
});

test('Frontend SWR Cache Engine & loopback fast-path: caches fresh/stale, syncs backend epoch/toggle, and rewrites localhost SSR', () => {
  setCachedGet('key-fast', { ok: true }, 1000);
  const freshHit = getCachedEntry('key-fast', 20_000);
  assert.equal(freshHit.hit, true);
  assert.equal(freshHit.stale, false);

  const staleHit = getCachedEntry('key-fast', 80_000);
  assert.equal(staleHit.hit, true);
  assert.equal(staleHit.stale, true);

  syncBackendCacheHeaders('true', '5');
  syncBackendCacheHeaders('true', '6');
  assert.equal(getCachedEntry('key-fast', 20_000).hit, false, 'epoch bump must clear cached keys');

  setCachedGet('key-2', { ok: true }, 1000);
  setFrontendCacheEnabled(false);
  assert.equal(isFrontendCacheEnabled(), false);
  assert.equal(getCachedEntry('key-2', 2000).hit, false, 'disabling cache clears entries and bypasses reads');
  clearFrontendCache();

  assert.equal(toFastSsrBase('http://localhost:4000/api/v1'), 'http://127.0.0.1:4000/api/v1');
  assert.equal(toFastSsrBase('https://api.vyoma.org/api/v1'), 'https://api.vyoma.org/api/v1');
});
