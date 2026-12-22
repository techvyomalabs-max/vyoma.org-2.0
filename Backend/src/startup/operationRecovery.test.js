// RCV-001 periodic recovery: interval configuration, overlap prevention,
// error tolerance, shutdown, and full recovery cycles against a throwaway
// in-memory MongoDB (several concurrent "instances").
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  resolveRecoveryIntervalMs,
  startRecoveryScheduler,
  runRecoveryCycle,
  DEFAULT_RECOVERY_INTERVAL_MS,
  MIN_RECOVERY_INTERVAL_MS,
  MAX_RECOVERY_INTERVAL_MS,
} from './operationRecovery.js';
import { ContentModel } from '../modules/content/content.model.js';
import { ChangeRequestModel } from '../modules/approvals/changeRequest.model.js';
import { AuditLogModel } from '../modules/audit/auditLog.model.js';

const silent = () => {
  const lines = { log: [], error: [] };
  return { lines, log: (m) => lines.log.push(m), error: (m) => lines.error.push(m), warn: () => {} };
};
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

let mem;

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
});

after(async () => {
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await ChangeRequestModel.createIndexes();
});

// --- Configuration ---------------------------------------------------------------------------------

test('the recovery interval is configurable and clamped to a reasonable range', () => {
  assert.equal(resolveRecoveryIntervalMs({}), DEFAULT_RECOVERY_INTERVAL_MS);
  assert.equal(resolveRecoveryIntervalMs({ RECOVERY_INTERVAL_MS: '' }), DEFAULT_RECOVERY_INTERVAL_MS);
  assert.equal(resolveRecoveryIntervalMs({ RECOVERY_INTERVAL_MS: '120000' }), 120000);
  assert.equal(resolveRecoveryIntervalMs({ RECOVERY_INTERVAL_MS: '5' }), MIN_RECOVERY_INTERVAL_MS);
  assert.equal(resolveRecoveryIntervalMs({ RECOVERY_INTERVAL_MS: '99999999' }), MAX_RECOVERY_INTERVAL_MS);
  assert.equal(resolveRecoveryIntervalMs({ RECOVERY_INTERVAL_MS: 'abc' }), DEFAULT_RECOVERY_INTERVAL_MS);
  assert.equal(resolveRecoveryIntervalMs({ RECOVERY_INTERVAL_MS: '1.5e4' }), 15000);
  assert.equal(resolveRecoveryIntervalMs({ RECOVERY_INTERVAL_MS: '15000.5' }), DEFAULT_RECOVERY_INTERVAL_MS);
});

// --- Scheduler behaviour ---------------------------------------------------------------------------

test('cycles never overlap: a tick during a running cycle is skipped, not queued', async () => {
  const gate = deferred();
  let runs = 0;
  const scheduler = startRecoveryScheduler({ intervalMs: 3600000, log: silent(), run: async () => { runs += 1; await gate.promise; return null; } });
  const first = scheduler.tick();
  scheduler.tick();
  scheduler.tick();
  assert.equal(runs, 1);
  assert.equal(scheduler.skippedTicks, 2);
  assert.equal(scheduler.running, true);
  gate.resolve();
  await first;
  assert.equal(scheduler.running, false);
  await scheduler.tick();
  assert.equal(runs, 2, 'the next tick after completion runs');
  await scheduler.stop();
});

test('the scheduler runs periodically and a failed cycle is logged by error name only and retried', async () => {
  const logger = silent();
  let runs = 0;
  const done = deferred();
  const scheduler = startRecoveryScheduler({
    intervalMs: 15,
    log: logger,
    run: async () => {
      runs += 1;
      if (runs === 1) {
        const err = new Error('connection string mongodb://user:secret@host must never be logged');
        err.name = 'MongoNetworkError';
        throw err;
      }
      if (runs === 3) done.resolve();
      return { revisions: 0, approvals: 0, evidenceRemoved: 0, failedSteps: [] };
    },
  });
  await done.promise;
  await scheduler.stop();
  assert.ok(runs >= 3);
  assert.equal(logger.lines.error.length, 1);
  assert.match(logger.lines.error[0], /MongoNetworkError/);
  assert.ok(!logger.lines.error[0].includes('secret'), 'no error message or credentials in logs');
});

test('stop() clears the timer and waits for a running cycle, so shutdown never disconnects under it', async () => {
  const gate = deferred();
  let finished = false;
  let runs = 0;
  const scheduler = startRecoveryScheduler({
    intervalMs: 3600000,
    log: silent(),
    run: async () => { runs += 1; await gate.promise; finished = true; return null; },
  });
  scheduler.tick();
  let stopped = false;
  const stopping = scheduler.stop().then(() => { stopped = true; });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(stopped, false, 'stop waits for the running cycle');
  gate.resolve();
  await stopping;
  assert.equal(finished, true);
  assert.equal(scheduler.tick(), null, 'no cycle starts after stop');
  assert.equal(runs, 1);
});

