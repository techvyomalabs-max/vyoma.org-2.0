// Department test-data script: target refusal, dry run, additive and
// idempotent insertion, preservation of existing records and accounts, and
// tagged cleanup. Throwaway in-memory MongoDB owned by this file; no real
// database is ever contacted.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  TARGET_DATABASE_NAME, REGISTRY_COLLECTION, TEST_FIXTURE_TAG, TestDataRefusedError,
  assertTestDataTarget, withVerifiedTestDataDatabase, prepareTestData, cleanupTestData, parseArgs, MANAGED_COLLECTIONS,
} from './prepareDepartmentTestData.js';
import { buildDepartmentTestFixtures } from './departmentTestData.fixtures.js';
import { DonationSchemeModel } from '../src/modules/donations/donationScheme.model.js';
import { DonationModel } from '../src/modules/donations/donation.model.js';
import { FormSubmissionModel } from '../src/modules/forms/formSubmission.model.js';
import { MediaModel } from '../src/modules/media/media.model.js';
import { SiteSettingsModel } from '../src/modules/settings/setting.model.js';
import { BlogCategoryModel } from '../src/modules/blog/blogCategory.model.js';
import { BlogPostModel } from '../src/modules/blog/blogPost.model.js';
import { buildFormScopeFilter } from '../src/modules/auth/departmentScopes.js';
import { VERIFIED_PAYMENT_STATUSES } from '../src/modules/donations/donationStatuses.js';

const { EJSON } = mongoose.mongo.BSON;
const EXPECTED = { donationschemes: 3, donations: 26, formsubmissions: 67, media: 13, sitesettings: 1, blogcategories: 3, blogposts: 5 };
const EXPECTED_TOTAL = Object.values(EXPECTED).reduce((a, b) => a + b, 0);
const NOW = new Date('2026-12-20T09:00:00Z');

let mem;
let db;

before(async () => {
  mem = await MongoMemoryServer.create();
  // As the script does: no background index builds or collection creation,
  // so before/after snapshots compare only what the script itself did.
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  await mongoose.connect(mem.getUri(TARGET_DATABASE_NAME));
  db = mongoose.connection.db;
});
after(async () => {
  await mongoose.disconnect();
  await mem.stop();
});
beforeEach(async () => {
  await db.dropDatabase();
});

async function snapshot() {
  const out = {};
  for (const { name } of await db.listCollections().toArray()) {
    out[name] = EJSON.stringify(await db.collection(name).find().sort({ _id: 1 }).toArray(), { relaxed: false });
  }
  return out;
}

async function seedAccounts() {
  await db.collection('users').insertMany([
    { email: 'existing-admin@example.test', roleKey: 'super_admin', passwordHash: 'x' },
    { email: 'existing-finance@example.test', roleKey: 'finance_admin', passwordHash: 'y' },
  ]);
  await db.collection('roles').insertMany([
    { key: 'super_admin', name: 'Super Admin', permissions: ['*'] },
    { key: 'finance_admin', name: 'Finance Admin', permissions: ['finance:dashboard'] },
  ]);
}

const accountsSnapshot = async () => ({
  users: EJSON.stringify(await db.collection('users').find().sort({ _id: 1 }).toArray()),
  roles: EJSON.stringify(await db.collection('roles').find().sort({ _id: 1 }).toArray()),
});

// ------------------------------------------------------------ target checks
const LOCAL_TARGET = `mongodb://127.0.0.1:27017/${TARGET_DATABASE_NAME}`;

test('accepts only the exact local integration database', () => {
  assert.deepEqual(assertTestDataTarget(LOCAL_TARGET, { nodeEnv: 'development' }), { host: '127.0.0.1', port: 27017, dbName: TARGET_DATABASE_NAME });
  assert.equal(assertTestDataTarget(`mongodb://localhost/${TARGET_DATABASE_NAME}`, { nodeEnv: 'development' }).port, 27017);
});

