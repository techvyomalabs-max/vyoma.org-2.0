import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { assertLocalDatabaseTarget } from '../src/modules/auth/departmentPermissionEnvironment.js';
import { DonationSchemeModel } from '../src/modules/donations/donationScheme.model.js';
import { DonationModel } from '../src/modules/donations/donation.model.js';
import { FormSubmissionModel } from '../src/modules/forms/formSubmission.model.js';
import { MediaModel } from '../src/modules/media/media.model.js';
import { SiteSettingsModel } from '../src/modules/settings/setting.model.js';
import { BlogCategoryModel } from '../src/modules/blog/blogCategory.model.js';
import { BlogPostModel } from '../src/modules/blog/blogPost.model.js';
import { TEST_FIXTURE_TAG, buildDepartmentTestFixtures, FIXTURE_SCHEME_SLUGS, fixtureObjectId } from './departmentTestData.fixtures.js';

// Synthetic department test data for the local integration database.
//
//   node scripts/prepareDepartmentTestData.js                      dry run: report what would be inserted
//   node scripts/prepareDepartmentTestData.js --confirm            insert the missing synthetic records
//   node scripts/prepareDepartmentTestData.js --cleanup            dry run: report what cleanup would remove
//   node scripts/prepareDepartmentTestData.js --cleanup --confirm  remove only records this script inserted
//
// Safeguards:
// - Target: MONGODB_URI must be a single local mongodb:// host (shared
//   assertLocalDatabaseTarget: no SRV, no multi-host, no remote host, a named
//   non-protected database) AND the database must be exactly
//   vyoma_admin_analytics_integration. Refused when NODE_ENV is production.
//   Checked before connecting; the live connection (host, port, database)
//   is re-checked after connecting and must match.
// - Dry run unless --confirm.
// - Additive and idempotent: each record has a deterministic natural key and
//   is inserted only when absent. Existing records are never updated,
//   replaced or deleted; a natural-key match that this script did not
//   insert is skipped and reported. A second run inserts nothing.
// - Every inserted document carries testFixtureTag and is recorded in the
//   departmenttestdatarecords registry. Cleanup removes only documents that
//   are BOTH in the registry AND still carry the tag.
// - Never reads or writes the users or roles collections, never creates
//   accounts, and imports no mail, WhatsApp, receipt or storage module:
//   nothing is sent and no storage object is created (media are metadata
//   with https://example.test placeholder URLs).

export const TARGET_DATABASE_NAME = 'vyoma_admin_analytics_integration';
export const REGISTRY_COLLECTION = 'departmenttestdatarecords';
export { TEST_FIXTURE_TAG };

// Fixture group -> model (validation and collection name).
const GROUP_MODELS = Object.freeze({
  donationSchemes: DonationSchemeModel,
  donations: DonationModel,
  formSubmissions: FormSubmissionModel,
  media: MediaModel,
  siteSettings: SiteSettingsModel,
  blogCategories: BlogCategoryModel,
  blogPosts: BlogPostModel,
});

export const NEVER_TOUCHED_COLLECTIONS = Object.freeze(['users', 'roles']);
export const MANAGED_COLLECTIONS = Object.freeze(Object.values(GROUP_MODELS).map((model) => model.collection.collectionName));
if (MANAGED_COLLECTIONS.some((name) => NEVER_TOUCHED_COLLECTIONS.includes(name) || name === REGISTRY_COLLECTION)) {
  throw new Error('Department test data configuration error: a protected collection is in the managed list.');
}

export const NOT_CREATED = Object.freeze([
  'users and roles: never created, modified or read (existing admin accounts are preserved).',
  'blog post revisions: not created (posts are inserted directly; no revision history).',
  'receipt PDFs / receipt artifacts and receipt counters: not created (receipt sub-documents only; no delivery service is called).',
  'media storage objects: not created (metadata only, placeholder https://example.test URLs).',
  'donor phone, PAN and address: omitted (no sensitive donor fields in synthetic data).',
  'site settings: inserted only when no settings document exists; an existing settings document is never changed.',
]);

export class TestDataRefusedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TestDataRefusedError';
  }
}

const refuse = (message) => {
  throw new TestDataRefusedError(message);
};

