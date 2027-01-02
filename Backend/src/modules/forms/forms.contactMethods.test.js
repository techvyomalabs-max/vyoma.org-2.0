// BUG-06: the Contact page form needs at least one way to reach the sender
// -- a valid email address or a valid phone number (stored as `mobile`).
// Same end-to-end harness as forms.publicRouting.test.js (its own file, so
// the real per-process submission rate limit starts fresh): the real Express
// app and mailer, the Gmail API transport with fake OAuth values, and
// globalThis.fetch stubbed for Google's endpoints only. No real email is
// sent and nothing leaves the process; the database is a throwaway
// in-memory MongoDB.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

const PERSONAL_INBOX = 'qa.personal.inbox@gmail.com';
const SENDER_ACCOUNT = 'qa-sender@example.test';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';

let mem;
let app;
let server;
let baseUrl;
let env;
let FormSubmissionModel;
let ensureSiteSettings;
let updateSiteSettings;
let resetSpamState;
let resetGmail;
let routing;
let gmailEnvBackup;
let mailProviderBackup;
let originalFetch;
let sent = [];
let gmailSendStatus = 200;

function decodeRaw(raw) {
  return Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function header(mime, name) {
  const m = mime.match(new RegExp(`^${name}: (.*)$`, 'mi'));
  return m ? m[1].trim() : null;
}

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  ({ env } = await import('../../config/env.js'));
  ({ FormSubmissionModel } = await import('./formSubmission.model.js'));
  ({ ensureSiteSettings, updateSiteSettings } = await import('../settings/siteSettingsStore.js'));
  ({ resetSpamState } = await import('../../middleware/spamShield.js'));
  ({ _resetGmailApiMailerStateForTests: resetGmail } = await import('../../services/gmailApiMailer.js'));
  routing = await import('./publicFormRouting.js');
  const { createApp } = await import('../../app.js');
  app = createApp();
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  gmailEnvBackup = { ...env.gmailOAuth };
  mailProviderBackup = env.mailProvider;
  env.mailProvider = 'gmail-api';
  Object.assign(env.gmailOAuth, {
    clientId: 'test-client-id.apps.googleusercontent.com',
    clientSecret: 'test-client-secret',
    refreshToken: 'test-refresh-token',
    tokenUri: GOOGLE_TOKEN,
    user: SENDER_ACCOUNT,
  });

  originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const u = String(url);
    if (u === GOOGLE_TOKEN) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'fake-token', expires_in: 3600 }) };
    }
    if (u.startsWith('https://gmail.googleapis.com/')) {
      if (gmailSendStatus === 'network') throw new TypeError('fetch failed');
      if (gmailSendStatus === 200) sent.push(decodeRaw(JSON.parse(options.body).raw));
      return { ok: gmailSendStatus === 200, status: gmailSendStatus, json: async () => ({ id: 'fake-message-id' }) };
    }
    if (u.startsWith('https://')) throw new Error(`unexpected outbound request in test: ${u}`);
    return originalFetch(url, options);
  };

  // The stored setting holds a personal mailbox, exactly the situation that
  // previously redirected every public submission.
  await ensureSiteSettings({ insertValues: { contactInboxEmail: PERSONAL_INBOX, financeContactEmail: 'accounts@vyomalabs.in' } });
});

after(async () => {
  globalThis.fetch = originalFetch;
  env.mailProvider = mailProviderBackup;
  Object.assign(env.gmailOAuth, gmailEnvBackup);
  resetGmail();
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(() => {
  sent = [];
  gmailSendStatus = 200;
  resetSpamState();
});

async function submit(formKey, values, sourceUrl = '/') {
  const res = await originalFetch(`${baseUrl}/api/v1/forms/${formKey}/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values, consent: true, sourceUrl }),
  });
  return { res, body: await res.json() };
}


test('Contact page: phone only is accepted; the team notification shows the phone, with no Reply-To and no auto-reply', async () => {
  const { res, body } = await submit('contact', { name: 'Phone Only', email: '', mobile: '+91 98765 43210', reason: 'General', message: 'Please call me back.' }, '/contact');
  assert.equal(res.status, 201, JSON.stringify(body));
  assert.equal(sent.length, 1, 'team notification only -- there is no address for an auto-reply');
  assert.equal(header(sent[0], 'To'), 'support@vyomalabs.in');
  assert.equal(header(sent[0], 'Reply-To'), null);
  assert.match(sent[0], /Phone/);
  assert.match(sent[0], /\+91 98765 43210/);
  const stored = await FormSubmissionModel.findById(body.data.submissionId).lean();
  assert.equal(stored.values.mobile, '+91 98765 43210');
  assert.equal('email' in stored.values, false, 'no blank email is stored');
  assert.equal(stored.notificationSent, true);
  assert.notEqual(stored.autoReplySent, true);
});

test('Contact page: email only, and email plus phone, keep the existing Reply-To and auto-reply', async () => {
  const emailOnly = await submit('contact', { name: 'Email Only', email: 'email.only@example.test', reason: 'General', message: 'Email only.' }, '/contact');
  assert.equal(emailOnly.res.status, 201);
  assert.equal(sent.length, 2);
  assert.equal(header(sent[0], 'Reply-To'), 'email.only@example.test');
  sent = [];
  resetSpamState();
  const both = await submit('contact', { name: 'Both Given', email: 'both@example.test', mobile: '(555) 123-4567', reason: 'General', message: 'Both.' }, '/contact');
  assert.equal(both.res.status, 201);
  assert.equal(sent.length, 2);
  assert.match(sent[0], /\(555\) 123-4567/);
  assert.equal(header(sent[1], 'To'), 'both@example.test');
});

test('Contact page: missing or invalid contact details are refused with field errors and nothing is sent or stored', async () => {
  const before = await FormSubmissionModel.countDocuments();
  const cases = [
    [{ email: '', mobile: '' }, ['email', 'mobile']],
    [{}, ['email', 'mobile']],
    [{ email: 'not-an-email' }, ['email']],
    [{ mobile: '12ab' }, ['mobile']],
    [{ email: 'valid@example.test', mobile: '123' }, ['mobile']],
    [{ email: 'bad@', mobile: '+44 20 7946 0958' }, ['email']],
    [{ mobile: '+91 98765 43210', subject: 'Careers: Developer' }, ['email']],
  ];
  for (const [contact, fields] of cases) {
    resetSpamState();
    const { res, body } = await submit('contact', { name: 'Check Person', reason: 'General', message: 'Validation check.', ...contact }, '/contact');
    assert.equal(res.status, 422, JSON.stringify(contact));
    assert.deepEqual(Object.keys(body.fieldErrors).sort(), fields, JSON.stringify(contact));
  }
  assert.equal(sent.length, 0);
  assert.equal(await FormSubmissionModel.countDocuments(), before);
});

test('other forms are unchanged: CSR enquiry and newsletter still require an email', async () => {
  const csr = await submit('csr-enquiry', { name: 'Uma K', organisation: 'Example Ltd', mobile: '+91 98765 43210', projectOfInterest: 'Project A', message: 'CSR enquiry.' }, '/join-us/csr-projects');
  assert.equal(csr.res.status, 422);
  assert.ok(csr.body.fieldErrors.email);
  resetSpamState();
  const news = await submit('newsletter', { mobile: '+91 98765 43210' }, '/media/blog');
  assert.equal(news.res.status, 422);
  assert.ok(news.body.fieldErrors.email);
});
