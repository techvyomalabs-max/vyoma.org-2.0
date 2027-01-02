// Regression coverage for the site-settings admin/public endpoints
// (settings.controller.js): permission boundaries on the admin routes,
// validation of every field updateSettings accepts, the partial-merge
// behavior of socialLinks/donationBankDetails, the public endpoint's
// PUBLIC_KEYS allowlist shaping, and the audit-log write on a successful
// update. Uses the same disposable mongodb-memory-server + real createApp()
// + real HTTP request pattern already established by
// media.rateLimiting.test.js / media.concurrency.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestEnv, teardownTestEnv, createTestUser } from '../auth/authTestHelpers.js';
import { signAccessToken } from '../auth/auth.service.js';
import { RoleModel } from '../auth/role.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';

let env;
let adminRole; // seeded 'admin' role already has settings:read + settings:write
let readOnlyRole;
let noSettingsRole;

before(async () => {
  env = await setupTestEnv();
  adminRole = await RoleModel.findOne({ key: 'admin' });
  readOnlyRole = await RoleModel.create({
    key: 'settings_read_only_role',
    name: 'Settings Read Only',
    permissions: ['settings:read'],
    mfaRequired: false,
  });
  noSettingsRole = await RoleModel.create({
    key: 'no_settings_perms_role',
    name: 'No Settings Perms',
    permissions: ['content:read'],
    mfaRequired: false,
  });
});

after(async () => {
  await teardownTestEnv(env);
});

function authHeader(token) {
  return token ? { authorization: `Bearer ${token}` } : {};
}

async function getAdminSettings(token) {
  const res = await fetch(`${env.baseUrl}/api/v1/admin/settings`, { headers: authHeader(token) });
  const body = await res.json().catch(() => null);
  return { res, body };
}

