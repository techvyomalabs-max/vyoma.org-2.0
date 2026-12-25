// SET-001: social link validation on every administrator update path and
// filtering of unsafe stored values from the public settings response.
// Real settings + public settings routers behind a stub user; throwaway
// in-memory MongoDB.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { settingsRouter, settingsPublicRouter } from './settings.routes.js';
import { isValidSocialLink, publicSocialLinks, SOCIAL_LINK_DOMAINS } from './socialLinks.js';
import { ALLOWED_SOCIAL_KEYS } from './settings.controller.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const USERS = {
  admin: { id: String(new mongoose.Types.ObjectId()), email: 'admin@example.test', roleKey: 'admin', permissions: ['settings:read', 'settings:write'] },
  super: { id: String(new mongoose.Types.ObjectId()), email: 'super@example.test', roleKey: 'super_admin', permissions: ['*'] },
};
const UNSAFE = [
  'javascript:alert(document.cookie)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'data:text/html,<script>alert(1)</script>',
  'file:///etc/passwd', 'vbscript:msgbox(1)', 'http://www.linkedin.com/company/x', 'ftp://linkedin.com/x', '//www.linkedin.com/x',
  'www.linkedin.com/company/x', 'https://user:pass@www.linkedin.com/x', 'https://www.linkedin.com:8443/x', 'https://evil.example/www.linkedin.com',
  'https://www.linkedin.com.evil.example/x', 'https://evillinkedin.com/x', 'https://linkedin.com\\@evil.example/x',
  'https://xn--linkedn-yxa.com/x', `https://www.linkedin.com/${'a'.repeat(500)}`, '', 'not a url', 42, true, ['https://www.linkedin.com/x'], { href: 'x' },
];
const VALID = {
  linkedin: ['https://www.linkedin.com/company/vyoma', 'https://linkedin.com/in/someone', 'https://in.linkedin.com/company/x', 'https://lnkd.in/abc'],
  x: ['https://x.com/vyoma', 'https://twitter.com/vyoma', 'https://mobile.twitter.com/vyoma'],
  youtube: ['https://www.youtube.com/@vyoma', 'https://m.youtube.com/channel/x', 'https://youtu.be/abc123'],
  instagram: ['https://www.instagram.com/vyoma/', 'https://instagr.am/vyoma'],
  facebook: ['https://www.facebook.com/vyoma', 'https://m.facebook.com/vyoma', 'https://fb.com/vyoma', 'https://fb.me/vyoma'],
};

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = USERS[req.get('x-test-user')]; next(); });
  app.use('/api/v1/admin/settings', settingsRouter);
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

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
});

async function call(who, method, path, body) {
  const headers = who ? { 'x-test-user': who } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

// --- Validator ---------------------------------------------------------------------------

test('every supported platform has a domain list, and only those platforms', () => {
  assert.deepEqual(Object.keys(SOCIAL_LINK_DOMAINS).sort(), [...ALLOWED_SOCIAL_KEYS].sort());
});

test('legitimate platform URLs and domain variants are accepted; null clears', () => {
  for (const [platform, urls] of Object.entries(VALID)) {
    for (const url of urls) assert.equal(isValidSocialLink(platform, url), true, `${platform}: ${url}`);
    assert.equal(isValidSocialLink(platform, null), true);
  }
});

test('unsafe schemes, credentials, ports, malformed and deceptive hosts are refused', () => {
  for (const value of UNSAFE) assert.equal(isValidSocialLink('linkedin', value), false, JSON.stringify(value));
  assert.equal(isValidSocialLink('youtube', 'https://www.linkedin.com/x'), false, 'another platform\'s domain');
  assert.equal(isValidSocialLink('tiktok', 'https://tiktok.com/x'), false, 'unsupported platform');
  assert.equal(isValidSocialLink('__proto__', 'https://linkedin.com/x'), false);
});

test('the public filter returns unsafe values as null and keeps safe ones, without mutating input', () => {
  const stored = { linkedin: 'javascript:alert(1)', x: 'https://x.com/vyoma', youtube: null, instagram: 'http://instagram.com/x', facebook: undefined };
  const copy = JSON.parse(JSON.stringify(stored));
  assert.deepEqual(publicSocialLinks(stored), { linkedin: null, x: 'https://x.com/vyoma', youtube: null, instagram: null, facebook: null });
  assert.deepEqual(JSON.parse(JSON.stringify(stored)), copy);
});

// --- Core administrator update path ----------------------------------------------------------

test('Super Admin and Admin can no longer save unsafe social links (whole request refused, value not echoed)', async () => {
  for (const who of ['admin', 'super']) {
    for (const value of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'http://www.linkedin.com/x', 'https://u:p@www.linkedin.com/x', 'https://www.linkedin.com.evil.example/x']) {
      const res = await call(who, 'PUT', '/admin/settings', { socialLinks: { linkedin: value, x: 'https://x.com/ok' }, maintenanceMode: true });
      assert.equal(res.status, 422, `${who}: ${value}`);
      assert.deepEqual(res.body.fieldErrors, { invalidLinks: ['linkedin'] });
      assert.ok(!JSON.stringify(res.body).includes(value), 'value not echoed');
    }
  }
  const doc = await mongoose.connection.collection('sitesettings').findOne({});
  assert.ok(!doc || (doc.socialLinks?.x !== 'https://x.com/ok' && doc.maintenanceMode !== true), 'nothing partially applied');
});

