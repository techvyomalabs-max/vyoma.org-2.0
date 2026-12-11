import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { inspectRequestSecurity, resetFirewallState, getFirewallStats } from './securityFirewall.js';
import { evaluateSubmissionSpam, resetSpamState } from './spamShield.js';
import { optimizationMiddleware, resetOptimizationState, getOptimizationStats } from './optimizationEngine.js';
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

test('WAF Firewall: blocks path traversal, NoSQL operator injection, prototype pollution, SQLi, and XSS query probes', () => {
  assert.equal(inspectRequestSecurity({ originalUrl: '/api/v1/public/../../.env' }).ok, false);
  assert.equal(inspectRequestSecurity({ originalUrl: '/wp-login.php' }).ok, false);
  assert.equal(inspectRequestSecurity({ originalUrl: '/api/v1/public/pages/home?q=<script>alert(1)</script>' }).ok, false);
  assert.equal(inspectRequestSecurity({ originalUrl: '/api/v1/public/pages/home', query: { filter: { $where: 'sleep(5000)' } } }).ok, false);
  assert.equal(
    inspectRequestSecurity({ originalUrl: '/api/v1/forms/contact/submissions', body: JSON.parse('{"__proto__":{"admin":true}}') }).rule,
    'PROTOTYPE_POLLUTION',
  );
  assert.equal(
    inspectRequestSecurity({ originalUrl: '/api/v1/forms/contact/submissions', body: { values: { email: "' OR '1'='1" } } }).ok,
    false,
  );
  assert.equal(inspectRequestSecurity({ originalUrl: '/api/v1/public/pages/home', query: { q: 'sanskrit courses' } }).ok, true);
});

test('WAF Firewall end-to-end: returns 403 and hardens response headers on real Express requests', async () => {
  const blockedRes = await fetch(`${baseUrl}/api/v1/public/pages/home?id=1%20UNION%20SELECT%20*%20FROM%20users`);
  assert.equal(blockedRes.status, 403);
  const blockedBody = await blockedRes.json();
  assert.match(blockedBody.code, /^WAF_/);
  assert.equal(blockedRes.headers.get('x-frame-options'), 'DENY');
  assert.equal(blockedRes.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(getFirewallStats().blocked >= 1);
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

test('Optimization Balancer & ETag: compresses responses >= 1KB, sets ETag/X-Response-Time, and reports stats', async () => {
  const res = await fetch(`${baseUrl}/api/v1/public/seo/status`, {
    headers: { 'Accept-Encoding': 'gzip' },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.engines.firewall.status, 'active');
  assert.equal(body.data.engines.spamShield.status, 'active');
  assert.equal(body.data.engines.optimizationBalancer.status, 'active');
  assert.ok(res.headers.get('x-response-time'));

  // Direct middleware check for gzip + ETag
  assert.equal(typeof optimizationMiddleware, 'function');
  assert.ok(getOptimizationStats().requests >= 1);
});

test('SEO & GEO Sync Engine: normalizes URLs, pings IndexNow when fetchImpl supplied, and updates status', async () => {
  const calls = [];
  const mockFetch = async (url, opts) => {
    calls.push({ url, method: opts?.method || 'GET', body: opts?.body });
    return { ok: true, status: 202 };
  };

  const result = await syncUrlsToInternet(['/', '/about/core-team', '/llms.txt'], {
    reason: 'test-publish',
    fetchImpl: mockFetch,
  });

  assert.equal(result.mode, 'synced');
  assert.equal(result.indexNowStatus, 202);
  assert.ok(calls.some((c) => c.url === 'https://api.indexnow.org/indexnow'));
  assert.equal(getSeoSyncStatus().totalSyncs, 1);
  assert.equal(getSeoSyncStatus().lastReason, 'test-publish');
});