// Before connecting. Returns { host, port, dbName }.
export function assertTestDataTarget(uri, { nodeEnv = env.nodeEnv } = {}) {
  if (nodeEnv === 'production' || process.env.NODE_ENV === 'production') refuse('Refused: NODE_ENV is production.');
  let target;
  try {
    target = assertLocalDatabaseTarget(uri);
  } catch (err) {
    return refuse(`Refused: ${err.message}`);
  }
  if (target.dbName !== TARGET_DATABASE_NAME) {
    refuse(`Refused: only the "${TARGET_DATABASE_NAME}" database is permitted (got "${target.dbName}").`);
  }
  return target;
}

// After connecting: the live connection must be exactly the checked target.
export function assertLiveConnectionMatches(connection, target) {
  const host = String(connection?.host || '').toLowerCase().replace(/^\[|\]$/g, '');
  const port = Number(connection?.port || 27017);
  if (!connection || host !== target.host || port !== target.port || connection.name !== target.dbName || connection.name !== TARGET_DATABASE_NAME) {
    refuse('Refused: the live database connection does not match the verified local target. Nothing was read or written.');
  }
}

export async function withVerifiedTestDataDatabase(
  run,
  { mongodbUri = env.mongodbUri, nodeEnv = env.nodeEnv, connect = connectDb, disconnect = disconnectDb, getConnection = () => mongoose.connection } = {}
) {
  const target = assertTestDataTarget(mongodbUri, { nodeEnv });
  // A dry run must not write anything: no automatic index builds or
  // collection creation by Mongoose for the models this script imports.
  // (Inserted records simply create their collection; the application builds
  // its indexes itself on its next start.)
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  await connect();
  try {
    const connection = getConnection();
    assertLiveConnectionMatches(connection, target);
    return await run({ db: connection.db, target });
  } finally {
    await disconnect();
  }
}

const registryId = (collection, documentId) => `${collection}:${String(documentId)}`;
const describeKey = (key) => JSON.stringify(key);
const isDuplicateKey = (err) => err && (err.code === 11000 || err.code === 11001);

// Mongoose validation, then the plain document as Mongoose would store it
// (defaults applied, unknown fields stripped), plus the cleanup tag.
function preparedDocument(Model, fixtureDoc) {
  const instance = new Model(fixtureDoc);
  const error = instance.validateSync();
  if (error) throw new Error(`Fixture failed ${Model.modelName} validation: ${error.message}`);
  const doc = instance.toObject({ depopulate: true, virtuals: false, getters: false });
  if (fixtureDoc.createdAt) doc.createdAt = fixtureDoc.createdAt;
  if (fixtureDoc.updatedAt) doc.updatedAt = fixtureDoc.updatedAt;
  doc.__v = 0;
  doc.testFixtureTag = TEST_FIXTURE_TAG;
  return doc;
}

export async function prepareTestData({ db, confirm = false, now = new Date() }) {
  if (!db) throw new Error('A database handle is required.');
  const registry = db.collection(REGISTRY_COLLECTION);

  // Donations reference an existing scheme when its slug is already present
  // (never modified), otherwise the fixture scheme's deterministic _id.
  const existingSchemes = await db
    .collection(DonationSchemeModel.collection.collectionName)
    .find({ slug: { $in: [...FIXTURE_SCHEME_SLUGS] } }, { projection: { slug: 1 } })
    .toArray();
  const schemeIds = new Map(existingSchemes.map((s) => [s.slug, s._id]));
  const fixtures = buildDepartmentTestFixtures({ now, schemeIdFor: (slug) => schemeIds.get(slug) || fixtureObjectId(`scheme:${slug}`) });

  const collections = {};
  let plannedTotal = 0;
  let insertedTotal = 0;

  for (const [group, Model] of Object.entries(GROUP_MODELS)) {
    const name = Model.collection.collectionName;
    const coll = db.collection(name);
    const report = { group, planned: 0, inserted: 0, alreadyPresent: 0, skippedExisting: [] };
    collections[name] = report;

    for (const fixture of fixtures[group]) {
      const doc = preparedDocument(Model, fixture.doc);
      const existing = await coll.findOne({ $or: [fixture.key, { _id: doc._id }] }, { projection: { _id: 1, testFixtureTag: 1 } });
      if (existing) {
        const ours = existing.testFixtureTag === TEST_FIXTURE_TAG && (await registry.findOne({ _id: registryId(name, existing._id) }));
        if (ours) report.alreadyPresent += 1;
        else report.skippedExisting.push({ key: describeKey(fixture.key), reason: 'a record with this natural key already exists and was not created by this script; left unchanged' });
        continue;
      }
      report.planned += 1;
      plannedTotal += 1;
      if (!confirm) continue;

      // Registry first: a tagged document can never exist untracked.
      const entryId = registryId(name, doc._id);
      await registry.insertOne({ _id: entryId, collection: name, documentId: doc._id, naturalKey: describeKey(fixture.key), tag: TEST_FIXTURE_TAG, insertedAt: new Date() });
      try {
        await coll.insertOne(doc);
      } catch (err) {
        await registry.deleteOne({ _id: entryId, tag: TEST_FIXTURE_TAG });
        if (!isDuplicateKey(err)) throw err;
        report.planned -= 1;
        plannedTotal -= 1;
        report.skippedExisting.push({ key: describeKey(fixture.key), reason: 'a unique field conflicts with an existing record; nothing inserted' });
        continue;
      }
      report.inserted += 1;
      insertedTotal += 1;
    }
  }

  return {
    mode: 'prepare',
    dryRun: !confirm,
    tag: TEST_FIXTURE_TAG,
    registry: REGISTRY_COLLECTION,
    plannedTotal,
    insertedTotal,
    collections,
    notCreated: NOT_CREATED,
  };
}