test('the server starts the scheduler only outside the test environment and stops it before disconnecting the database', () => {
  const source = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const guarded = source.indexOf("if (env.nodeEnv !== 'test') {");
  const started = source.indexOf('recoveryScheduler = startRecoveryScheduler();');
  assert.ok(guarded > 0 && started > guarded, 'started inside the non-test block');
  assert.match(source, /if \(recoveryScheduler\) await recoveryScheduler\.stop\(\);\n\s+await disconnectDb\(\);/, 'stopped before disconnect');
});

// --- Full cycles against the database ------------------------------------------------------------

async function seedInterrupted() {
  const past = new Date(Date.now() - 1000);
  await ContentModel.create({ type: 'pages/privacy', data: { BODY: '<p>v1</p>' }, draftData: null, status: 'published' });
  await mongoose.connection.collection('sitesettings').insertOne({ financeContactEmail: 'finance@example.test', createdAt: new Date(), updatedAt: new Date() });
  await mongoose.connection.collection('contentrevisions').insertOne({
    contentType: 'pages/privacy', version: 1, data: { BODY: '<p>v2</p>' }, action: 'publish', state: 'pending', operationId: 'op-rev', leaseExpiresAt: past,
  });
  const request = await ChangeRequestModel.create({
    targetKey: 'finance.finance-contact-email', department: 'finance', requestedBy: new mongoose.Types.ObjectId(), requestedByEmail: 'f@example.test',
    proposedValue: 'new@example.test', proposalFingerprint: 'f'.repeat(64), baseVersion: 'b', status: 'applying',
    applyOperationId: 'op-apr', leaseExpiresAt: past, activeTargetKey: 'finance.finance-contact-email',
  });
  // The approval's write landed before the stop; plus one orphaned evidence entry.
  await mongoose.connection.collection('sitesettings').updateOne({}, { $set: { financeContactEmail: 'new@example.test' }, $push: { recentOperationIds: { $each: ['op-apr', 'op-orphan'] } } });
  return request;
}

test('one cycle settles interrupted revisions and approvals and removes unneeded evidence', async () => {
  const request = await seedInterrupted();
  const summary = await runRecoveryCycle({ log: silent() });
  // The approval releases its own evidence; the sweep removes the orphan.
  assert.deepEqual(summary, { revisions: 1, approvals: 1, evidenceRemoved: 1, failedSteps: [] });
  assert.equal((await mongoose.connection.collection('contentrevisions').findOne({ operationId: 'op-rev' })).state, 'abandoned');
  assert.equal((await ChangeRequestModel.findById(request._id).lean()).status, 'approved');
  assert.deepEqual((await mongoose.connection.collection('sitesettings').findOne({})).recentOperationIds, []);
  assert.deepEqual(await runRecoveryCycle({ log: silent() }), { revisions: 0, approvals: 0, evidenceRemoved: 0, failedSteps: [] }, 'nothing left');
});

test('several instances running cycles concurrently settle each record once, with one audit entry each', async () => {
  const request = await seedInterrupted();
  const summaries = await Promise.all(Array.from({ length: 4 }, () => runRecoveryCycle({ log: silent() })));
  assert.equal(summaries.reduce((n, s) => n + s.revisions, 0), 1);
  assert.equal(summaries.reduce((n, s) => n + s.approvals, 0), 1);
  assert.ok(summaries.every((s) => s.failedSteps.length === 0));
  assert.equal(await AuditLogModel.countDocuments({ action: 'approval.recovered', targetId: request._id }), 1, 'no duplicate audit entries');
  assert.deepEqual((await runRecoveryCycle({ log: silent() })).revisions, 0, 'a repeated cycle changes nothing');
});

test('a database error in one step is reported and does not stop the other steps', async (t) => {
  const request = await seedInterrupted();
  const logger = silent();
  const { ContentRevisionModel } = await import('../modules/content/contentRevision.model.js');
  t.mock.method(ContentRevisionModel, 'find', () => {
    const err = new Error('simulated outage');
    err.name = 'MongoServerSelectionError';
    throw err;
  });
  const summary = await runRecoveryCycle({ log: logger });
  assert.deepEqual(summary.failedSteps, ['revisions']);
  assert.equal(summary.approvals, 1, 'approvals still settled');
  assert.equal((await ChangeRequestModel.findById(request._id).lean()).status, 'approved');
  assert.ok(logger.lines.error.some((l) => l.includes('MongoServerSelectionError') && !l.includes('simulated outage')));
  t.mock.restoreAll();
  assert.equal((await runRecoveryCycle({ log: silent() })).revisions, 1, 'retried on the next cycle');
});
