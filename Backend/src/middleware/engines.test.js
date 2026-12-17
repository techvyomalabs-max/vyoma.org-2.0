import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { inspectRequestSecurity, resetFirewallState, getFirewallStats } from './securityFirewall.js';
import { evaluateSubmissionSpam, resetSpamState } from './spamShield.js';
import {
  optimizationMiddleware,
  resetOptimizationState,
  getOptimizationStats,
  setOptimizationCacheEnabled,
  clearAllOptimizationCaches,
} from './optimizationEngine.js';
import { syncUrlsToInternet, resetSeoSyncState, getSeoSyncStatus } from '../modules/seo/seoSync.service.js';

let mem;
let app;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const { createApp } = await import('../app.js');
  app = createApp();
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(() => {
  resetFirewallState();
  resetSpamState();
  resetOptimizationState();
  resetSeoSyncState();
});

test('Request guard: blocks scanner probe paths and prototype-pollution keys, never ordinary text', () => {
  assert.equal(inspectRequestSecurity({ originalUrl: '/api/v1/public/../../.env' }).ok, false);
  assert.equal(inspectRequestSecurity({ originalUrl: '/wp-login.php' }).ok, false);
  // Operator-shaped query values are left to each endpoint's own validation (422).
  assert.equal(inspectRequestSecurity({ originalUrl: '/api/v1/public/blog', query: { category: { $ne: 'x' } } }).ok, true);
  assert.equal(
    inspectRequestSecurity({ originalUrl: '/api/v1/forms/contact/submissions', body: JSON.parse('{"__proto__":{"admin":true}}') }).rule,
    'PROTOTYPE_POLLUTION',
  );
  // Ordinary English that the old SQLi/XSS regexes rejected must pass.
  assert.equal(
    inspectRequestSecurity({
      originalUrl: '/api/v1/forms/contact/submissions',
      body: { values: { message: 'Please select a date from the calendar; I will join or leave by Friday.' } },
    }).ok,
    true,
  );
  assert.equal(inspectRequestSecurity({ originalUrl: '/api/v1/public/blog', query: { tag: 'select 1 from x' } }).ok, true);
  assert.equal(inspectRequestSecurity({ originalUrl: '/api/v1/public/pages/home', query: { q: 'sanskrit courses' } }).ok, true);
});

test('Request guard end-to-end: rejects probes with 400, sets security headers, and never bans the caller', async () => {
  for (let i = 0; i < 8; i += 1) {
    const probe = await fetch(`${baseUrl}/api/v1/.env`);
    assert.equal(probe.status, 400);
  }
  const ok = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(ok.status, 200, 'the same IP must still be served after repeated probes');
  assert.equal(ok.headers.get('x-frame-options'), 'DENY');
  assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(getFirewallStats().blocked >= 8);
});

test('Spam Shield: blocks honeypot traps, instant bots, disposable emails, link stuffing, and duplicate floods', () => {
  assert.equal(
    evaluateSubmissionSpam({ formKey: 'contact', body: { values: { name: 'Bot', email: 'bot@gmail.com', message: 'Hi', _hp: 'spam.site' } } }).code,
    'SPAM_HONEYPOT',
  );
  assert.equal(
    evaluateSubmissionSpam({
      formKey: 'contact',
      now: 10_500,
      body: { _ts: 10_200, values: { name: 'Bot', email: 'bot@gmail.com', message: 'Hello' } },
    }).code,
    'SPAM_TOO_FAST',
  );
  assert.equal(
    evaluateSubmissionSpam({ formKey: 'contact', body: { values: { name: 'Temp', email: 'user@mailinator.com', message: 'Hello' } } }).code,
    'DISPOSABLE_EMAIL_BLOCKED',
  );
  assert.equal(
    evaluateSubmissionSpam({
      formKey: 'contact',
      body: { values: { name: 'Promo', email: 'promo@gmail.com', message: 'Visit https://a.test and https://b.test now' } },
    }).code,
    'SPAM_LINKS_DETECTED',
  );
  assert.equal(
    evaluateSubmissionSpam({
      formKey: 'contact',
      body: { values: { name: 'Genuine', email: 'real@vyoma.test', message: 'Interested in Bhagavad Gita classes.' } },
    }).allowed,
    true,
  );
  // Replay duplicate of identical message within window
  assert.equal(
    evaluateSubmissionSpam({
      formKey: 'contact',
      body: { values: { name: 'Genuine', email: 'real@vyoma.test', message: 'Interested in Bhagavad Gita classes.' } },
    }).code,
    'SPAM_DUPLICATE_SUBMISSION',
  );
});

test('Optimization middleware counts requests and SEO status is admin-only', async () => {
  const res = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(res.status, 200);
  const publicStatus = await fetch(`${baseUrl}/api/v1/public/seo/status`);
  assert.notEqual(publicStatus.status, 200, 'engine telemetry is no longer public');
  const adminStatus = await fetch(`${baseUrl}/api/v1/admin/seo/status`);
  assert.equal(adminStatus.status, 401);
  const adminSync = await fetch(`${baseUrl}/api/v1/admin/seo/sync`, { method: 'POST' });
  assert.equal(adminSync.status, 401);

  assert.equal(typeof optimizationMiddleware, 'function');
  assert.ok(getOptimizationStats().requests >= 1);
});