async function putAdminSettings(token, payload) {
  const res = await fetch(`${env.baseUrl}/api/v1/admin/settings`, {
    method: 'PUT',
    headers: { ...authHeader(token), 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  return { res, body };
}

async function getPublicSettings() {
  const res = await fetch(`${env.baseUrl}/api/v1/public/settings`);
  const body = await res.json().catch(() => null);
  return { res, body };
}

// --- GET /api/v1/admin/settings ---

test('GET /admin/settings is rejected with 401 when unauthenticated', async () => {
  const { res, body } = await getAdminSettings(undefined);
  assert.equal(res.status, 401);
  assert.equal(body.code, 'UNAUTHENTICATED');
});

test('GET /admin/settings is rejected with 403 for a role without settings:read', async () => {
  const user = await createTestUser({ email: 'settings-get-noperm@example.test', roleKey: 'no_settings_perms_role' });
  const token = signAccessToken(user, noSettingsRole);
  const { res, body } = await getAdminSettings(token);
  assert.equal(res.status, 403);
  assert.equal(body.code, 'FORBIDDEN');
});

test('GET /admin/settings creates the singleton document with defaults on first read', async () => {
  const user = await createTestUser({ email: 'settings-get-first@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);

  const { res, body } = await getAdminSettings(token);
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.contactInboxEmail, null);
  assert.equal(body.data.financeContactEmail, null);
  assert.equal(body.data.maintenanceMode, false);
  assert.deepEqual(body.data.socialLinks, { linkedin: null, x: null, youtube: null, instagram: null, facebook: null });
  assert.deepEqual(body.data.donationBankDetails, {
    indiaAccountName: null,
    indiaBankName: null,
    fcraAccountName: null,
    fcraBankName: null,
    indiaAccountNumber: null,
    indiaBranch: null,
    indiaIfsc: null,
    fcraAccountNumber: null,
    fcraBranch: null,
    fcraIfsc: null,
    fcraSwift: null,
  });
  assert.ok(body.data._id);

  // A second read must return the same singleton row, not create another.
  const second = await getAdminSettings(token);
  assert.equal(second.body.data._id, body.data._id);
});

// --- PUT /api/v1/admin/settings ---

test('PUT /admin/settings is rejected with 401 when unauthenticated', async () => {
  const { res, body } = await putAdminSettings(undefined, { maintenanceMode: true });
  assert.equal(res.status, 401);
  assert.equal(body.code, 'UNAUTHENTICATED');
});

test('PUT /admin/settings is rejected with 403 for a role with settings:read but not settings:write', async () => {
  const user = await createTestUser({ email: 'settings-put-readonly@example.test', roleKey: 'settings_read_only_role' });
  const token = signAccessToken(user, readOnlyRole);
  const { res, body } = await putAdminSettings(token, { maintenanceMode: true });
  assert.equal(res.status, 403);
  assert.equal(body.code, 'FORBIDDEN');
});

test('PUT /admin/settings rejects an unknown top-level key with 422', async () => {
  const user = await createTestUser({ email: 'settings-put-unknown-key@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const { res, body } = await putAdminSettings(token, { notARealSetting: 'x' });
  assert.equal(res.status, 422);
  assert.equal(body.code, 'UNKNOWN_SETTING');
  assert.match(body.message, /notARealSetting/);
  assert.match(body.fieldErrors.setting, /Allowed keys:/);
});

test('PUT /admin/settings rejects an empty body with 422', async () => {
  const user = await createTestUser({ email: 'settings-put-empty@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const { res, body } = await putAdminSettings(token, {});
  assert.equal(res.status, 422);
  assert.equal(body.code, 'VALIDATION_ERROR');
});

test('PUT /admin/settings rejects an invalid contactInboxEmail with 422', async () => {
  const user = await createTestUser({ email: 'settings-put-bad-contact-email@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const { res, body } = await putAdminSettings(token, { contactInboxEmail: 'not-an-email' });
  assert.equal(res.status, 422);
  assert.equal(body.code, 'VALIDATION_ERROR');
});

test('PUT /admin/settings accepts null for contactInboxEmail (explicit clear)', async () => {
  const user = await createTestUser({ email: 'settings-put-null-contact-email@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const set = await putAdminSettings(token, { contactInboxEmail: 'hello@vyoma.org' });
  assert.equal(set.res.status, 200);
  assert.equal(set.body.data.contactInboxEmail, 'hello@vyoma.org');

  const cleared = await putAdminSettings(token, { contactInboxEmail: null });
  assert.equal(cleared.res.status, 200);
  assert.equal(cleared.body.data.contactInboxEmail, null);
});

test('PUT /admin/settings rejects an unknown socialLinks sub-key with 422', async () => {
  const user = await createTestUser({ email: 'settings-put-unknown-social-key@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const { res, body } = await putAdminSettings(token, { socialLinks: { tiktok: 'https://tiktok.com/@vyoma' } });
  assert.equal(res.status, 422);
  assert.equal(body.code, 'UNKNOWN_SETTING');
  assert.match(body.message, /tiktok/);
  assert.match(body.fieldErrors.socialLinks, /Allowed keys:/);
});

test('PUT /admin/settings merges a partial socialLinks update instead of replacing the whole sub-object', async () => {
  const user = await createTestUser({ email: 'settings-put-social-merge@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);

  const first = await putAdminSettings(token, { socialLinks: { linkedin: 'https://linkedin.com/company/vyoma' } });
  assert.equal(first.res.status, 200);
  assert.equal(first.body.data.socialLinks.linkedin, 'https://linkedin.com/company/vyoma');

  const second = await putAdminSettings(token, { socialLinks: { x: 'https://x.com/vyoma' } });
  assert.equal(second.res.status, 200);
  assert.equal(second.body.data.socialLinks.x, 'https://x.com/vyoma');
  assert.equal(
    second.body.data.socialLinks.linkedin,
    'https://linkedin.com/company/vyoma',
    'a partial socialLinks update must not wipe out a sibling key set by an earlier update'
  );
});

test('PUT /admin/settings rejects an unknown donationBankDetails sub-key with 422', async () => {
  const user = await createTestUser({ email: 'settings-put-unknown-bank-key@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const { res, body } = await putAdminSettings(token, { donationBankDetails: { swiftCode: 'ABCD1234' } });
  assert.equal(res.status, 422);
  assert.equal(body.code, 'UNKNOWN_SETTING');
  assert.match(body.message, /swiftCode/);
  assert.match(body.fieldErrors.donationBankDetails, /Allowed keys:/);
});

test('PUT /admin/settings merges a partial donationBankDetails update instead of replacing the whole sub-object', async () => {
  const user = await createTestUser({ email: 'settings-put-bank-merge@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);

  const first = await putAdminSettings(token, { donationBankDetails: { indiaAccountName: 'Vyoma Linguistic Labs' } });
  assert.equal(first.res.status, 200);

  const second = await putAdminSettings(token, { donationBankDetails: { fcraAccountName: 'Vyoma FCRA' } });
  assert.equal(second.res.status, 200);
  assert.equal(second.body.data.donationBankDetails.fcraAccountName, 'Vyoma FCRA');
  assert.equal(
    second.body.data.donationBankDetails.indiaAccountName,
    'Vyoma Linguistic Labs',
    'a partial donationBankDetails update must not wipe out a sibling key set by an earlier update'
  );
});

test('PUT /admin/settings rejects an invalid financeContactEmail with 422', async () => {
  const user = await createTestUser({ email: 'settings-put-bad-finance-email@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const { res, body } = await putAdminSettings(token, { financeContactEmail: 'nope' });
  assert.equal(res.status, 422);
  assert.equal(body.code, 'VALIDATION_ERROR');
});

test('PUT /admin/settings rejects a non-boolean maintenanceMode with 422', async () => {
  const user = await createTestUser({ email: 'settings-put-bad-maintenance@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const { res, body } = await putAdminSettings(token, { maintenanceMode: 'yes' });
  assert.equal(res.status, 422);
  assert.equal(body.code, 'VALIDATION_ERROR');
});

test('PUT /admin/settings on success records an audit log entry with the updated keys', async () => {
  const user = await createTestUser({ email: 'settings-put-audit@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);

  const before = await AuditLogModel.countDocuments({ action: 'settings.updated' });
  const { res } = await putAdminSettings(token, { maintenanceMode: true, financeContactEmail: 'finance@vyoma.org' });
  assert.equal(res.status, 200);

  const logs = await AuditLogModel.find({ action: 'settings.updated' }).sort({ createdAt: -1 });
  assert.equal(logs.length, before + 1);
  assert.equal(logs[0].actorEmail, user.email);
  assert.equal(logs[0].targetType, 'SiteSettings');
  assert.ok(logs[0].details.keys.includes('maintenanceMode'));
  assert.ok(logs[0].details.keys.includes('financeContactEmail'));
});

// --- GET /api/v1/public/settings ---

test('GET /public/settings requires no authentication', async () => {
  const { res, body } = await getPublicSettings();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
});

test('GET /public/settings exposes only the PUBLIC_KEYS allowlist, never maintenanceMode or the internal contact inbox', async () => {
  const { body } = await getPublicSettings();
  assert.deepEqual(Object.keys(body.data).sort(), ['donationBankDetails', 'financeContactEmail', 'socialLinks'].sort());
  assert.equal('maintenanceMode' in body.data, false);
  assert.equal('contactInboxEmail' in body.data, false);
});

test('GET /public/settings reflects a public value written through the admin PUT endpoint', async () => {
  const user = await createTestUser({ email: 'settings-public-reflects@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  await putAdminSettings(token, { financeContactEmail: 'public-check@vyoma.org' });

  const { body } = await getPublicSettings();
  assert.equal(body.data.financeContactEmail, 'public-check@vyoma.org');
});

// QA Bug 4: the internal contact-form inbox is admin-only data.
test('QA Bug 4: an internal contact inbox saved by an admin is never returned by the unauthenticated public endpoint, but stays readable to the admin', async () => {
  const user = await createTestUser({ email: 'settings-inbox-private@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  await putAdminSettings(token, { contactInboxEmail: 'private.person@example.test' });

  const { res, body } = await getPublicSettings();
  assert.equal(res.status, 200);
  assert.equal('contactInboxEmail' in body.data, false);
  assert.doesNotMatch(JSON.stringify(body), /private\.person@example\.test/);

  const admin = await getAdminSettings(token);
  assert.equal(admin.body.data.contactInboxEmail, 'private.person@example.test');
});

// BUG-05: optional donation bank account details. Valid values are stored
// normalised and returned publicly; invalid formats are refused with the
// field named; empty clears a field; the existing name fields are unchanged.
test('PUT /admin/settings stores optional bank account details in normalised form and exposes them publicly', async () => {
  const user = await createTestUser({ email: 'settings-bank-details@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const { res, body } = await putAdminSettings(token, {
    donationBankDetails: {
      indiaAccountName: 'Test Foundation',
      indiaAccountNumber: ' 1234 5678 9012 ',
      indiaBranch: ' Test Branch ',
      indiaIfsc: 'abcd0123456',
      fcraAccountNumber: '000011112222',
      fcraIfsc: 'TEST0654321',
      fcraSwift: 'testinbbxxx',
    },
  });
  assert.equal(res.status, 200, JSON.stringify(body));
  const bank = body.data.donationBankDetails;
  assert.equal(bank.indiaAccountName, 'Test Foundation');
  assert.equal(bank.indiaAccountNumber, '123456789012');
  assert.equal(bank.indiaBranch, 'Test Branch');
  assert.equal(bank.indiaIfsc, 'ABCD0123456');
  assert.equal(bank.fcraSwift, 'TESTINBBXXX');
  assert.equal(bank.fcraBranch, null);

  const pub = await getPublicSettings();
  assert.equal(pub.body.data.donationBankDetails.indiaIfsc, 'ABCD0123456');
  assert.equal(pub.body.data.donationBankDetails.fcraAccountNumber, '000011112222');

  const cleared = await putAdminSettings(token, { donationBankDetails: { indiaBranch: '', fcraSwift: null } });
  assert.equal(cleared.res.status, 200);
  assert.equal(cleared.body.data.donationBankDetails.indiaBranch, null);
  assert.equal(cleared.body.data.donationBankDetails.fcraSwift, null);
  assert.equal(cleared.body.data.donationBankDetails.indiaIfsc, 'ABCD0123456', 'untouched fields are kept');
});

test('PUT /admin/settings refuses badly formatted bank account details and stores nothing from that request', async () => {
  const user = await createTestUser({ email: 'settings-bank-invalid@example.test', roleKey: 'admin' });
  const token = signAccessToken(user, adminRole);
  const before = (await getAdminSettings(token)).body.data.donationBankDetails;
  for (const bad of [
    { indiaAccountNumber: '12AB34' },
    { indiaAccountNumber: '123' },
    { indiaIfsc: 'ABCD1234567' },
    { fcraIfsc: 'SHORT' },
    { fcraSwift: 'NOT-A-BIC' },
    { indiaBranch: 'x'.repeat(201) },
    { fcraAccountNumber: 12345678 },
  ]) {
    const { res, body } = await putAdminSettings(token, { donationBankDetails: { ...bad, indiaBankName: 'Must Not Save' } });
    assert.equal(res.status, 422, JSON.stringify(bad));
    assert.equal(body.code, 'VALIDATION_ERROR');
    assert.ok(Object.keys(body.details || body.fieldErrors || {}).length || body.message, 'an explanation is returned');
  }
  const after = (await getAdminSettings(token)).body.data.donationBankDetails;
  assert.deepEqual(after, before);
  const unknown = await putAdminSettings(token, { donationBankDetails: { indiaPin: '1234' } });
  assert.equal(unknown.res.status, 422);
  assert.equal(unknown.body.code, 'UNKNOWN_SETTING');
});