test('refuses remote, SRV, multi-host, other, protected and missing database targets', () => {
  const refused = [
    `mongodb://db.example.test:27017/${TARGET_DATABASE_NAME}`,
    `mongodb+srv://cluster.example.test/${TARGET_DATABASE_NAME}`,
    `mongodb://127.0.0.1:27017,127.0.0.1:27018/${TARGET_DATABASE_NAME}`,
    'mongodb://127.0.0.1:27017/vyoma_2_0_test',
    'mongodb://127.0.0.1:27017/some_other_local_db',
    'mongodb://127.0.0.1:27017/vyoma_migration_dryrun',
    'mongodb://127.0.0.1:27017/',
    'mongodb://127.0.0.1:27017',
    '',
    undefined,
  ];
  for (const uri of refused) {
    assert.throws(() => assertTestDataTarget(uri, { nodeEnv: 'development' }), TestDataRefusedError, String(uri));
  }
});

test('refuses when NODE_ENV is production', () => {
  assert.throws(() => assertTestDataTarget(LOCAL_TARGET, { nodeEnv: 'production' }), /production/);
});

test('refuses before connecting when the target is not permitted', async () => {
  let connected = false;
  let ran = false;
  await assert.rejects(
    withVerifiedTestDataDatabase(async () => { ran = true; }, {
      mongodbUri: 'mongodb://127.0.0.1:27017/vyoma_migration_dryrun', nodeEnv: 'development',
      connect: async () => { connected = true; }, disconnect: async () => {},
    }),
    TestDataRefusedError
  );
  assert.equal(connected, false);
  assert.equal(ran, false);
});

test('refuses when the live connection does not match the verified target', async () => {
  const other = await mongoose.createConnection(mem.getUri('some_other_local_db')).asPromise();
  let ran = false;
  try {
    await assert.rejects(
      withVerifiedTestDataDatabase(async () => { ran = true; }, {
        mongodbUri: mem.getUri(TARGET_DATABASE_NAME), nodeEnv: 'development',
        connect: async () => {}, disconnect: async () => {}, getConnection: () => other,
      }),
      /live database connection does not match/
    );
    // Same database name, different port.
    await assert.rejects(
      withVerifiedTestDataDatabase(async () => { ran = true; }, {
        mongodbUri: LOCAL_TARGET, nodeEnv: 'development',
        connect: async () => {}, disconnect: async () => {}, getConnection: () => mongoose.connection,
      }),
      /live database connection does not match/
    );
  } finally {
    await other.close();
  }
  assert.equal(ran, false);
});

test('verified local connection runs the dry run through the full CLI path', async () => {
  const before = await snapshot();
  const summary = await withVerifiedTestDataDatabase(({ db: handle }) => prepareTestData({ db: handle, now: NOW }), {
    mongodbUri: mem.getUri(TARGET_DATABASE_NAME), nodeEnv: 'development',
    connect: async () => {}, disconnect: async () => {}, getConnection: () => mongoose.connection,
  });
  assert.equal(summary.dryRun, true);
  assert.equal(summary.plannedTotal, EXPECTED_TOTAL);
  assert.deepEqual(await snapshot(), before);
  assert.equal(mongoose.get('autoIndex'), false, 'the script disables automatic index builds before connecting');
  assert.equal(mongoose.get('autoCreate'), false, 'and automatic collection creation');
});

test('argument parsing: dry run by default, unknown arguments refused', () => {
  assert.deepEqual(parseArgs([]), { confirm: false, cleanup: false });
  assert.deepEqual(parseArgs(['--cleanup']), { confirm: false, cleanup: true });
  assert.deepEqual(parseArgs(['--cleanup', '--confirm']), { confirm: true, cleanup: true });
  assert.throws(() => parseArgs(['--force']), TestDataRefusedError);
});

// ------------------------------------------------------------------ fixtures
test('every fixture passes Mongoose model validation', () => {
  const models = { donationSchemes: DonationSchemeModel, donations: DonationModel, formSubmissions: FormSubmissionModel, media: MediaModel, siteSettings: SiteSettingsModel, blogCategories: BlogCategoryModel, blogPosts: BlogPostModel };
  const fixtures = buildDepartmentTestFixtures({ now: NOW });
  for (const [group, Model] of Object.entries(models)) {
    assert.ok(fixtures[group].length > 0, group);
    for (const { doc } of fixtures[group]) assert.equal(new Model(doc).validateSync(), undefined, `${group} ${doc._id}`);
  }
});