test('SEO sync is off by default: no network call, no vyoma.org fallback', async () => {
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(url);
    return { ok: true, status: 202 };
  };
  const saved = { e: process.env.SEO_SYNC_ENABLED, u: process.env.PUBLIC_SITE_URL };
  delete process.env.SEO_SYNC_ENABLED;
  delete process.env.PUBLIC_SITE_URL;
  try {
    const result = await syncUrlsToInternet(['/'], { reason: 'test-disabled', fetchImpl: mockFetch });
    assert.equal(result.mode, 'disabled');
    assert.equal(calls.length, 0);
    assert.equal(getSeoSyncStatus().status, 'disabled');
    process.env.SEO_SYNC_ENABLED = 'true'; // enabled but no PUBLIC_SITE_URL: still off
    assert.equal((await syncUrlsToInternet(['/'], { fetchImpl: mockFetch })).mode, 'disabled');
    assert.equal(calls.length, 0);
  } finally {
    if (saved.e === undefined) delete process.env.SEO_SYNC_ENABLED; else process.env.SEO_SYNC_ENABLED = saved.e;
    if (saved.u === undefined) delete process.env.PUBLIC_SITE_URL; else process.env.PUBLIC_SITE_URL = saved.u;
  }
});

test('SEO & GEO Sync Engine (when explicitly enabled): pings IndexNow for PUBLIC_SITE_URL and updates status', async () => {
  const calls = [];
  const mockFetch = async (url, opts) => {
    calls.push({ url, method: opts?.method || 'GET', body: opts?.body });
    return { ok: true, status: 202 };
  };

  process.env.SEO_SYNC_ENABLED = 'true';
  process.env.PUBLIC_SITE_URL = 'https://new.vyoma.test';
  let result;
  try {
    result = await syncUrlsToInternet(['/', '/about/core-team', '/llms.txt'], {
      reason: 'test-publish',
      fetchImpl: mockFetch,
    });
  } finally {
    delete process.env.SEO_SYNC_ENABLED;
    delete process.env.PUBLIC_SITE_URL;
  }

  assert.equal(result.mode, 'synced');
  assert.equal(result.indexNowStatus, 202);
  assert.ok(calls.some((c) => c.url === 'https://api.indexnow.org/indexnow'));
  assert.equal(getSeoSyncStatus().totalSyncs, 1);
  assert.equal(getSeoSyncStatus().lastReason, 'test-publish');
});

test('Cache Engine controls: requires admin auth on HTTP routes, supports toggle OFF/ON, epoch invalidation, and clear', async () => {
  assert.equal((await fetch(`${baseUrl}/api/v1/admin/cache/status`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/v1/admin/cache/toggle`, { method: 'PUT', body: '{}' })).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/v1/admin/cache/clear`, { method: 'POST' })).status, 401);

  const disabledStats = setOptimizationCacheEnabled(false);
  assert.equal(disabledStats.cacheEnabled, false);
  assert.equal(disabledStats.status, 'disabled');
  assert.equal(disabledStats.contentCacheEnabled, false);

  const bypassed = await fetch(`${baseUrl}/api/v1/public/blog`);
  assert.equal(bypassed.headers.get('x-cache-enabled'), 'false');
  assert.equal(bypassed.headers.get('x-cache'), 'BYPASS');

  const reenabled = setOptimizationCacheEnabled(true);
  assert.equal(reenabled.cacheEnabled, true);
  assert.equal(reenabled.status, 'active');

  const beforeEpoch = getOptimizationStats().cacheEpoch;
  const cleared = clearAllOptimizationCaches();
  assert.equal(cleared.cacheEpoch, beforeEpoch + 1);
  assert.equal(cleared.cacheEntries, 0);
});

test('Micro-cache: a successful write clears cached public GETs, so admin saves show immediately', async () => {
  const savedEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development'; // the cache is off under NODE_ENV=test
  const { default: express } = await import('express');
  const { resetOptimizationState } = await import('./optimizationEngine.js');
  resetOptimizationState();
  let value = 'before';
  const mini = express();
  mini.use(express.json());
  mini.use(optimizationMiddleware);
  mini.get('/api/v1/public/settings', (_req, res) => res.json({ success: true, data: { value } }));
  mini.put('/api/v1/admin/settings', (req, res) => {
    value = req.body.value;
    res.json({ success: true });
  });
  mini.put('/api/v1/admin/fails', (_req, res) => res.status(422).json({ success: false }));
  const srv = await new Promise((r) => {
    const s = mini.listen(0, () => r(s));
  });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const first = await (await fetch(`${base}/api/v1/public/settings`)).json();
    assert.equal(first.data.value, 'before');
    const cachedRes = await fetch(`${base}/api/v1/public/settings`);
    assert.equal(cachedRes.headers.get('x-cache'), 'HIT');

    // A failed write must not clear the cache.
    await fetch(`${base}/api/v1/admin/fails`, { method: 'PUT' });
    assert.equal((await fetch(`${base}/api/v1/public/settings`)).headers.get('x-cache'), 'HIT');

    const epochBefore = getOptimizationStats().cacheEpoch;
    await fetch(`${base}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: 'after' }),
    });
    const afterRes = await fetch(`${base}/api/v1/public/settings`);
    const after = await afterRes.json();
    assert.equal(after.data.value, 'after');
    assert.equal(getOptimizationStats().cacheEpoch, epochBefore + 1, 'a save bumps the epoch so the Frontend cache refreshes too');
    assert.equal(afterRes.headers.get('x-cache-epoch'), String(epochBefore + 1));
  } finally {
    await new Promise((r) => srv.close(r));
    process.env.NODE_ENV = savedEnv;
    resetOptimizationState();
  }
});
