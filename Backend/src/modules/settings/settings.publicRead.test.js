// SET-002: ordinary public settings reads do not write; initial creation,
// concurrent first reads, response format and social link filtering are
// preserved. Throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { settingsPublicRouter } from './settings.routes.js';
import { SiteSettingsModel, PUBLIC_KEYS } from './setting.model.js';
import { readTargetState, targetVersion } from '../approvals/approvalTargets.js';
import { errorHandler } from '../../middleware/errorHandler.js';

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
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

const readPublic = async () => {
  const res = await fetch(`${baseUrl}/public/settings`);
  return { status: res.status, body: await res.json() };
};
const collection = () => mongoose.connection.collection('sitesettings');

test('an ordinary public read leaves the stored settings document byte-for-byte unchanged', async () => {
  const stamp = new Date('2026-01-01T00:00:00.000Z');
  await collection().insertOne({
    financeContactEmail: 'finance@example.test',
    socialLinks: { linkedin: 'https://www.linkedin.com/company/example', x: 'javascript:alert(1)' },
    recentOperationIds: ['op-1'],
    createdAt: stamp,
    updatedAt: stamp,
  });
  const before = await collection().findOne({});
  const versionBefore = targetVersion('finance.finance-contact-email', (await readTargetState('finance.finance-contact-email')).current);
  for (let i = 0; i < 10; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await readPublic()).status, 200);
  }
  assert.deepEqual(await collection().findOne({}), before, 'no write: updatedAt and every field unchanged');
  const versionAfter = targetVersion('finance.finance-contact-email', (await readTargetState('finance.finance-contact-email')).current);
  assert.equal(versionAfter, versionBefore, 'approval version stable');
});

test('the response format is unchanged: only the public keys, with unsafe social links filtered', async () => {
  await collection().insertOne({
    financeContactEmail: 'finance@example.test',
    contactInboxEmail: 'private-inbox@example.test',
    socialLinks: { linkedin: 'https://www.linkedin.com/company/example', x: 'javascript:alert(1)' },
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const { status, body } = await readPublic();
  assert.equal(status, 200);
  assert.ok(Object.keys(body.data).every((key) => PUBLIC_KEYS.includes(key)), 'only public keys');
  assert.equal('contactInboxEmail' in body.data, false, 'internal contact inbox is never public (QA Bug 4)');
  assert.doesNotMatch(JSON.stringify(body), /private-inbox@example\.test/);
  assert.equal(PUBLIC_KEYS.includes('contactInboxEmail'), false);
  assert.equal(body.data.socialLinks.linkedin, 'https://www.linkedin.com/company/example');
  assert.equal(body.data.socialLinks.x, null, 'unsafe stored link filtered');
  assert.equal((await collection().findOne({})).socialLinks.x, 'javascript:alert(1)', 'storage unchanged');
});

test('the first read on an empty database creates exactly one settings document with defaults', async () => {
  const { status, body } = await readPublic();
  assert.equal(status, 200);
  assert.equal(await collection().countDocuments(), 1);
  const defaults = new SiteSettingsModel().toObject();
  for (const key of PUBLIC_KEYS) {
    if (key === 'socialLinks') continue;
    assert.deepEqual(body.data[key], defaults[key] ?? body.data[key], `default for ${key}`);
  }
});

test('concurrent first reads still produce exactly one settings document', async () => {
  const results = await Promise.all(Array.from({ length: 12 }, () => readPublic()));
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(await collection().countDocuments(), 1);
  const shapes = new Set(results.map((r) => JSON.stringify(r.body.data)));
  assert.equal(shapes.size, 1, 'every reader received the same settings');
});
