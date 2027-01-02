// Field-level settings access for department administrators.
//
// Test-only harness: the REAL settings, public settings, cache and SEO admin
// routers and error handler behind a stub that sets req.user from a fixture
// (proposed department settings permissions are exercised without approval
// or activation; the production cap is verified in
// settings.departmentCap.test.js). Throwaway in-memory MongoDB.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { settingsRouter, settingsPublicRouter } from './settings.routes.js';
import { cacheAdminRouter } from '../cache/cache.routes.js';
import { seoAdminRouter } from '../seo/seo.routes.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const ADMIN_PERMISSIONS = [
  'content:read', 'content:write', 'forms:read', 'forms:write', 'donations:read', 'donations:write',
  'media:read', 'media:write', 'redirects:read', 'redirects:write', 'settings:read', 'settings:write', 'blog:read', 'blog:write',
];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ADMIN_PERMISSIONS),
  finance: user('finance_admin', ['finance:dashboard', 'settings:finance:read', 'settings:finance:change-request']),
  financeChangeOnly: user('finance_admin', ['settings:finance:change-request']),
  marketing: user('marketing_admin', ['marketing:dashboard', 'settings:marketing:read', 'settings:marketing:write', 'settings:marketing:change-request']),
  marketing2: user('marketing_admin', ['settings:marketing:read', 'settings:marketing:write']),
  marketingReadOnly: user('marketing_admin', ['settings:marketing:read']),
  hr: user('hr_admin', ['hr:dashboard']),
  blog: user('blog_editor', ['blog:dashboard']),
  hrWithCoreSettings: user('hr_admin', ['settings:read', 'settings:write', '*']),
  customRoleWithDeptPermission: user('legacy_reviewer', ['settings:marketing:read', 'settings:marketing:write']),
};
const SEED = {
  contactInboxEmail: 'inbox@example.test',
  socialLinks: { linkedin: 'https://www.linkedin.com/company/old', x: 'https://x.com/old', youtube: null, instagram: 'https://instagram.com/old', facebook: null },
  donationBankDetails: { indiaAccountName: 'Account', indiaBankName: 'Bank', fcraAccountName: 'FCRA Account', fcraBankName: 'FCRA Bank' },
  financeContactEmail: 'finance@example.test',
  maintenanceMode: true,
};
const LINKEDIN = 'https://www.linkedin.com/company/vyoma-new';

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const key = req.get('x-test-user');
    if (key) req.user = USERS[key];
    next();
  });
  app.use('/api/v1/admin/settings', settingsRouter);
  app.use('/api/v1/admin/cache', cacheAdminRouter);
  app.use('/api/v1/admin/seo', seoAdminRouter);
  app.use('/api/v1/public', settingsPublicRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

async function seed() {
  await mongoose.connection.collection('sitesettings').insertOne({ ...SEED, createdAt: new Date(), updatedAt: new Date() });
}
beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await seed();
});

async function call(who, method, path, body, rawBody) {
  const headers = {};
  if (who) headers['x-test-user'] = who;
  if (body !== undefined || rawBody !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)) });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, body: json };
}
const getSettings = (who) => call(who, 'GET', '/admin/settings');
const put = (who, body, rawBody) => call(who, 'PUT', '/admin/settings', body, rawBody);
const stored = async () => {
  // singletonKey is the internal singleton marker added when a write adopts
  // the document; it is not a setting.
  const { _id, createdAt, updatedAt, __v, singletonKey, ...rest } = await mongoose.connection.collection('sitesettings').findOne({});
  assert.ok(singletonKey === undefined || singletonKey === 'site');
  return rest;
};

// --- Field-level reads ------------------------------------------------------------------------

test('Finance reads only bank details and the finance contact email', async () => {
  const res = await getSettings('finance');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data, { donationBankDetails: SEED.donationBankDetails, financeContactEmail: SEED.financeContactEmail });
});

test('Marketing reads only social links and the contact inbox', async () => {
  const res = await getSettings('marketing');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data, { socialLinks: SEED.socialLinks, contactInboxEmail: SEED.contactInboxEmail });
});

