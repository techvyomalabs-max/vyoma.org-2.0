import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let mem;
let FormSubmissionModel;
let buildNewsletterSubscriberConfirmationEmail;
let app;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  ({ FormSubmissionModel } = await import('./formSubmission.model.js'));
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

test('newsletter subscription rejects duplicate emails case-insensitively with 409 ALREADY_SUBSCRIBED', async () => {
  await FormSubmissionModel.deleteMany({ formKey: 'newsletter' });

  const first = await subscribe('Reader@Example.ORG');
  assert.equal(first.res.status, 201);
  assert.ok(first.body.data.submissionId);
  assert.equal(typeof first.body.data.subscriberNotificationSent, 'boolean');

  const second = await subscribe('reader@example.org');
  assert.equal(second.res.status, 409);
  assert.equal(second.body.code, 'ALREADY_SUBSCRIBED');

  const count = await FormSubmissionModel.countDocuments({ formKey: 'newsletter' });
  assert.equal(count, 1);
});
