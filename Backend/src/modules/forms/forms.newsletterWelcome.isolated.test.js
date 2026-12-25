// Database-free checks of the newsletter welcome-email claim and of the
// public response shape (fake models via node:test mocks; never connects).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FormSubmissionModel } from './formSubmission.model.js';
import { NewsletterWelcomeKeyModel } from './newsletterWelcomeKey.model.js';
import { SiteSettingsModel } from '../settings/setting.model.js';
import { claimNewsletterWelcome, submitFormHandler } from './forms.controller.js';

function duplicateKeyError() {
  const err = new Error('E11000 duplicate key error');
  err.code = 11000;
  return err;
}

test('first-ever sign-up claims the welcome email', async (t) => {
  t.mock.method(FormSubmissionModel, 'exists', async () => null);
  const create = t.mock.method(NewsletterWelcomeKeyModel, 'create', async (doc) => doc);
  assert.equal(await claimNewsletterWelcome('  New@Example.ORG '), true);
  assert.deepEqual(create.mock.calls[0].arguments[0], { _id: 'new@example.org' });
});

test('an address whose welcome key already exists (duplicate key) does not get it again', async (t) => {
  t.mock.method(FormSubmissionModel, 'exists', async () => null);
  t.mock.method(NewsletterWelcomeKeyModel, 'create', async () => { throw duplicateKeyError(); });
  assert.equal(await claimNewsletterWelcome('again@example.org'), false);
});

test('an address with an earlier (pre-existing) sign-up is keyed but never gets a late welcome', async (t) => {
  t.mock.method(FormSubmissionModel, 'exists', async () => ({ _id: 'old' }));
  const create = t.mock.method(NewsletterWelcomeKeyModel, 'create', async (doc) => doc);
  assert.equal(await claimNewsletterWelcome('legacy@example.org'), false);
  assert.equal(create.mock.callCount(), 1);
});

test('the earlier-sign-up lookup matches the exact address, case-insensitively, with regex characters escaped', async (t) => {
  const exists = t.mock.method(FormSubmissionModel, 'exists', async () => null);
  t.mock.method(NewsletterWelcomeKeyModel, 'create', async (doc) => doc);
  await claimNewsletterWelcome('a.b+c@example.org');
  const re = exists.mock.calls[0].arguments[0]['values.email'].$regex;
  assert.ok(re.test('A.B+C@example.org '));
  assert.ok(!re.test('aXb+c@example.org'));
  assert.ok(!re.test('xa.b+c@example.org'));
});

test('other database errors are not swallowed', async (t) => {
  t.mock.method(FormSubmissionModel, 'exists', async () => null);
  t.mock.method(NewsletterWelcomeKeyModel, 'create', async () => { throw new Error('connection lost'); });
  await assert.rejects(() => claimNewsletterWelcome('x@example.org'), /connection lost/);
});

async function submitNewsletter(t, { alreadySubscribed }) {
  const settingsQuery = { sort: () => settingsQuery, select: () => settingsQuery, lean: async () => null };
  t.mock.method(SiteSettingsModel, 'findOne', () => settingsQuery);
  t.mock.method(FormSubmissionModel, 'exists', async () => (alreadySubscribed ? { _id: 'old' } : null));
  t.mock.method(NewsletterWelcomeKeyModel, 'create', async (doc) => {
    if (alreadySubscribed) throw duplicateKeyError();
    return doc;
  });
  t.mock.method(FormSubmissionModel, 'create', async (doc) => ({
    ...doc, _id: { toString: () => 'sub-1' }, createdAt: new Date(0), save: async () => {},
  }));
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  const errors = [];
  await submitFormHandler(
    { params: { formKey: 'newsletter' }, body: { values: { email: 'reader@example.org' } } },
    res,
    (e) => errors.push(e)
  );
  assert.deepEqual(errors, []);
  return res;
}

test('the public response is identical for a new and an already-subscribed address', async (t) => {
  let a; let b;
  await t.test('new address', async (tt) => { a = await submitNewsletter(tt, { alreadySubscribed: false }); });
  await t.test('existing address', async (tt) => { b = await submitNewsletter(tt, { alreadySubscribed: true }); });
  assert.equal(a.statusCode, 201);
  assert.equal(b.statusCode, 201);
  assert.deepEqual(a.body, b.body);
});