test('a department read never creates the settings document', async () => {
  await mongoose.connection.dropDatabase();
  const res = await getSettings('marketing');
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body.data).sort(), ['contactInboxEmail', 'socialLinks']);
  assert.equal(await mongoose.connection.collection('sitesettings').countDocuments(), 0);
});

// --- Direct updates ------------------------------------------------------------------------

test('Marketing updates an individual social link; every other setting is preserved', async () => {
  const res = await put('marketing', { socialLinks: { linkedin: LINKEDIN, youtube: 'https://youtu.be/abc' } });
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body.data).sort(), ['contactInboxEmail', 'socialLinks'], 'response contains only Marketing fields');
  const after = await stored();
  assert.deepEqual(after, { ...SEED, socialLinks: { ...SEED.socialLinks, linkedin: LINKEDIN, youtube: 'https://youtu.be/abc' } });
  const audit = await AuditLogModel.findOne({ action: 'settings.updated' }).lean();
  assert.deepEqual(audit.details, { keys: ['socialLinks.linkedin', 'socialLinks.youtube'], department: 'marketing' });
  assert.ok(!JSON.stringify(audit).includes(LINKEDIN), 'audit never records submitted values');
  assert.equal((await put('marketing', { socialLinks: { facebook: null, x: null } })).status, 200, 'null clears a link');
  assert.equal((await stored()).socialLinks.x, null);
});

test('invalid social links are refused without echoing the value; nothing is written', async () => {
  for (const [platform, value] of [
    ['linkedin', 'http://www.linkedin.com/x'], ['linkedin', 'javascript:alert(1)'], ['linkedin', 'https://evil.example/linkedin.com'],
    ['linkedin', 'https://linkedin.com.evil.example/x'], ['linkedin', 'https://user:pass@linkedin.com/x'], ['linkedin', ' https://linkedin.com/x'],
    ['linkedin', `https://linkedin.com/${'a'.repeat(600)}`], ['linkedin', 'https://linkedin.com:8443/x'], ['youtube', 'https://www.linkedin.com/x'],
    ['x', 'data:text/html,<script>alert(1)</script>'], ['facebook', 42], ['instagram', ['https://instagram.com/x']], ['linkedin', { $gt: '' }], ['linkedin', ''],
  ]) {
    const res = await put('marketing', { socialLinks: { [platform]: value } });
    assert.equal(res.status, 422, `${platform}: ${JSON.stringify(value)}`);
    assert.deepEqual(res.body.fieldErrors, { invalidLinks: [platform] });
    assert.ok(typeof value !== 'string' || !JSON.stringify(res.body).includes(value.trim() || '\u0000'), 'value not echoed');
  }
  assert.deepEqual(await stored(), SEED);
});

// --- Approval-controlled and unauthorised fields ------------------------------------------------

test('Finance bank details and finance contact changes are refused as approval-controlled', async () => {
  for (const body of [
    { donationBankDetails: { indiaBankName: 'Other Bank' } },
    { financeContactEmail: 'new@example.test' },
    { donationBankDetails: { indiaBankName: 'Other' }, financeContactEmail: 'n@example.test' },
  ]) {
    const res = await put('finance', body);
    assert.equal(res.status, 403, JSON.stringify(body));
    assert.equal(res.body.code, 'APPROVAL_REQUIRED');
  }
  assert.equal((await put('financeChangeOnly', { donationBankDetails: { indiaBankName: 'x' } })).body.code, 'APPROVAL_REQUIRED', 'holding the change-request permission is no bypass');
  assert.deepEqual(await stored(), SEED);
});

test('Marketing contact inbox changes are refused as approval-controlled', async () => {
  const res = await put('marketing', { contactInboxEmail: 'attacker@example.test' });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'APPROVAL_REQUIRED');
  assert.deepEqual(res.body.fieldErrors, { approvalFields: ['contactInboxEmail'] });
  assert.deepEqual(await stored(), SEED);
});

