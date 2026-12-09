// AUTH-01 (security correction, STEP 59B) — regression coverage proving
// recordAudit() prefers the verified, proxy-attributed client IP only when
// proxy identity verification actually succeeds for that exact request,
// and falls back to req.ip in every other case -- exactly as every other
// (non-auth-proxied) audit-logged action across this app already behaves,
// completely unaffected by this correction.
//
// Connects directly to its own disposable MongoMemoryServer instance
// (never the real/protected database) rather than reusing
// authTestHelpers.js's setupTestEnv(), which also boots the full Express
// app via createApp() -- that pulls in the donations module's receipt-PDF
// generation (pdfkit), an unrelated, pre-existing local dependency gap
// (confirmed: declared in package.json but not currently installed in
// node_modules here) that has nothing to do with this correction. Talking
// to Mongoose directly avoids that entirely, keeping this test isolated to
// exactly what it needs: a live disposable database for AuditLogModel.
import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { recordAudit } from './audit.service.js';
import { AuditLogModel } from './auditLog.model.js';
import { env } from '../../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let mem;
const ORIGINAL_SECRET = env.authProxySharedSecret;
const SECRET = 'synthetic-step59b-audit-test-secret';

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
});
after(async () => {
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(() => {
  env.authProxySharedSecret = SECRET;
});
afterEach(() => {
  env.authProxySharedSecret = ORIGINAL_SECRET;
});

test('a request that passed proxy identity verification, on one of the five auth-proxy-fronted routes, records the verified client IP, not req.ip', async () => {
  const req = {
    ip: '127.0.0.1', // this test harness's own direct-connection value
    route: { path: '/login' },
    headers: { 'x-internal-auth-secret': SECRET, 'x-trusted-client-ip': '203.0.113.50' },
  };
  await recordAudit({ action: 'auth.login', req });
  const entry = await AuditLogModel.findOne({ action: 'auth.login' }).sort({ createdAt: -1 });
  assert.equal(entry.ip, '203.0.113.50');
});

test('a request with no proxy headers at all falls back to req.ip, exactly as before this correction', async () => {
  const req = { ip: '198.51.100.25', route: { path: '/login' }, headers: {} };
  await recordAudit({ action: 'auth.login_failed', req });
  const entry = await AuditLogModel.findOne({ action: 'auth.login_failed' }).sort({ createdAt: -1 });
  assert.equal(entry.ip, '198.51.100.25');
});

test('a forged/incorrect secret never overrides req.ip attribution', async () => {
  const req = {
    ip: '198.51.100.77',
    route: { path: '/login/mfa' },
    headers: { 'x-internal-auth-secret': 'wrong-secret-guess', 'x-trusted-client-ip': '203.0.113.99' },
  };
  await recordAudit({ action: 'auth.mfa_failed', req });
  const entry = await AuditLogModel.findOne({ action: 'auth.mfa_failed' }).sort({ createdAt: -1 });
  assert.equal(entry.ip, '198.51.100.77', 'must record the real req.ip, never the forged claimed identity');
});

test('an unrelated, non-auth action (which would never carry the internal proxy header) is completely unaffected -- still records req.ip exactly as before', async () => {
  const req = { ip: '192.0.2.10', headers: {} };
  await recordAudit({ action: 'cms.content_updated', req });
  const entry = await AuditLogModel.findOne({ action: 'cms.content_updated' }).sort({ createdAt: -1 });
  assert.equal(entry.ip, '192.0.2.10');
});

// --- AUTH-01 (security correction, STEP 59D): explicit route-scoping -----

test('a request with genuinely valid secret+IP headers, but whose route is NOT one of the five auth-proxy-fronted paths, is NOT granted the override -- "valid headers present" alone is never sufficient', async () => {
  const req = {
    ip: '192.0.2.50',
    route: { path: '/password/forgot' }, // a real, but non-proxied, auth route
    headers: { 'x-internal-auth-secret': SECRET, 'x-trusted-client-ip': '203.0.113.123' },
  };
  await recordAudit({ action: 'auth.password_reset_requested', req });
  const entry = await AuditLogModel.findOne({ action: 'auth.password_reset_requested' }).sort({ createdAt: -1 });
  assert.equal(entry.ip, '192.0.2.50', 'must record the real req.ip -- a non-proxied route must never inherit the override, however valid the headers look');
});

test('a request with valid secret+IP headers and no req.route at all (e.g. called outside any Express route-matched context) is NOT granted the override', async () => {
  const req = {
    ip: '192.0.2.60',
    headers: { 'x-internal-auth-secret': SECRET, 'x-trusted-client-ip': '203.0.113.124' },
  };
  await recordAudit({ action: 'auth.login', req });
  const entry = await AuditLogModel.findOne({ action: 'auth.login' }).sort({ createdAt: -1 });
  assert.equal(entry.ip, '192.0.2.60', 'with no req.route at all, the override must never apply, regardless of action name or header validity');
});

for (const path of ['/login', '/login/mfa', '/mfa/enroll/verify', '/refresh', '/logout']) {
  test(`route path "${path}" (one of the five auth-proxy-fronted paths) is correctly granted the override when headers verify`, async () => {
    const req = {
      ip: '127.0.0.1',
      route: { path },
      headers: { 'x-internal-auth-secret': SECRET, 'x-trusted-client-ip': '203.0.113.200' },
    };
    const action = `scoping-check${path.replace(/\//g, '-')}`;
    await recordAudit({ action, req });
    const entry = await AuditLogModel.findOne({ action }).sort({ createdAt: -1 });
    assert.equal(entry.ip, '203.0.113.200');
  });
}

for (const path of ['/mfa/enroll/setup', '/mfa/setup', '/mfa/verify', '/mfa/disable', '/password/reset', '/password/change', '/me']) {
  test(`route path "${path}" (NOT one of the five auth-proxy-fronted paths) never receives the override, even with fully valid headers`, async () => {
    const req = {
      ip: '198.51.100.30',
      route: { path },
      headers: { 'x-internal-auth-secret': SECRET, 'x-trusted-client-ip': '203.0.113.201' },
    };
    const action = `scoping-negative-check${path.replace(/\//g, '-')}`;
    await recordAudit({ action, req });
    const entry = await AuditLogModel.findOne({ action }).sort({ createdAt: -1 });
    assert.equal(entry.ip, '198.51.100.30');
  });
}

test('the route-path allowlist in audit.service.js stays in sync with the real, actually-proxied route registrations in auth.routes.js (no silent drift)', () => {
  const auditServiceSource = fs.readFileSync(path.join(__dirname, 'audit.service.js'), 'utf8');
  const routesSource = fs.readFileSync(path.join(__dirname, '..', 'auth', 'auth.routes.js'), 'utf8');
  for (const p of ['/login', '/login/mfa', '/mfa/enroll/verify', '/refresh', '/logout']) {
    assert.ok(auditServiceSource.includes(`'${p}'`), `audit.service.js's allowlist must include "${p}"`);
    assert.match(routesSource, new RegExp(`authRouter\\.post\\('${p.replace(/\//g, '\\/')}', (?:loginLimiter|refreshLimiter|logoutLimiter),`), `auth.routes.js must actually register "${p}" behind one of the three rate-limited, auth-proxy-aware limiters`);
  }
  // And the one sibling path that shares loginLimiter but is NOT proxied
  // must stay excluded from the allowlist.
  assert.ok(!auditServiceSource.includes(`'/mfa/enroll/setup'`), 'audit.service.js\'s allowlist must NOT include the non-proxied /mfa/enroll/setup');
});

test('a request with no req object at all still records null ip without throwing (pre-existing behavior, unchanged)', async () => {
  await recordAudit({ action: 'auth.password_changed', req: null });
  const entry = await AuditLogModel.findOne({ action: 'auth.password_changed' }).sort({ createdAt: -1 });
  assert.equal(entry.ip, null);
});