test('fixtures are deterministic and synthetic', () => {
  const a = buildDepartmentTestFixtures({ now: NOW });
  const b = buildDepartmentTestFixtures({ now: NOW });
  assert.equal(EJSON.stringify(a), EJSON.stringify(b));
  const text = EJSON.stringify(a);
  for (const email of text.match(/[\w.+-]+@[\w.-]+/g)) assert.match(email, /@example\.test$/);
  for (const { doc } of a.donations) {
    assert.equal(doc.donor.phone, undefined);
    assert.equal(doc.donor.pan, undefined);
    assert.equal(doc.donor.address, undefined);
  }
});

// ---------------------------------------------------------------- prepare
test('dry run writes nothing and reports planned counts', async () => {
  await seedAccounts();
  const before = await snapshot();
  const summary = await prepareTestData({ db, now: NOW });
  assert.deepEqual(await snapshot(), before);
  assert.equal(summary.dryRun, true);
  assert.equal(summary.insertedTotal, 0);
  assert.equal(summary.plannedTotal, EXPECTED_TOTAL);
  for (const [name, count] of Object.entries(EXPECTED)) assert.equal(summary.collections[name].planned, count, name);
  assert.equal((await db.listCollections({ name: REGISTRY_COLLECTION }).toArray()).length, 0);
});

test('confirmed run inserts tagged, registered, valid records and leaves users and roles untouched', async () => {
  await seedAccounts();
  const accounts = await accountsSnapshot();
  const summary = await prepareTestData({ db, confirm: true, now: NOW });
  assert.equal(summary.insertedTotal, EXPECTED_TOTAL);

  const registry = await db.collection(REGISTRY_COLLECTION).find().toArray();
  assert.equal(registry.length, EXPECTED_TOTAL);
  for (const [name, count] of Object.entries(EXPECTED)) {
    const docs = await db.collection(name).find().toArray();
    assert.equal(docs.length, count, name);
    for (const doc of docs) {
      assert.equal(doc.testFixtureTag, TEST_FIXTURE_TAG);
      assert.ok(registry.some((r) => r.collection === name && String(r.documentId) === String(doc._id)), `${name} ${doc._id} registered`);
    }
  }
  // Stored documents still validate against their models (tag is the only extra field).
  const models = { donationschemes: DonationSchemeModel, donations: DonationModel, formsubmissions: FormSubmissionModel, media: MediaModel, sitesettings: SiteSettingsModel, blogcategories: BlogCategoryModel, blogposts: BlogPostModel };
  for (const [name, Model] of Object.entries(models)) {
    for (const raw of await db.collection(name).find().toArray()) {
      const { testFixtureTag, ...doc } = raw;
      assert.equal(new Model(doc).validateSync(), undefined, `${name} ${raw._id}`);
    }
  }
  assert.deepEqual(await accountsSnapshot(), accounts);
});