test('mixed authorised and unauthorised changes are refused as a whole; nothing is partially applied', async () => {
  for (const [who, body, code] of [
    ['marketing', { socialLinks: { linkedin: LINKEDIN }, contactInboxEmail: 'x@example.test' }, 'APPROVAL_REQUIRED'],
    ['marketing', { socialLinks: { linkedin: LINKEDIN }, maintenanceMode: false }, 'FIELD_FORBIDDEN'],
    ['marketing', { socialLinks: { linkedin: LINKEDIN }, donationBankDetails: { indiaBankName: 'x' } }, 'FIELD_FORBIDDEN'],
    ['finance', { socialLinks: { linkedin: LINKEDIN } }, 'FIELD_FORBIDDEN'],
    ['finance', { maintenanceMode: false }, 'FIELD_FORBIDDEN'],
    ['marketing', { financeContactEmail: 'x@example.test' }, 'FIELD_FORBIDDEN'],
  ]) {
    const res = await put(who, body);
    assert.equal(res.status, 403, `${who} ${JSON.stringify(body)}`);
    assert.equal(res.body.code, code, `${who} ${JSON.stringify(body)}`);
  }
  assert.deepEqual(await stored(), SEED);
});

// --- Manipulation ---------------------------------------------------------------------------

test('dotted paths, nested keys, operators and malformed bodies are refused', async () => {
  const cases = [
    [{ 'socialLinks.linkedin': LINKEDIN }, 403], [{ $set: { maintenanceMode: false } }, 403], [{ $unset: { socialLinks: '' } }, 403],
    [{ socialLinks: { 'linkedin.evil': LINKEDIN } }, 422], [{ socialLinks: { $set: { linkedin: LINKEDIN } } }, 422],
    [{ socialLinks: [LINKEDIN] }, 422], [{ socialLinks: LINKEDIN }, 422], [{ socialLinks: {} }, 422], [{ socialLinks: null }, 422], [{}, 422],
  ];
  for (const [body, status] of cases) {
    const res = await put('marketing', body);
    assert.equal(res.status, status, JSON.stringify(body));
  }
  assert.equal((await put('marketing', undefined, '[{"socialLinks":{}}]')).status, 422, 'array body');
  assert.equal((await call('marketing', 'PUT', '/admin/settings?maintenanceMode=false', { socialLinks: { linkedin: LINKEDIN } })).status, 422, 'query parameters');
  assert.deepEqual(await stored(), SEED);
});

test('prototype-pollution payloads are refused and do not pollute objects', async () => {
  for (const raw of [
    '{"__proto__":{"polluted":true}}',
    '{"constructor":{"prototype":{"polluted":true}}}',
    '{"socialLinks":{"__proto__":{"polluted":true}}}',
    '{"socialLinks":{"linkedin":"https://www.linkedin.com/x","__proto__":{"polluted":true}}}',
  ]) {
    const res = await put('marketing', undefined, raw);
    assert.ok([403, 422].includes(res.status), raw);
  }
  assert.equal({}.polluted, undefined);
  assert.deepEqual(await stored(), SEED);
});

// --- Role restrictions --------------------------------------------------------------------------

test('HR, the Blog Editor, read-only roles and non-department roles with department permissions are refused', async () => {
  for (const who of ['hr', 'blog', 'hrWithCoreSettings', 'customRoleWithDeptPermission']) {
    assert.equal((await getSettings(who)).status, 403, `${who} read`);
    assert.equal((await put(who, { socialLinks: { linkedin: LINKEDIN } })).status, 403, `${who} write`);
  }
  assert.equal((await put('marketingReadOnly', { socialLinks: { linkedin: LINKEDIN } })).status, 403);
  assert.equal((await getSettings('financeChangeOnly')).status, 403, 'change-request permission does not grant reads');
  assert.deepEqual(await stored(), SEED);
});

test('alternate settings-permission endpoints (cache, SEO) refuse department roles whatever their session holds', async () => {
  for (const who of ['finance', 'marketing', 'hrWithCoreSettings']) {
    for (const [method, path] of [['GET', '/admin/cache/status'], ['PUT', '/admin/cache/toggle'], ['POST', '/admin/cache/clear'], ['GET', '/admin/seo/status'], ['POST', '/admin/seo/sync']]) {
      const res = await call(who, method, path, method === 'GET' ? undefined : {});
      assert.equal(res.status, 403, `${who} ${method} ${path}`);
    }
  }
  assert.equal((await call('admin', 'GET', '/admin/cache/status')).status, 200, 'core access unchanged');
});

