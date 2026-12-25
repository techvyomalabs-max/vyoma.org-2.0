import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let mem;
let FormSubmissionModel;
let NewsletterWelcomeKeyModel;
let claimNewsletterWelcome;
let resetSpamState;
let buildNewsletterSubscriberConfirmationEmail;
let app;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  ({ FormSubmissionModel } = await import('./formSubmission.model.js'));
  ({ NewsletterWelcomeKeyModel } = await import('./newsletterWelcomeKey.model.js'));
  ({ claimNewsletterWelcome } = await import('./forms.controller.js'));
  ({ resetSpamState } = await import('../../middleware/spamShield.js'));
  ({ buildNewsletterSubscriberConfirmationEmail } = await import('../../services/emailTemplates/formNotification.js'));
  const { createApp } = await import('../../app.js');
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  await mem.stop();
});

async function subscribe(email) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/forms/newsletter/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: { email },
        sourceUrl: 'http://localhost:3000/media/blog',
      }),
    });
    return { res, body: await res.json() };
  } finally {
    server.close();
  }
}

test('buildNewsletterSubscriberConfirmationEmail renders subscriber email and Vyoma Blog link', () => {
  const email = buildNewsletterSubscriberConfirmationEmail('reader@example.org');
  assert.match(email.subject, /Welcome to the Vyoma Blog & Newsletter/i);
  assert.match(email.html, /reader@example\.org/);
  assert.match(email.html, /https:\/\/vyoma\.org\/media\/blog/);
  assert.match(email.text, /reader@example\.org/);
});

test('newsletter: a repeat sign-up gets the same 201 response (never reveals who is subscribed), is still recorded, and the welcome key is created once', async () => {
  await FormSubmissionModel.deleteMany({ formKey: 'newsletter' });
  await NewsletterWelcomeKeyModel.deleteMany({});

  resetSpamState();
  const first = await subscribe('Reader@Example.ORG');
  // A later sign-up, outside the anti-spam duplicate window.
  resetSpamState();
  const second = await subscribe('reader@example.org ');

  assert.equal(first.res.status, 201);
  assert.equal(second.res.status, 201);
  assert.deepEqual(Object.keys(first.body.data).sort(), ['submissionId']);
  assert.deepEqual(Object.keys(second.body.data).sort(), ['submissionId']);
  assert.notEqual(first.body.data.submissionId, second.body.data.submissionId);

  assert.equal(await FormSubmissionModel.countDocuments({ formKey: 'newsletter' }), 2, 'both sign-ups are recorded (the subscriber list groups by address)');
  const keys = await NewsletterWelcomeKeyModel.find({}).lean();
  assert.deepEqual(keys.map((k) => k._id), ['reader@example.org']);
});

test('newsletter: concurrent first sign-ups for one address claim the welcome email exactly once', async () => {
  await FormSubmissionModel.deleteMany({ formKey: 'newsletter' });
  await NewsletterWelcomeKeyModel.deleteMany({});

  const results = await Promise.all(Array.from({ length: 8 }, () => claimNewsletterWelcome('Same@Example.org')));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await NewsletterWelcomeKeyModel.countDocuments({}), 1);
});

test('newsletter: an address that subscribed before the welcome email existed never gets it late', async () => {
  await FormSubmissionModel.deleteMany({ formKey: 'newsletter' });
  await NewsletterWelcomeKeyModel.deleteMany({});
  await FormSubmissionModel.create({ formKey: 'newsletter', values: { email: ' Legacy@Example.org ' } });

  assert.equal(await claimNewsletterWelcome('legacy@example.org'), false);
  assert.equal(await claimNewsletterWelcome('legacy@example.org'), false);
  assert.equal(await claimNewsletterWelcome('new@example.org'), true);
});

test('newsletter: an immediate identical repeat is throttled by the anti-spam duplicate guard (same for any address)', async () => {
  await FormSubmissionModel.deleteMany({ formKey: 'newsletter' });
  await NewsletterWelcomeKeyModel.deleteMany({});
  resetSpamState();

  const first = await subscribe('repeat@example.org');
  const second = await subscribe('repeat@example.org');
  assert.equal(first.res.status, 201);
  assert.equal(second.res.status, 429);
  assert.equal(second.body.code, 'SPAM_DUPLICATE_SUBMISSION');
  assert.equal(await FormSubmissionModel.countDocuments({ formKey: 'newsletter' }), 1);
  resetSpamState();
});