export async function cleanupTestData({ db, confirm = false }) {
  if (!db) throw new Error('A database handle is required.');
  const registry = db.collection(REGISTRY_COLLECTION);
  const entries = await registry.find({ tag: TEST_FIXTURE_TAG }).toArray();

  const collections = {};
  const retained = [];
  let plannedTotal = 0;
  let removedTotal = 0;
  let orphanRegistryEntries = 0;

  for (const entry of entries) {
    if (!MANAGED_COLLECTIONS.includes(entry.collection)) {
      retained.push({ entry: entry._id, reason: 'collection is not managed by this script; left unchanged' });
      continue;
    }
    const coll = db.collection(entry.collection);
    const report = (collections[entry.collection] ||= { planned: 0, removed: 0 });
    const tagged = await coll.findOne({ _id: entry.documentId, testFixtureTag: TEST_FIXTURE_TAG }, { projection: { _id: 1 } });
    if (!tagged) {
      const untagged = await coll.findOne({ _id: entry.documentId }, { projection: { _id: 1 } });
      if (untagged) {
        retained.push({ entry: entry._id, reason: 'document no longer carries the test tag; left unchanged' });
        continue;
      }
      orphanRegistryEntries += 1;
      if (confirm) await registry.deleteOne({ _id: entry._id, tag: TEST_FIXTURE_TAG });
      continue;
    }
    report.planned += 1;
    plannedTotal += 1;
    if (!confirm) continue;
    const result = await coll.deleteOne({ _id: entry.documentId, testFixtureTag: TEST_FIXTURE_TAG });
    report.removed += result.deletedCount;
    removedTotal += result.deletedCount;
    await registry.deleteOne({ _id: entry._id, tag: TEST_FIXTURE_TAG });
  }

  return {
    mode: 'cleanup',
    dryRun: !confirm,
    tag: TEST_FIXTURE_TAG,
    registry: REGISTRY_COLLECTION,
    plannedTotal,
    removedTotal,
    orphanRegistryEntries,
    collections,
    retained,
  };
}

export function parseArgs(argv) {
  const args = { confirm: false, cleanup: false };
  for (const arg of argv) {
    if (arg === '--confirm') args.confirm = true;
    else if (arg === '--cleanup') args.cleanup = true;
    else refuse(`Unknown argument "${arg}". Usage: [--cleanup] [--confirm]`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const summary = await withVerifiedTestDataDatabase(async ({ db, target }) => {
    const outcome = args.cleanup ? await cleanupTestData({ db, confirm: args.confirm }) : await prepareTestData({ db, confirm: args.confirm });
    return { target: `${target.host}:${target.port}/${target.dbName}`, ...outcome };
  });
  console.log(JSON.stringify(summary, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`[prepare-department-test-data] ${err.name === 'TestDataRefusedError' ? 'refused' : 'failed'}: ${err.message}`);
      process.exit(1);
    });
}