// --- Concurrency ------------------------------------------------------------------------------

test('concurrent Marketing and core updates never overwrite unrelated settings (repeated)', async () => {
  for (let round = 0; round < 8; round += 1) {
    await mongoose.connection.dropDatabase();
    await seed();
    const results = await Promise.all([
      put('marketing', { socialLinks: { linkedin: `https://www.linkedin.com/company/r${round}` } }),
      put('marketing2', { socialLinks: { instagram: `https://instagram.com/r${round}` } }),
      put('admin', { maintenanceMode: false, financeContactEmail: `f${round}@example.test` }),
      put('super', { donationBankDetails: { indiaBankName: `Bank ${round}` } }),
    ]);
    assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200], `round ${round}`);
    const after = await stored();
    assert.equal(after.socialLinks.linkedin, `https://www.linkedin.com/company/r${round}`);
    assert.equal(after.socialLinks.instagram, `https://instagram.com/r${round}`);
    assert.equal(after.socialLinks.x, SEED.socialLinks.x);
    assert.equal(after.maintenanceMode, false);
    assert.equal(after.financeContactEmail, `f${round}@example.test`);
    assert.equal(after.donationBankDetails.indiaBankName, `Bank ${round}`);
    assert.equal(after.donationBankDetails.fcraBankName, SEED.donationBankDetails.fcraBankName);
    assert.equal(after.contactInboxEmail, SEED.contactInboxEmail);
  }
});

// --- Core administrators and public settings unchanged ------------------------------------------

test('Admin and Super Admin keep the existing full read, update and validation behaviour', async () => {
  for (const who of ['admin', 'super']) {
    const res = await getSettings(who);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.maintenanceMode, true);
    // The seeded names, plus the optional account details (unset -> null).
    assert.deepEqual(res.body.data.donationBankDetails, {
      ...SEED.donationBankDetails,
      indiaAccountNumber: null,
      indiaBranch: null,
      indiaIfsc: null,
      fcraAccountNumber: null,
      fcraBranch: null,
      fcraIfsc: null,
      fcraSwift: null,
    });
  }
  const res = await put('admin', { donationBankDetails: { indiaBankName: 'Core Bank' }, contactInboxEmail: 'core@example.test', maintenanceMode: false });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.donationBankDetails.indiaBankName, 'Core Bank');
  assert.equal((await put('admin', { contactInboxEmail: 'not-an-email' })).status, 422, 'existing email validation');
  assert.equal((await put('admin', { unknownKey: 1 })).status, 422, 'existing unknown-key validation');
  assert.equal((await put('super', { maintenanceMode: 'yes' })).status, 422, 'existing boolean validation');
  // SET-001: core social link updates now follow the same URL rule.
  assert.equal((await put('admin', { socialLinks: { linkedin: 'http://plain.example' } })).status, 422);
  assert.equal((await put('super', { socialLinks: { linkedin: 'https://www.linkedin.com/company/core' } })).status, 200);
});

test('public settings response is unchanged in shape and reflects authorised updates only', async () => {
  const before = await call(null, 'GET', '/public/settings');
  assert.equal(before.status, 200);
  assert.deepEqual(Object.keys(before.body.data).sort(), ['donationBankDetails', 'financeContactEmail', 'socialLinks']); // contactInboxEmail is admin-only (QA Bug 4)
  assert.ok(!('maintenanceMode' in before.body.data));
  await put('marketing', { socialLinks: { linkedin: LINKEDIN } });
  await put('finance', { donationBankDetails: { indiaBankName: 'Refused' } });
  const after = await call(null, 'GET', '/public/settings');
  assert.equal(after.body.data.socialLinks.linkedin, LINKEDIN);
  assert.deepEqual(after.body.data.donationBankDetails, SEED.donationBankDetails);
  assert.deepEqual({ ...after.body.data, socialLinks: { ...after.body.data.socialLinks, linkedin: SEED.socialLinks.linkedin } }, before.body.data);
});
