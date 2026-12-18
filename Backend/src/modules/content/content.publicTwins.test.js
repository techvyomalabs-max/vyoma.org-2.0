// CMS-006: department publishing to 'pages/media' must reach the public
// media pages, which read the 'media' twin. Real department/core content
// routers and the real public route behind a stub user (PROPOSED fixture
// permissions only); throwaway in-memory MongoDB owned by this file.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { contentAdminRouter } from './content.admin.routes.js';
import { contentRouter } from './content.routes.js';
import { ContentModel } from './content.model.js';
import { clearPublicContentCacheForTests } from './publicContentCache.js';
import { resolvePublicContentType, reportPublicTwinState, twinBaselineForPublish, twinBaselineSet, PUBLIC_TWINS, buildTwinReconciliationReport } from './publicContentTwins.js';
import { ContentRevisionModel } from './contentRevision.model.js';
import { APPROVAL_TARGETS } from '../approvals/approvalTargets.js';
import { recoverInterruptedRevisions, OPERATION_LEASE_MS } from './contentConcurrency.js';
import { errorHandler } from '../../middleware/errorHandler.js';

const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@example.test`, roleKey, permissions });
const USERS = {
  admin: user('admin', ['content:read', 'content:write']),
  marketing: user('marketing_admin', ['marketing:dashboard', 'cms:marketing:edit', 'cms:marketing:publish']),
  hr: user('hr_admin', ['hr:dashboard', 'cms:hr:edit', 'cms:hr:publish']),
};
const MEDIA = {
  PAST_EVENTS: [{ title: 'Event A' }],
  GALLERY_ALBUMS: [{ title: 'Album A', count: 3 }],
  PRESS_RADIO: [{ title: 'Radio A' }],
  NEWSLETTER_ARCHIVE: [{ year: 2024 }],
  RESOURCE_ROWS: [{ title: 'Resource A' }],
  MEDIA_SECTIONS: ['core-only'],
};
const AFTER_LEASE = () => new Date(Date.now() + OPERATION_LEASE_MS + 1000);

let mem;
let server;
let baseUrl;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  app.use('/api/v1/admin/content', contentAdminRouter);
  app.use('/api/v1/public', contentRouter);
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
  clearPublicContentCacheForTests();
  delete process.env.CMS_MEDIA_PUBLIC_SOURCE;
  await ContentModel.create({ type: 'pages/media', data: MEDIA, draftData: null, status: 'published' });
  await ContentModel.create({ type: 'media', data: MEDIA, draftData: null, status: 'published' });
});

async function call(who, method, path, body) {
  const headers = who ? { 'x-test-user': who } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const publicMedia = async () => (await call(null, 'GET', '/public/media')).body.data;
const publicPagesMedia = async () => (await call(null, 'GET', '/public/pages/media')).body.data;
async function departmentEdit(who, changes) {
  const view = (await call(who, 'GET', '/admin/content?type=pages/media')).body.data;
  const save = await call(who, 'PUT', '/admin/content', { type: 'pages/media', data: changes, baseRevision: view.baseRevision });
  assert.equal(save.status, 200, JSON.stringify(save.body));
}

test('a department publish reaches the public media pages, with the same response format, and caches are invalidated', async () => {
  assert.deepEqual(await publicMedia(), MEDIA, 'warm the public cache');
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'Event A' }, { title: 'Event B' }] });
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'Event A' }], 'a saved draft is not public');
  assert.equal((await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' })).status, 200);
  const served = await publicMedia();
  assert.deepEqual(served.PAST_EVENTS, [{ title: 'Event A' }, { title: 'Event B' }], 'public events page sees the department publish');
  assert.deepEqual(Object.keys(served).sort(), Object.keys(MEDIA).sort(), 'same response shape');
  assert.deepEqual(served, await publicPagesMedia(), 'both public endpoints agree');
  const legacy = await ContentModel.findOne({ type: 'media' }).lean();
  assert.deepEqual(legacy.data, MEDIA, 'the legacy record is never overwritten');
});

test('every affected public area (events, gallery, newsletter, press, resources) follows the authoritative record', async () => {
  await departmentEdit('marketing', {
    GALLERY_ALBUMS: [{ title: 'Album B', count: 9 }],
    PRESS_RADIO: [{ title: 'Radio B' }],
    NEWSLETTER_ARCHIVE: [{ year: 2025 }],
  });
  assert.equal((await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' })).status, 200);
  await departmentEdit('hr', { RESOURCE_ROWS: [{ title: 'Resource B' }] });
  assert.equal((await call('hr', 'POST', '/admin/content/publish', { type: 'pages/media' })).status, 200);
  const served = await publicMedia();
  assert.deepEqual(served.GALLERY_ALBUMS, [{ title: 'Album B', count: 9 }]);
  assert.deepEqual(served.PRESS_RADIO, [{ title: 'Radio B' }]);
  assert.deepEqual(served.NEWSLETTER_ARCHIVE, [{ year: 2025 }]);
  assert.deepEqual(served.RESOURCE_ROWS, [{ title: 'Resource B' }]);
  assert.deepEqual(served.MEDIA_SECTIONS, ['core-only'], 'unrelated sections preserved');
});

test('another department\'s pending draft is never published or exposed by a publish', async () => {
  await departmentEdit('hr', { RESOURCE_ROWS: [{ title: 'HR draft only' }] });
  await departmentEdit('marketing', { PRESS_RADIO: [{ title: 'Radio C' }] });
  assert.equal((await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' })).status, 200);
  const served = await publicMedia();
  assert.deepEqual(served.PRESS_RADIO, [{ title: 'Radio C' }]);
  assert.deepEqual(served.RESOURCE_ROWS, [{ title: 'Resource A' }], 'HR draft stays a draft');
  const doc = await ContentModel.findOne({ type: 'pages/media' }).lean();
  assert.deepEqual(doc.draftData.RESOURCE_ROWS, [{ title: 'HR draft only' }], 'and is still pending');
});

test('an interrupted publish leaves public content unchanged; recovery settles it without partial or duplicate publishing', async (t) => {
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'Interrupted' }] });
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'Event A' }]);
  const stop = t.mock.method(ContentModel.collection, 'updateOne', async () => { throw new Error('simulated process stop'); });
  const res = await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  stop.mock.restore();
  assert.equal(res.status, 500);
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'Event A' }], 'nothing partially published');
  await recoverInterruptedRevisions({ now: AFTER_LEASE() });
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'Event A' }]);
  assert.equal((await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' })).status, 200, 'retry publishes');
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'Interrupted' }]);
});

test('an independent edit of the legacy record is a conflict: it keeps being served, nothing is overwritten, and it is reported', async () => {
  await ContentModel.updateOne({ type: 'media' }, { $set: { 'data.PRESS_RADIO': [{ title: 'Edited only in legacy record' }] } });
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'Dept change' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  const decision = await resolvePublicContentType('media');
  assert.equal(decision.state, 'conflict');
  assert.deepEqual(decision.differingSections, ['PAST_EVENTS', 'PRESS_RADIO']);
  assert.deepEqual((await publicMedia()).PRESS_RADIO, [{ title: 'Edited only in legacy record' }], 'independent edit never hidden');
  const warnings = [];
  await reportPublicTwinState({ logger: { warn: (m) => warnings.push(m) } });
  assert.match(warnings[0], /differs from its authoritative record 'pages\/media' in sections \[PAST_EVENTS, PRESS_RADIO\]/);
  assert.equal((await ContentModel.findOne({ type: 'media' }).lean()).data.PRESS_RADIO[0].title, 'Edited only in legacy record');
});

test('decision states: in sync, stale mirror of an earlier version, missing twin, legacy mode, and unrelated types', async () => {
  assert.equal((await resolvePublicContentType('media')).state, 'in-sync');
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'v2' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  // The legacy record equals the data of an earlier committed revision.
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'v3' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  const v2 = { ...MEDIA, PAST_EVENTS: [{ title: 'v2' }] };
  await ContentModel.updateOne({ type: 'media' }, { $set: { data: v2 } });
  assert.deepEqual(await resolvePublicContentType('media'), { type: 'pages/media', state: 'source-newer' });
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'v3' }]);
  process.env.CMS_MEDIA_PUBLIC_SOURCE = 'legacy';
  clearPublicContentCacheForTests();
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'v2' }], 'legacy mode restores the previous behaviour');
  delete process.env.CMS_MEDIA_PUBLIC_SOURCE;
  await ContentModel.deleteOne({ type: 'media' });
  assert.equal((await resolvePublicContentType('media')).state, 'twin-missing');
  clearPublicContentCacheForTests();
  assert.equal((await call(null, 'GET', '/public/media')).status, 200, 'served from the authoritative record');
  assert.deepEqual(await resolvePublicContentType('pages/about'), { type: 'pages/about', state: 'not-a-twin' });
});

test('core administrator publishing is unchanged and still mirrors into the legacy record', async () => {
  const doc = (await call('admin', 'GET', '/admin/content?type=media')).body.data;
  assert.equal((await call('admin', 'PUT', '/admin/content', { type: 'media', data: { ...doc.data, PRESS_RADIO: [{ title: 'Core legacy edit' }] } })).status, 200);
  assert.equal((await call('admin', 'POST', '/admin/content/publish', { type: 'media' })).status, 200);
  // Core edited only the legacy record (through the legacy editor): a conflict, so it stays visible.
  assert.equal((await resolvePublicContentType('media')).state, 'conflict');
  assert.deepEqual((await publicMedia()).PRESS_RADIO, [{ title: 'Core legacy edit' }]);
});

test('a legacy-record edit made after a department publish is detected as a conflict (fingerprint no longer matches)', async () => {
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'Dept v2' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  const recorded = (await ContentModel.findOne({ type: 'pages/media' }).lean()).publicTwinBaseline;
  assert.match(recorded.fingerprint, /^[0-9a-f]{64}$/, 'fingerprint recorded atomically with the publish');
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'Dept v2' }]);
  await ContentModel.updateOne({ type: 'media' }, { $set: { 'data.GALLERY_ALBUMS': [{ title: 'Independent legacy edit' }] } });
  clearPublicContentCacheForTests();
  assert.equal((await resolvePublicContentType('media')).state, 'conflict');
  assert.deepEqual((await publicMedia()).GALLERY_ALBUMS, [{ title: 'Independent legacy edit' }], 'never hidden');
  // A further department publish must not record a fingerprint for a conflicting twin.
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'Dept v3' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  assert.deepEqual((await ContentModel.findOne({ type: 'pages/media' }).lean()).publicTwinBaseline, recorded, 'conflict never re-baselined');
  assert.equal((await resolvePublicContentType('media')).state, 'conflict');
});

// --- CMS-008: publishing must never authorise replacing a conflicting legacy record ---

async function makeLegacyConflict() {
  await ContentModel.updateOne({ type: 'media' }, { $set: { 'data.PRESS_RADIO': [{ title: 'Independent legacy value' }] } });
  clearPublicContentCacheForTests();
  assert.equal((await resolvePublicContentType('media')).state, 'conflict');
}
async function assertConflictPreserved(label, baselineBefore) {
  clearPublicContentCacheForTests();
  const source = await ContentModel.findOne({ type: 'pages/media' }).lean();
  assert.deepEqual(source.publicTwinBaseline, baselineBefore, `${label}: no fingerprint recorded for a conflicting legacy record`);
  assert.equal((await resolvePublicContentType('media')).state, 'conflict', `${label}: still a conflict`);
  assert.deepEqual((await publicMedia()).PRESS_RADIO, [{ title: 'Independent legacy value' }], `${label}: legacy value still served`);
  assert.deepEqual((await ContentModel.findOne({ type: 'media' }).lean()).data.PRESS_RADIO, [{ title: 'Independent legacy value' }], `${label}: legacy record untouched`);
}

test('CMS-008: no publish path (department publish, core publish, core restore) records a fingerprint for an already conflicting legacy record', async () => {
  // One in-sync publish first, so an earlier fingerprint and revision exist.
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'Dept v2' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  await ContentModel.updateOne({ type: 'media' }, { $set: { data: (await ContentModel.findOne({ type: 'pages/media' }).lean()).data } });
  await makeLegacyConflict();
  const baselineBefore = (await ContentModel.findOne({ type: 'pages/media' }).lean()).publicTwinBaseline;

  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'Dept v3' }] });
  assert.equal((await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' })).status, 200);
  await assertConflictPreserved('department publish', baselineBefore);

  const core = (await call('admin', 'GET', '/admin/content?type=pages/media')).body.data;
  assert.equal((await call('admin', 'PUT', '/admin/content', { type: 'pages/media', data: { ...core.data, RESOURCE_ROWS: [{ title: 'Core v4' }] }, baseRevision: core.revision })).status, 200);
  const coreDoc = (await call('admin', 'GET', '/admin/content?type=pages/media')).body.data;
  assert.equal((await call('admin', 'POST', '/admin/content/publish', { type: 'pages/media', baseRevision: coreDoc.revision })).status, 200);
  await assertConflictPreserved('core publish', baselineBefore);

  const revisions = (await call('admin', 'GET', '/admin/content/revisions?type=pages/media')).body.data;
  const oldest = revisions[revisions.length - 1];
  const restore = await call('admin', 'POST', '/admin/content/revisions/restore', { type: 'pages/media', revisionId: String(oldest._id) });
  assert.equal(restore.status, 200, JSON.stringify(restore.body));
  await assertConflictPreserved('core restore', baselineBefore);
});

test('CMS-008: a legacy edit made between the fingerprint read and the publish write is still detected as a conflict', async () => {
  const baseline = await twinBaselineForPublish('pages/media');
  assert.ok(baseline, 'in sync before the publish');
  // The legacy record changes after the read but before the atomic publish write.
  await ContentModel.updateOne({ type: 'media' }, { $set: { 'data.PRESS_RADIO': [{ title: 'Concurrent legacy edit' }] } });
  await ContentModel.updateOne({ type: 'pages/media' }, [{ $set: { data: { $literal: { ...MEDIA, PAST_EVENTS: [{ title: 'Published' }] } }, ...twinBaselineSet(baseline) } }]);
  clearPublicContentCacheForTests();
  assert.equal((await resolvePublicContentType('media')).state, 'conflict', 'the fingerprint binds the exact legacy data that was read');
  assert.deepEqual((await publicMedia()).PRESS_RADIO, [{ title: 'Concurrent legacy edit' }]);
});

test('CMS-008: a stale mirror of an earlier version keeps being served from the authoritative record after that revision is pruned', async () => {
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'v2' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  const v2 = (await ContentModel.findOne({ type: 'pages/media' }).lean()).data;
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'v3' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  // The legacy record is an old mirror of v2 (not the recorded fingerprint).
  await ContentModel.updateOne({ type: 'media' }, { $set: { data: v2 } });
  assert.equal((await resolvePublicContentType('media')).state, 'source-newer');
  // 21 further publishes prune the v2 revision (20 are kept).
  for (let i = 4; i <= 24; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await departmentEdit('marketing', { PAST_EVENTS: [{ title: `v${i}` }] });
    // eslint-disable-next-line no-await-in-loop
    assert.equal((await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' })).status, 200);
  }
  const kept = await ContentRevisionModel.find({ contentType: 'pages/media' }, { data: 1 }).lean();
  assert.ok(!kept.some((r) => r.data?.PAST_EVENTS?.[0]?.title === 'v2'), 'the v2 revision has been pruned');
  clearPublicContentCacheForTests();
  assert.equal((await resolvePublicContentType('media')).state, 'source-newer', 'no flip back to the stale legacy copy');
  assert.deepEqual((await publicMedia()).PAST_EVENTS, [{ title: 'v24' }]);
});

test('CMS-008: no approval target writes a record that has a public legacy twin (approvals record no fingerprint)', () => {
  const sources = new Set(Object.values(PUBLIC_TWINS));
  for (const [key, target] of Object.entries(APPROVAL_TARGETS)) assert.ok(!(target.kind === 'cms' && sources.has(target.type)), key);
});

test('CMS-007: the reconciliation report is read-only and classifies each differing section', async () => {
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'v2' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  await departmentEdit('marketing', { PAST_EVENTS: [{ title: 'v3' }] });
  await call('marketing', 'POST', '/admin/content/publish', { type: 'pages/media' });
  // Legacy: PAST_EVENTS is an old mirror (v2); PRESS_RADIO is an independent edit;
  // GALLERY_ALBUMS differs and the authoritative record has a pending draft.
  await ContentModel.updateOne({ type: 'media' }, { $set: { 'data.PAST_EVENTS': [{ title: 'v2' }], 'data.PRESS_RADIO': [{ title: 'Independent' }], 'data.GALLERY_ALBUMS': [{ title: 'Legacy album' }] } });
  await departmentEdit('marketing', { GALLERY_ALBUMS: [{ title: 'Draft album', count: 1 }] });
  const before = { twin: await ContentModel.findOne({ type: 'media' }).lean(), source: await ContentModel.findOne({ type: 'pages/media' }).lean(), revisions: await ContentRevisionModel.countDocuments() };
  const report = await buildTwinReconciliationReport('media');
  assert.equal(report.state, 'conflict');
  assert.equal(report.servedFrom, 'media');
  assert.equal(report.latestRevision.version, 2);
  const by = Object.fromEntries(report.sections.map((s) => [s.section, s]));
  assert.deepEqual(Object.keys(by).sort(), ['GALLERY_ALBUMS', 'PAST_EVENTS', 'PRESS_RADIO']);
  assert.equal(by.PAST_EVENTS.recommendation, 'adopt-authoritative');
  assert.equal(by.PAST_EVENTS.legacyMatchesRevision.version, 1);
  assert.deepEqual(by.PAST_EVENTS.authoritativePublished, [{ title: 'v3' }]);
  assert.equal(by.PRESS_RADIO.recommendation, 'manual-review');
  assert.deepEqual(by.PRESS_RADIO.legacy, [{ title: 'Independent' }]);
  assert.equal(by.GALLERY_ALBUMS.recommendation, 'review-with-pending-draft');
  assert.deepEqual(by.GALLERY_ALBUMS.authoritativeDraft, [{ title: 'Draft album', count: 1 }]);
  // Nothing was written.
  assert.deepEqual(await ContentModel.findOne({ type: 'media' }).lean(), before.twin);
  assert.deepEqual(await ContentModel.findOne({ type: 'pages/media' }).lean(), before.source);
  assert.equal(await ContentRevisionModel.countDocuments(), before.revisions);
  await assert.rejects(buildTwinReconciliationReport('pages/about'));
});
