// Site settings singleton under concurrency: repeated concurrent first
// requests (public reads, administrator reads and administrator updates)
// on an empty collection must always leave exactly one settings document,
// and an existing settings document that predates the singleton key is
// adopted, never replaced by defaults. Throwaway in-memory MongoDB owned by
// this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { settingsRouter, settingsPublicRouter } from './settings.routes.js';
import { SiteSettingsModel, SITE_SETTINGS_KEY } from './setting.model.js';
import { ensureSiteSettings, findSiteSettings } from './siteSettingsStore.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const ITERATIONS = Number(process.env.SETTINGS_STRESS_ITERATIONS) || 40;
const PARALLEL = 40;

const superAdmin = { id: String(new mongoose.Types.ObjectId()), email: 'super_admin@example.test', roleKey: 'super_admin', permissions: ['*'] };
const marketing = {
  id: String(new mongoose.Types.ObjectId()),
  email: 'marketing_admin@example.test',
  roleKey: 'marketing_admin',
  permissions: ['settings:marketing:read', 'settings:marketing:write'],
};

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use('/api/v1/public', settingsPublicRouter);
  app.use('/api/v1/admin/settings', (req, _res, next) => {
    req.user = req.get('x-test-role') === 'marketing' ? marketing : superAdmin;
    next();
  }, settingsRouter);
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

// The singleton key index is never built automatically (autoIndex is off);
// on a deployed database it exists only after the explicit, approved
// creation step. Tests run both with and without it.
async function freshCollection({ withIndex = true } = {}) {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  if (withIndex) await SiteSettingsModel.createIndexes();
}

beforeEach(() => freshCollection());

async function hasSingletonIndex() {
  const indexes = await collection().indexes().catch(() => []);
  return indexes.some((i) => i.key.singletonKey === 1);
}

const collection = () => mongoose.connection.collection('sitesettings');

async function call(method, path, { body, role } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(role ? { 'x-test-role': role } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = { raw: text.slice(0, 300) }; }
  return { status: res.status, body: parsed };
}

// A mix of every request that may create the settings document.
function firstRequest(i) {
  switch (i % 4) {
    case 0: return call('GET', '/public/settings');
    case 1: return call('GET', '/admin/settings');
    case 2: return call('PUT', '/admin/settings', { body: { maintenanceMode: false } });
    default: return call('PUT', '/admin/settings', { role: 'marketing', body: { socialLinks: { x: 'https://x.com/example' } } });
  }
}

for (const withIndex of [true, false]) test(`concurrent first requests (${PARALLEL} parallel x ${ITERATIONS} iterations, ${withIndex ? 'with' : 'without'} the singleton key index) always leave exactly one settings document`, async () => {
  let duplicates = 0;
  let failures = 0;
  for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
    // eslint-disable-next-line no-await-in-loop
    await freshCollection({ withIndex });
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await hasSingletonIndex(), withIndex);
    // eslint-disable-next-line no-await-in-loop
    const results = await Promise.all(Array.from({ length: PARALLEL }, (_, i) => firstRequest(i)));
    const failed = results.filter((r) => r.status !== 200);
    failures += failed.length;
    if (failed.length && failures === failed.length) console.log('first failure', JSON.stringify(failed[0]));
    // eslint-disable-next-line no-await-in-loop
    if ((await collection().countDocuments()) !== 1) duplicates += 1;
  }
  assert.equal(failures, 0, 'every request succeeded');
  assert.equal(duplicates, 0, `iterations with more than one settings document: ${duplicates}/${ITERATIONS}`);
});

test('concurrent creation through the shared helper produces one keyed document', async () => {
  const docs = await Promise.all(Array.from({ length: PARALLEL }, () => ensureSiteSettings({ lean: true })));
  assert.equal(new Set(docs.map((d) => String(d._id))).size, 1);
  const stored = await collection().find({}).toArray();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].singletonKey, SITE_SETTINGS_KEY);
});

test('the singleton key is never returned to administrators or the public', async () => {
  const admin = await call('GET', '/admin/settings');
  const updated = await call('PUT', '/admin/settings', { body: { maintenanceMode: true } });
  const pub = await call('GET', '/public/settings');
  for (const res of [admin, updated, pub]) {
    assert.equal(res.status, 200);
    assert.ok(!('singletonKey' in res.body.data));
  }
  assert.equal(updated.body.data.maintenanceMode, true);
});

test('an existing settings document without the key is adopted (oldest first), never replaced by defaults', async () => {
  const older = new mongoose.Types.ObjectId('000000000000000000000001');
  const newer = new mongoose.Types.ObjectId('000000000000000000000002');
  await collection().insertMany([
    { _id: newer, contactInboxEmail: 'newer@example.test', createdAt: new Date(), updatedAt: new Date() },
    { _id: older, contactInboxEmail: 'existing@example.test', socialLinks: { x: 'https://x.com/existing' }, createdAt: new Date(), updatedAt: new Date() },
  ]);
  const results = await Promise.all(Array.from({ length: PARALLEL }, (_, i) => firstRequest(i)));
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(await collection().countDocuments(), 2, 'no new document is created');
  const keyed = await collection().find({ singletonKey: SITE_SETTINGS_KEY }).toArray();
  assert.equal(keyed.length, 1, 'exactly one document carries the key');
  assert.equal(String(keyed[0]._id), String(older), 'the oldest document is adopted');
  assert.equal(keyed[0].contactInboxEmail, 'existing@example.test', 'existing values preserved');
  assert.equal((await collection().findOne({ _id: newer })).singletonKey, undefined, 'the other document is untouched');
  const admin = await call('GET', '/admin/settings');
  assert.equal(admin.body.data.contactInboxEmail, 'existing@example.test');
});