test('inserted data covers department routing, statuses, currencies and the IST midnight boundary', async () => {
  await prepareTestData({ db, confirm: true, now: NOW });
  const forms = db.collection('formsubmissions');
  assert.equal(await forms.countDocuments(buildFormScopeFilter('finance_admin')), 12);
  assert.equal(await forms.countDocuments(buildFormScopeFilter('marketing_admin')), 18);
  assert.equal(await forms.countDocuments(buildFormScopeFilter('hr_admin')), 30);
  assert.ok((await forms.countDocuments(buildFormScopeFilter('hr_admin'))) > 25);
  assert.equal(await forms.countDocuments({ formKey: 'csr-enquiry' }), 2);
  assert.ok(await forms.countDocuments({ status: 'handled' }));
  assert.ok(await forms.countDocuments({ status: 'new' }));

  const donations = db.collection('donations');
  assert.equal(await donations.countDocuments({ status: { $in: VERIFIED_PAYMENT_STATUSES } }), 18);
  assert.equal(await donations.countDocuments({ status: { $nin: VERIFIED_PAYMENT_STATUSES } }), 8);
  assert.ok(await donations.countDocuments({ currency: 'USD', status: 'paid_verified' }));
  assert.ok(await donations.countDocuments({ 'receipt.status': 'sent', 'receipt.receiptNo': { $ne: null } }));
  assert.ok(await donations.countDocuments({ 'receipt.status': 'pending', 'receipt.receiptNo': null, status: 'paid_verified' }));
  const paidTimes = (await donations.find({ paidAt: { $ne: null } }).toArray()).map((d) => d.paidAt.toISOString().slice(11, 19));
  assert.ok(paidTimes.includes('18:29:59') && paidTimes.includes('18:30:00'));
  const oldest = await donations.find({ paidAt: { $ne: null } }).sort({ paidAt: 1 }).limit(1).next();
  assert.ok(NOW - oldest.paidAt > 40 * 86400000 && NOW - oldest.paidAt < 46 * 86400000);

  const media = db.collection('media');
  assert.equal(await media.countDocuments({ sharedWithDepartments: 'blog', visibility: 'public', kind: 'image' }), 2);
  for (const dept of ['finance', 'marketing', 'hr', 'blog']) assert.ok(await media.countDocuments({ department: dept }), dept);
  assert.ok(await media.countDocuments({ department: { $exists: false } }));
  assert.equal(await media.countDocuments({ url: { $not: /^https:\/\/example\.test\// } }), 0);
  assert.equal(await db.collection('blogposts').countDocuments({ status: 'published' }), 3);
  assert.equal(await db.collection('blogposts').countDocuments({ status: 'draft' }), 2);
  assert.equal((await db.listCollections({ name: 'blogpostrevisions' }).toArray()).length, 0);
});

test('second confirmed run inserts nothing and modifies nothing', async () => {
  await prepareTestData({ db, confirm: true, now: NOW });
  const afterFirst = await snapshot();
  const second = await prepareTestData({ db, confirm: true, now: new Date(NOW.getTime() + 86400000) });
  assert.equal(second.insertedTotal, 0);
  assert.equal(second.plannedTotal, 0);
  for (const [name, count] of Object.entries(EXPECTED)) {
    assert.equal(second.collections[name].alreadyPresent, count, name);
    assert.equal(second.collections[name].skippedExisting.length, 0, name);
  }
  assert.deepEqual(await snapshot(), afterFirst);
});

async function seedPreExisting() {
  const scheme = await db.collection('donationschemes').insertOne({ slug: 'test-scholarship-fund', name: 'Existing Scheme', description: 'Pre-existing', status: 'inactive', amountOptions: [1] });
  await db.collection('blogposts').insertOne({ slug: 'test-published-event-recap', status: 'draft', data: null, draftData: { title: 'Existing draft' } });
  await db.collection('sitesettings').insertOne({ contactInboxEmail: 'existing-inbox@example.test', socialLinks: { facebook: null }, maintenanceMode: false });
  await db.collection('blogcategories').insertOne({ name: 'Test Category Events' });
  await db.collection('media').insertOne({ filename: 'x.png', storageKey: 'department-test-data/hr/hr-careers-banner.png', kind: 'image' });
  await db.collection('formsubmissions').insertOne({ formKey: 'newsletter', values: { email: 'test-enquirer-newsletter-01@example.test' }, status: 'handled' });
  await db.collection('donations').insertOne({ razorpayOrderId: 'order_TESTDEPT001', amount: 9, schemeSlug: 'existing', status: 'failed' });
  return scheme.insertedId;
}

test('pre-existing records with the same natural key are preserved byte-for-byte and reported as skipped', async () => {
  await seedAccounts();
  const schemeId = await seedPreExisting();
  const existing = await snapshot();
  const summary = await prepareTestData({ db, confirm: true, now: NOW });

  for (const name of Object.keys(existing)) {
    const originals = JSON.parse(existing[name]);
    const now = JSON.parse(EJSON.stringify(await db.collection(name).find().sort({ _id: 1 }).toArray(), { relaxed: false }));
    for (const original of originals) {
      assert.deepEqual(now.find((d) => EJSON.stringify(d._id) === EJSON.stringify(original._id)), original, `${name} preserved`);
    }
  }
  const skipped = (name) => summary.collections[name].skippedExisting.length;
  assert.equal(skipped('donationschemes'), 1);
  assert.equal(skipped('blogposts'), 1);
  assert.equal(skipped('sitesettings'), 1);
  assert.equal(skipped('blogcategories'), 1);
  assert.equal(skipped('media'), 1);
  assert.equal(skipped('formsubmissions'), 1);
  assert.equal(skipped('donations'), 1);
  assert.equal(summary.insertedTotal, EXPECTED_TOTAL - 7);
  assert.equal(await db.collection('sitesettings').countDocuments(), 1);
  // Donations for an already-existing scheme reference that scheme, which stays unchanged.
  assert.ok(await db.collection('donations').countDocuments({ schemeSlug: 'test-scholarship-fund', schemeId, testFixtureTag: TEST_FIXTURE_TAG }));
  // Skipped records were never tagged or registered.
  assert.equal(await db.collection(REGISTRY_COLLECTION).countDocuments(), EXPECTED_TOTAL - 7);
});

// ---------------------------------------------------------------- cleanup
test('cleanup: dry run deletes nothing; confirmed cleanup removes exactly the tagged records; repeat is a no-op', async () => {
  await seedAccounts();
  await seedPreExisting();
  const preExisting = await snapshot();
  await prepareTestData({ db, confirm: true, now: NOW });
  // A later, unrelated record created by someone else (not tagged, not registered).
  await db.collection('formsubmissions').insertOne({ formKey: 'contact', values: { email: 'real-later@example.test' }, status: 'new' });
  // A registry entry pointing at an untagged document is never acted on.
  const untagged = await db.collection('donations').insertOne({ razorpayOrderId: 'order_UNRELATED', amount: 1, schemeSlug: 'x', status: 'failed' });
  await db.collection(REGISTRY_COLLECTION).insertOne({ _id: `donations:${untagged.insertedId}`, collection: 'donations', documentId: untagged.insertedId, tag: TEST_FIXTURE_TAG });
  // A registry entry naming an unmanaged collection is never acted on.
  const user = await db.collection('users').findOne();
  await db.collection(REGISTRY_COLLECTION).insertOne({ _id: `users:${user._id}`, collection: 'users', documentId: user._id, tag: TEST_FIXTURE_TAG });
  await db.collection('users').updateOne({ _id: user._id }, { $set: { testFixtureTag: TEST_FIXTURE_TAG } });
  const accounts = await accountsSnapshot();

  const beforeDry = await snapshot();
  const dry = await cleanupTestData({ db });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.plannedTotal, EXPECTED_TOTAL - 7);
  assert.deepEqual(await snapshot(), beforeDry);

  const done = await cleanupTestData({ db, confirm: true });
  assert.equal(done.removedTotal, EXPECTED_TOTAL - 7);
  assert.equal(done.retained.length, 2);
  for (const name of MANAGED_COLLECTIONS) assert.equal(await db.collection(name).countDocuments({ testFixtureTag: TEST_FIXTURE_TAG }), 0, name);
  // Pre-existing records remain exactly as they were.
  for (const name of Object.keys(preExisting).filter((n) => MANAGED_COLLECTIONS.includes(n))) {
    for (const original of JSON.parse(preExisting[name])) {
      const found = await db.collection(name).findOne({ _id: EJSON.deserialize(original._id) });
      assert.deepEqual(JSON.parse(EJSON.stringify(found, { relaxed: false })), original, `${name} preserved`);
    }
  }
  assert.equal(await db.collection('formsubmissions').countDocuments({ 'values.email': 'real-later@example.test' }), 1);
  assert.equal(await db.collection('donations').countDocuments({ _id: untagged.insertedId }), 1);
  assert.deepEqual(await accountsSnapshot(), accounts);
  assert.equal(await db.collection(REGISTRY_COLLECTION).countDocuments(), 2);

  const afterCleanup = await snapshot();
  const again = await cleanupTestData({ db, confirm: true });
  assert.equal(again.removedTotal, 0);
  assert.equal(again.plannedTotal, 0);
  assert.deepEqual(await snapshot(), afterCleanup);
});

// --------------------------------------------------------- isolation checks
test('script and fixtures import no mail, WhatsApp, receipt, storage or account modules', async () => {
  for (const file of ['./prepareDepartmentTestData.js', './departmentTestData.fixtures.js']) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    const imports = source.match(/^import .* from '[^']+';$/gm) || [];
    assert.ok(imports.length > 0);
    for (const line of imports) {
      assert.doesNotMatch(line, /mail|whatsapp|receipt|s3|mediaStorage|notification|user\.model|role\.model|audit/i, line);
    }
  }
});