test('Super Admin and Admin keep saving, merging and clearing valid links as before', async () => {
  assert.equal((await call('admin', 'PUT', '/admin/settings', { socialLinks: { linkedin: 'https://www.linkedin.com/company/vyoma' } })).status, 200);
  const second = await call('super', 'PUT', '/admin/settings', { socialLinks: { youtube: 'https://youtu.be/abc' } });
  assert.equal(second.status, 200);
  assert.equal(second.body.data.socialLinks.linkedin, 'https://www.linkedin.com/company/vyoma', 'partial update still merges');
  const cleared = await call('admin', 'PUT', '/admin/settings', { socialLinks: { linkedin: null } });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.data.socialLinks.linkedin, null);
});

// --- Historical unsafe values -------------------------------------------------------------------

test('historical unsafe stored links are never returned publicly, stay unchanged in storage and stay visible to core admins', async () => {
  await mongoose.connection.collection('sitesettings').insertOne({
    contactInboxEmail: 'inbox@example.test',
    socialLinks: { linkedin: 'javascript:alert(document.cookie)', x: 'https://x.com/vyoma', youtube: 'data:text/html,<script>1</script>', instagram: 'http://instagram.com/old', facebook: null },
    donationBankDetails: { indiaAccountName: 'A', indiaBankName: 'B', fcraAccountName: 'C', fcraBankName: 'D' },
    financeContactEmail: 'finance@example.test',
    maintenanceMode: false,
  });
  const before = await mongoose.connection.collection('sitesettings').findOne({});
  const pub = await call(null, 'GET', '/public/settings');
  assert.equal(pub.status, 200);
  assert.deepEqual(pub.body.data.socialLinks, { linkedin: null, x: 'https://x.com/vyoma', youtube: null, instagram: null, facebook: null });
  assert.ok(!JSON.stringify(pub.body).includes('javascript:') && !JSON.stringify(pub.body).includes('data:text'));
  assert.equal('contactInboxEmail' in pub.body.data, false, 'internal contact inbox is never public (QA Bug 4)');
  assert.deepEqual(pub.body.data.donationBankDetails, before.donationBankDetails);
  // The existing public read (findOneAndUpdate upsert, unchanged) refreshes
  // updatedAt; every stored value, including the unsafe links, is untouched.
  const { updatedAt: _a, ...afterRest } = await mongoose.connection.collection('sitesettings').findOne({});
  const { updatedAt: _b, ...beforeRest } = before;
  assert.deepEqual(afterRest, beforeRest, 'stored values never modified');
  const core = await call('admin', 'GET', '/admin/settings');
  assert.equal(core.body.data.socialLinks.linkedin, 'javascript:alert(document.cookie)', 'core admins can still see and correct it');
  const fixed = await call('admin', 'PUT', '/admin/settings', { socialLinks: { linkedin: 'https://www.linkedin.com/company/fixed' } });
  assert.equal(fixed.status, 200, 'an unrelated unsafe stored link does not block a valid correction');
});