test('read-only lookups prefer the keyed document and never write', async () => {
  const stamp = new Date('2026-01-01T00:00:00.000Z');
  await collection().insertOne({ contactInboxEmail: 'legacy@example.test', createdAt: stamp, updatedAt: stamp });
  const beforeDoc = await collection().findOne({});
  assert.equal((await findSiteSettings()).contactInboxEmail, 'legacy@example.test');
  assert.deepEqual(await collection().findOne({}), beforeDoc, 'no write');
  await ensureSiteSettings();
  await collection().insertOne({ contactInboxEmail: 'later-legacy@example.test' });
  assert.equal((await findSiteSettings()).contactInboxEmail, 'legacy@example.test');
});

test('the database refuses a second keyed settings document', async () => {
  await ensureSiteSettings();
  await assert.rejects(collection().insertOne({ singletonKey: SITE_SETTINGS_KEY }), (err) => err.code === 11000);
});

test('the singleton key index tolerates existing documents without the key', async () => {
  await mongoose.connection.dropDatabase();
  await collection().insertMany([{ contactInboxEmail: 'a@example.test' }, { contactInboxEmail: 'b@example.test' }]);
  await SiteSettingsModel.createIndexes();
  const index = (await collection().indexes()).find((i) => i.key.singletonKey === 1);
  assert.ok(index?.unique && index.partialFilterExpression, 'a unique partial index exists');
  assert.equal(await collection().countDocuments(), 2, 'documents untouched by the index build');
});

test('starting the application never builds the singleton key index automatically', async () => {
  assert.equal(SiteSettingsModel.schema.get('autoIndex'), false);
  await mongoose.connection.dropDatabase();
  // A fresh connection initialises the model exactly as server startup does.
  const conn = await mongoose.createConnection(mem.getUri()).asPromise();
  try {
    assert.equal(conn.host, new URL(mem.getUri()).hostname);
    const model = conn.model('SiteSettings', SiteSettingsModel.schema);
    await model.init();
    await model.create({ contactInboxEmail: 'startup@example.test' });
    const indexes = await conn.collection('sitesettings').indexes();
    assert.deepEqual(indexes.map((i) => i.name), ['_id_'], 'only the default _id index exists');
  } finally {
    await conn.close();
  }
});

test('existing duplicate legacy documents without the index: one is adopted, none deleted, reads and writes agree, index build still succeeds', async () => {
  await freshCollection({ withIndex: false });
  const ids = ['000000000000000000000001', '000000000000000000000002', '000000000000000000000003'].map((h) => new mongoose.Types.ObjectId(h));
  // Inserted out of order: adoption follows _id (oldest), not insertion order.
  await collection().insertMany([
    { _id: ids[2], contactInboxEmail: 'third@example.test' },
    { _id: ids[0], contactInboxEmail: 'first@example.test' },
    { _id: ids[1], contactInboxEmail: 'second@example.test' },
  ]);
  const results = await Promise.all(Array.from({ length: PARALLEL }, (_, i) => firstRequest(i)));
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(await collection().countDocuments(), 3, 'no document is created or deleted');
  const keyed = await collection().find({ singletonKey: SITE_SETTINGS_KEY }).toArray();
  assert.deepEqual(keyed.map((d) => String(d._id)), [String(ids[0])], 'only the oldest is keyed');
  assert.equal(keyed[0].maintenanceMode, false, 'writes landed on the adopted document');
  assert.equal(keyed[0].socialLinks.x, 'https://x.com/example');
  for (const other of [ids[1], ids[2]]) {
    // eslint-disable-next-line no-await-in-loop
    const doc = await collection().findOne({ _id: other });
    assert.equal(doc.singletonKey, undefined);
    assert.equal(doc.maintenanceMode, undefined, 'other documents are never written');
  }
  assert.equal((await findSiteSettings()).contactInboxEmail, 'first@example.test', 'reads resolve the written document');
  const pub = await call('GET', '/public/settings');
  assert.equal(pub.body.data.socialLinks.x, 'https://x.com/example');
  await SiteSettingsModel.createIndexes();
  assert.equal(await hasSingletonIndex(), true, 'a later explicit index build succeeds');
});

test('concurrent adoption without the index keys exactly one document, repeatedly', async () => {
  for (let iteration = 0; iteration < 20; iteration += 1) {
    // eslint-disable-next-line no-await-in-loop
    await freshCollection({ withIndex: false });
    // eslint-disable-next-line no-await-in-loop
    await collection().insertMany([{ contactInboxEmail: 'a@example.test' }, { contactInboxEmail: 'b@example.test' }]);
    // eslint-disable-next-line no-await-in-loop
    const docs = await Promise.all(Array.from({ length: PARALLEL }, () => ensureSiteSettings({ lean: true })));
    assert.equal(new Set(docs.map((d) => String(d._id))).size, 1, 'every caller resolves the same document');
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await collection().countDocuments({ singletonKey: SITE_SETTINGS_KEY }), 1);
    // eslint-disable-next-line no-await-in-loop
    assert.equal(await collection().countDocuments(), 2);
  }
});
