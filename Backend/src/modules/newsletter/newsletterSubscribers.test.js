// Newsletter subscriber management: deduplication, escaped search,
// pagination bounds, durable opt-outs, no silent reactivation, confirmed
// reactivation, active-only formula-safe export, permission matrix, audit
// entries -- and, after every operation, the original newsletter
// submissions are byte-for-byte unchanged and no email is sent.
//
// Stub users carry PROPOSED (fixture) permissions; nothing is approved or
// activated. Throwaway in-memory MongoDB owned by this file; synthetic
// addresses at example.test only.
import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  newsletterSubscribersRouter,
  createNewsletterSubscribersRouter,
  EXPORT_RATE_LIMIT,
  normaliseEmail,
  subscriberAccessFor,
  MAX_EXPORT_ROWS,
  MAX_PAGE_SIZE,
} from './newsletterSubscribers.js';
import { NewsletterSubscriberStatusModel } from './newsletterSubscriberStatus.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { approvedPermissionsFor, DEPARTMENT_PERMISSION_CATALOGUE } from '../auth/departmentPermissionGrants.js';
import { makeRateLimiter } from '../../middleware/rateLimit.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NEWSLETTER_PERMISSIONS = ['newsletter-subscribers:read', 'newsletter-subscribers:manage', 'newsletter-subscribers:export'];
const user = (roleKey, permissions) => ({ id: String(new mongoose.Types.ObjectId()), email: `${roleKey}@staff.example.test`, roleKey, permissions });
const USERS = {
  super: user('super_admin', ['*']),
  admin: user('admin', ['forms:read', 'forms:write', 'content:read', 'content:write']),
  adminReadOnly: user('admin', ['forms:read']),
  marketing: user('marketing_admin', ['marketing:dashboard', ...NEWSLETTER_PERMISSIONS]),
  marketingRead: user('marketing_admin', ['marketing:dashboard', 'newsletter-subscribers:read']),
  marketingManage: user('marketing_admin', ['newsletter-subscribers:manage']),
  marketingExport: user('marketing_admin', ['newsletter-subscribers:export']),
  // Holds every forms permission but none of the subscriber permissions.
  marketingFormsOnly: user('marketing_admin', ['marketing:dashboard', 'forms:marketing:read', 'forms:marketing:update', 'forms:marketing:export', 'forms:read', 'forms:write']),
  // Misassigned: other departments never get in, whatever they hold.
  financeWithAll: user('finance_admin', ['*', 'forms:read', 'forms:write', ...NEWSLETTER_PERMISSIONS]),
  hrWithAll: user('hr_admin', NEWSLETTER_PERMISSIONS),
  blogWithAll: user('blog_editor', NEWSLETTER_PERMISSIONS),
  // A non-department, non-core role holding the department permissions.
  customWithAll: user('legacy_reviewer', NEWSLETTER_PERMISSIONS),
};

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);

let mem;
let server;
let baseUrl;
let snapshot;
const mailerCalls = [];
const limiterCalls = [];
const originalCreateTransport = nodemailer.createTransport;
const originalLog = console.log;
const originalError = console.error;

before(async () => {
  // Any attempt to build a mail transport, or any mailer log line, is recorded.
  nodemailer.createTransport = (...args) => {
    mailerCalls.push(['createTransport', args]);
    return { sendMail: async (...a) => { mailerCalls.push(['sendMail', a]); return {}; } };
  };
  console.log = (...args) => { if (String(args[0]).includes('[mailer]')) mailerCalls.push(['log', args]); originalLog(...args); };
  console.error = (...args) => { if (String(args[0]).includes('[mailer]')) mailerCalls.push(['error', args]); originalError(...args); };

  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { const key = req.get('x-test-user'); if (key) req.user = USERS[key]; next(); });
  app.use('/api/v1/admin/newsletter-subscribers', newsletterSubscribersRouter);
  // A second instance with a small, observable per-user export limiter.
  const smallLimiter = makeRateLimiter({ windowMs: 60 * 1000, max: 2, keyGenerator: (req) => `test-export:${req.user?.id ?? 'anonymous'}` });
  app.use(
    '/limited/newsletter-subscribers',
    createNewsletterSubscribersRouter({ exportLimiter: (req, res, next) => { limiterCalls.push(req.user?.roleKey ?? null); return smallLimiter(req, res, next); } })
  );
  app.use(errorHandler);
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/admin/newsletter-subscribers`;
});

after(async () => {
  nodemailer.createTransport = originalCreateTransport;
  console.log = originalLog;
  console.error = originalError;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mem.stop();
});

const submissions = () => mongoose.connection.collection('formsubmissions');
const originals = () => submissions().find({}).sort({ _id: 1 }).toArray();

beforeEach(async () => {
  assert.equal(mongoose.connection.host, new URL(mem.getUri()).hostname);
  await mongoose.connection.dropDatabase();
  await NewsletterSubscriberStatusModel.createIndexes();
  await submissions().insertMany([
    // One subscriber, three case/whitespace variants.
    { formKey: 'newsletter', values: { email: 'Reader@Example.test ' }, status: 'new', submittedAt: ago(10), consent: { ip: '10.0.0.1' }, sourceUrl: 'https://x.example/a' },
    { formKey: 'newsletter', values: { email: 'reader@example.test' }, status: 'handled', submittedAt: ago(5), handledBy: 'staff@example.test', notes: 'n' },
    { formKey: 'newsletter', values: { email: '  READER@EXAMPLE.TEST' }, status: 'new', submittedAt: ago(3) },
    // Regex metacharacters.
    { formKey: 'newsletter', values: { email: 'a.b+c@example.test' }, status: 'new', submittedAt: ago(2) },
    { formKey: 'newsletter', values: { email: 'abbc@example.test' }, status: 'new', submittedAt: ago(2) },
    // Formula-injection candidates.
    { formKey: 'newsletter', values: { email: '=1+2@example.test' }, status: 'new', submittedAt: ago(4) },
    { formKey: 'newsletter', values: { email: '+sum@example.test' }, status: 'new', submittedAt: ago(4) },
    { formKey: 'newsletter', values: { email: '-minus@example.test' }, status: 'new', submittedAt: ago(4) },
    // Never subscribers.
    { formKey: 'contact', values: { name: 'C', email: 'contact-only@example.test', message: 'hi' }, status: 'new', submittedAt: ago(1) },
    { formKey: 'newsletter', values: { email: 12345 }, status: 'new', submittedAt: ago(1) },
    { formKey: 'newsletter', values: { email: '   ' }, status: 'new', submittedAt: ago(1) },
  ]);
  snapshot = await originals();
});

afterEach(async () => {
  // Original submissions are never modified, added to or deleted by any
  // operation under test (tests that add a public sign-up refresh the
  // snapshot themselves, through the raw collection only).
  assert.deepEqual(await originals(), snapshot);
});

async function call(who, method, pathPart = '', body) {
  const headers = { 'content-type': 'application/json' };
  if (who) headers['x-test-user'] = who;
  const res = await fetch(`${baseUrl}${pathPart}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : null, text: type.includes('text/csv') ? await res.text() : null };
}
const list = (who, qs = '') => call(who, 'GET', qs ? `?${qs}` : '');
const optOut = (who, body) => call(who, 'POST', '/opt-out', body);
const reactivate = (who, body) => call(who, 'POST', '/reactivate', body);
const OPT_OUT = { email: 'reader@example.test', reason: 'Asked by reply email to stop receiving the newsletter.', source: 'subscriber-request' };

async function newPublicSignup(email, when = new Date()) {
  await submissions().insertOne({ formKey: 'newsletter', values: { email }, status: 'new', submittedAt: when });
  snapshot = await originals();
}

// --- Derivation -------------------------------------------------------------------------------

test('normaliseEmail trims and lower-cases; non-strings become empty', () => {
  assert.equal(normaliseEmail('  Reader@Example.TEST '), 'reader@example.test');
  assert.equal(normaliseEmail(42), '');
  assert.equal(normaliseEmail(null), '');
});

test('deduplicates case and whitespace variants into one row with first/last dates and a submission count', async () => {
  const res = await list('marketing', 'limit=100');
  assert.equal(res.status, 200);
  const emails = res.body.data.map((r) => r.email).sort();
  assert.deepEqual(emails, ['+sum@example.test', '-minus@example.test', '=1+2@example.test', 'a.b+c@example.test', 'abbc@example.test', 'reader@example.test']);
  assert.equal(res.body.meta.total, 6);
  const reader = res.body.data.find((r) => r.email === 'reader@example.test');
  assert.equal(reader.submissionCount, 3);
  assert.equal(reader.status, 'active');
  assert.equal(reader.signupAfterOptOut, false);
  assert.equal(new Date(reader.firstSubscribedAt).getTime(), snapshot[0].submittedAt.getTime());
  assert.equal(new Date(reader.lastSubscribedAt).getTime(), snapshot[2].submittedAt.getTime());
  assert.deepEqual(reader.sourceSubmissionIds, snapshot.slice(0, 3).map((d) => String(d._id)));
  assert.equal(reader.optOut, null);
  assert.deepEqual(reader.history, []);
  // Ordered by most recent sign-up.
  assert.equal(res.body.data[0].lastSubscribedAt >= res.body.data.at(-1).lastSubscribedAt, true);
  // Listing never creates state.
  assert.equal(await NewsletterSubscriberStatusModel.countDocuments(), 0);
});

// --- Search -----------------------------------------------------------------------------------

test('search is a literal, case-insensitive email substring; regex metacharacters are escaped', async () => {
  const emailsFor = async (q) => (await list('marketing', `q=${encodeURIComponent(q)}`)).body.data.map((r) => r.email).sort();
  assert.deepEqual(await emailsFor('b+c'), ['a.b+c@example.test'], '"+" is literal, so abbc does not match');
  assert.deepEqual(await emailsFor('a.b'), ['a.b+c@example.test'], '"." is literal');
  assert.deepEqual(await emailsFor('.*'), []);
  assert.deepEqual(await emailsFor('^reader'), []);
  assert.deepEqual(await emailsFor('(a'), []);
  assert.deepEqual(await emailsFor('READER@'), ['reader@example.test']);
  assert.deepEqual(await emailsFor('=1+2'), ['=1+2@example.test']);
});

test('search refuses over-long, control-character and operator-shaped values', async () => {
  assert.equal((await list('marketing', `q=${'a'.repeat(101)}`)).status, 422);
  assert.equal((await list('marketing', 'q=a%01b')).status, 422);
  assert.equal((await list('marketing', 'q[$ne]=x')).status, 422);
  assert.equal((await list('marketing', 'q=a&q=b')).status, 422);
  assert.equal((await list('marketing', 'status[$ne]=active')).status, 422);
});

// --- Pagination -------------------------------------------------------------------------------

test('pagination is bounded and validated; unknown parameters are refused', async () => {
  const p1 = await list('marketing', 'limit=4&page=1');
  const p2 = await list('marketing', 'limit=4&page=2');
  assert.equal(p1.body.data.length, 4);
  assert.equal(p2.body.data.length, 2);
  assert.deepEqual(p1.body.meta, { page: 1, limit: 4, total: 6 });
  const seen = new Set([...p1.body.data, ...p2.body.data].map((r) => r.email));
  assert.equal(seen.size, 6, 'pages do not overlap');
  assert.deepEqual((await list('marketing', 'limit=4&page=9')).body.data, []);
  assert.equal((await list('marketing')).body.meta.limit, 25);
  assert.equal((await list('marketing', `limit=${MAX_PAGE_SIZE}`)).status, 200);
  for (const qs of [`limit=${MAX_PAGE_SIZE + 1}`, 'limit=0', 'limit=-1', 'limit=2.5', 'page=0', 'page=abc', 'page=10001', 'page=1e3', 'sort=email', 'formKey=contact']) {
    assert.equal((await list('marketing', qs)).status, 422, qs);
  }
});

// --- Opt-out ----------------------------------------------------------------------------------

test('opt-out is recorded with who, when, reason and source, persists, and is audited', async () => {
  const res = await optOut('marketing', { ...OPT_OUT, email: '  Reader@EXAMPLE.test' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'unsubscribed');
  assert.equal(res.body.data.optOut.by.email, USERS.marketing.email);
  assert.equal(res.body.data.optOut.reason, OPT_OUT.reason);
  assert.equal(res.body.data.optOut.source, 'subscriber-request');

  const state = await NewsletterSubscriberStatusModel.findOne({ emailKey: 'reader@example.test' }).lean();
  assert.equal(state.status, 'unsubscribed');
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].action, 'opted_out');

  // Persists across reads; listed as unsubscribed, not active.
  const unsub = await list('marketing', 'status=unsubscribed');
  assert.deepEqual(unsub.body.data.map((r) => r.email), ['reader@example.test']);
  assert.ok(!(await list('marketing', 'status=active&limit=100')).body.data.some((r) => r.email === 'reader@example.test'));

  // A second opt-out is refused, not duplicated.
  assert.equal((await optOut('marketing', OPT_OUT)).status, 409);
  assert.equal((await NewsletterSubscriberStatusModel.findOne({ emailKey: 'reader@example.test' }).lean()).events.length, 1);

  const audits = await AuditLogModel.find({ action: 'newsletter_subscribers.opted_out' }).lean();
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actorEmail, USERS.marketing.email);
  assert.equal(audits[0].targetType, 'NewsletterSubscriber');
  assert.equal(audits[0].targetId, String(state._id));
  assert.equal(audits[0].details.previousStatus, 'active');
  assert.equal(audits[0].details.newStatus, 'unsubscribed');
  assert.equal(audits[0].details.department, 'marketing');
  // Only that a reason was supplied, its length and the source category -- never the text or the address.
  assert.equal(audits[0].details.source, 'subscriber-request');
  assert.equal(audits[0].details.reason, undefined);
  assert.equal(audits[0].details.reasonProvided, true);
  assert.equal(audits[0].details.reasonLength, OPT_OUT.reason.length);
  assert.ok(!JSON.stringify(audits[0].details).includes(OPT_OUT.reason));
  assert.ok(!JSON.stringify(audits[0].details).includes('example.test'));
});

test('simultaneous opt-outs for one subscriber record exactly one opt-out', async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => optOut('marketing', OPT_OUT)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409, 409]);
  const docs = await NewsletterSubscriberStatusModel.find({}).lean();
  assert.equal(docs.length, 1);
  assert.equal(docs[0].events.length, 1);
  assert.equal(await AuditLogModel.countDocuments({ action: 'newsletter_subscribers.opted_out' }), 1);
});

test('opt-out validates every field strictly', async () => {
  const cases = [
    [{ ...OPT_OUT, source: undefined }, 422],
    [{ ...OPT_OUT, source: 'bounce' }, 422],
    [{ ...OPT_OUT, reason: '   ' }, 422],
    [{ ...OPT_OUT, reason: 'x'.repeat(501) }, 422],
    [{ ...OPT_OUT, reason: 'bad\u0000reason' }, 422],
    [{ ...OPT_OUT, email: 'not-an-email' }, 422],
    [{ ...OPT_OUT, email: { $ne: null } }, 422],
    [{ ...OPT_OUT, status: 'active' }, 422],
    [{ ...OPT_OUT, emailKey: 'reader@example.test' }, 422],
    [{ ...OPT_OUT, email: 'contact-only@example.test' }, 404],
    [{ ...OPT_OUT, email: 'nobody@example.test' }, 404],
  ];
  for (const [body, status] of cases) {
    const res = await optOut('marketing', body);
    assert.equal(res.status, status, JSON.stringify(body));
  }
  assert.equal((await call('marketing', 'POST', '/opt-out', [OPT_OUT])).status, 422);
  assert.equal(await NewsletterSubscriberStatusModel.countDocuments(), 0);
  assert.equal(await AuditLogModel.countDocuments(), 0);
});

test('a new public sign-up after an opt-out does not reactivate; it is flagged for review', async () => {
  assert.equal((await optOut('marketing', OPT_OUT)).status, 200);
  await newPublicSignup(' READER@example.test', new Date(Date.now() + 1000));

  const res = await list('marketing', 'q=reader');
  const row = res.body.data[0];
  assert.equal(row.status, 'unsubscribed');
  assert.equal(row.signupAfterOptOut, true);
  assert.equal(row.submissionCount, 4);
  assert.deepEqual((await list('marketing', 'status=review')).body.data.map((r) => r.email), ['reader@example.test']);
  assert.ok(!(await list('marketing', 'status=active&limit=100')).body.data.some((r) => r.email === 'reader@example.test'));
  const state = await NewsletterSubscriberStatusModel.findOne({ emailKey: 'reader@example.test' }).lean();
  assert.equal(state.status, 'unsubscribed');
  assert.equal(state.events.length, 1);
});

// --- Reactivation -----------------------------------------------------------------------------

test('reactivation requires explicit confirmation and a reason, keeps the opt-out record, and is audited', async () => {
  assert.equal((await optOut('marketing', OPT_OUT)).status, 200);
  const base = { email: 'reader@example.test', reason: 'Subscriber asked in writing to rejoin.' };

  for (const confirm of [undefined, false, 'true', 1, 'yes']) {
    const res = await reactivate('marketing', { ...base, confirmReactivation: confirm });
    assert.equal(res.status, 422, String(confirm));
    assert.equal(res.body.code, 'CONFIRMATION_REQUIRED');
  }
  assert.equal((await reactivate('marketing', { email: base.email, confirmReactivation: true })).status, 422, 'reason required');
  assert.equal((await reactivate('marketing', { ...base, confirmReactivation: true, status: 'active' })).status, 422, 'unknown field');
  assert.equal((await NewsletterSubscriberStatusModel.findOne({ emailKey: base.email }).lean()).status, 'unsubscribed');
  assert.equal(await AuditLogModel.countDocuments({ action: 'newsletter_subscribers.reactivated' }), 0);

  const res = await reactivate('marketing', { ...base, confirmReactivation: true });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'active');
  assert.equal(res.body.data.optOut.reason, OPT_OUT.reason, 'the opt-out record is kept');
  assert.equal(res.body.data.reactivated.by.email, USERS.marketing.email);
  assert.deepEqual(res.body.data.history.map((e) => e.action), ['opted_out', 'reactivated']);

  // An active subscriber cannot be "reactivated"; an unknown one is 404.
  assert.equal((await reactivate('marketing', { ...base, confirmReactivation: true })).status, 409);
  assert.equal((await reactivate('marketing', { ...base, email: 'abbc@example.test', confirmReactivation: true })).status, 409);
  assert.equal((await reactivate('marketing', { ...base, email: 'nobody@example.test', confirmReactivation: true })).status, 404);

  const audit = await AuditLogModel.findOne({ action: 'newsletter_subscribers.reactivated' }).lean();
  assert.equal(audit.actorEmail, USERS.marketing.email);
  assert.equal(audit.details.previousStatus, 'unsubscribed');
  assert.equal(audit.details.newStatus, 'active');
  // The free-text reason is kept on the subscriber record only, never in the audit log.
  assert.equal(audit.details.reason, undefined);
  assert.equal(audit.details.reasonProvided, true);
  assert.equal(audit.details.reasonLength, base.reason.length);
  assert.ok(!JSON.stringify(audit.details).includes(base.reason));

  // A later opt-out is recorded again; every event survives.
  assert.equal((await optOut('marketing', { ...OPT_OUT, source: 'complaint', reason: 'Second request.' })).status, 200);
  const state = await NewsletterSubscriberStatusModel.findOne({ emailKey: base.email }).lean();
  assert.deepEqual(state.events.map((e) => [e.action, e.reason]), [
    ['opted_out', OPT_OUT.reason],
    ['reactivated', base.reason],
    ['opted_out', 'Second request.'],
  ]);
});

// --- Export -----------------------------------------------------------------------------------

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const body = text.replace(/^﻿/, '');
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\r' && body[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i += 1; } else cell += ch;
  }
  return rows;
}

test('export contains only active subscribers, is formula-safe, not cacheable, and audited without addresses', async () => {
  assert.equal((await optOut('marketing', OPT_OUT)).status, 200);
  await newPublicSignup('reader@example.test', new Date(Date.now() + 1000)); // still opted out

  const res = await call('marketing', 'GET', '/export');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="newsletter-active-subscribers-\d{4}-\d{2}-\d{2}\.csv"$/);

  const [header, ...rows] = parseCsv(res.text);
  assert.deepEqual(header, ['email', 'firstSubscribedAt', 'lastSubscribedAt', 'signUpCount']);
  const emails = rows.map((r) => r[0]);
  assert.deepEqual(emails, ["'+sum@example.test", "'-minus@example.test", "'=1+2@example.test", 'a.b+c@example.test', 'abbc@example.test']);
  assert.ok(!res.text.includes('reader@example.test'), 'opted-out subscriber excluded');
  assert.ok(!res.text.includes('contact-only'), 'non-newsletter submissions excluded');
  for (const r of rows) assert.ok(!/^[=+\-@]/.test(r[0]), 'no cell starts with a formula trigger');

  const audit = await AuditLogModel.findOne({ action: 'newsletter_subscribers.exported' }).lean();
  assert.equal(audit.details.rowCount, 5);
  assert.equal(audit.details.status, 'active');
  assert.ok(!JSON.stringify(audit.details).includes('example.test'), 'no subscriber address in the audit entry');
  assert.equal((await call('marketing', 'GET', '/export?status=unsubscribed')).status, 422);
});

test(`export is refused, not truncated, above ${MAX_EXPORT_ROWS} active subscribers`, async () => {
  const docs = Array.from({ length: MAX_EXPORT_ROWS }, (_, i) => ({ formKey: 'newsletter', values: { email: `bulk${i}@example.test` }, status: 'new', submittedAt: ago(1) }));
  await submissions().insertMany(docs);
  snapshot = await originals();
  const res = await call('marketing', 'GET', '/export');
  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'EXPORT_TOO_LARGE');
  assert.equal(await AuditLogModel.countDocuments({ action: 'newsletter_subscribers.exported' }), 0);
});

test('export fails closed: if the audit entry cannot be recorded, no subscriber data is sent', async () => {
  const originalCreate = AuditLogModel.create;
  let attempts = 0;
  AuditLogModel.create = async () => { attempts += 1; throw new Error('audit store unavailable'); };
  try {
    const res = await call('marketing', 'GET', '/export');
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 'AUDIT_UNAVAILABLE');
    assert.match(res.headers.get('content-type'), /json/);
    assert.equal(res.headers.get('content-disposition'), null);
    assert.equal(res.text, null);
    assert.ok(!JSON.stringify(res.body).includes('example.test'), 'no subscriber address in the error');
    assert.equal(attempts, 1);
  } finally {
    AuditLogModel.create = originalCreate;
  }
  assert.equal(await AuditLogModel.countDocuments({ action: 'newsletter_subscribers.exported' }), 0);
  // With the audit store back, the same export succeeds and is audited exactly once.
  assert.equal((await call('marketing', 'GET', '/export')).status, 200);
  assert.equal(await AuditLogModel.countDocuments({ action: 'newsletter_subscribers.exported' }), 1);
});

test('export is rate limited per user; refused callers never reach the limiter', async () => {
  assert.deepEqual({ ...EXPORT_RATE_LIMIT }, { windowMs: 15 * 60 * 1000, max: 30 });
  const limitedUrl = baseUrl.replace('/api/v1/admin/', '/limited/');
  const limitedExport = async (who) => {
    const res = await fetch(`${limitedUrl}/export`, { headers: who ? { 'x-test-user': who } : {} });
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
  };
  limiterCalls.length = 0;
  for (const who of ['admin', 'marketingRead', 'financeWithAll', 'hrWithAll', 'blogWithAll', 'customWithAll', null]) {
    for (let i = 0; i < 3; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      assert.equal((await limitedExport(who)).status, who ? 403 : 401, `${who}`);
    }
  }
  assert.deepEqual(limiterCalls, [], 'refused callers do not reach the limiter');

  const before = await AuditLogModel.countDocuments({ action: 'newsletter_subscribers.exported' });
  assert.equal((await limitedExport('marketingExport')).status, 200);
  assert.equal((await limitedExport('marketingExport')).status, 200);
  const limited = await limitedExport('marketingExport');
  assert.equal(limited.status, 429);
  assert.equal(limited.body.code, 'RATE_LIMITED');
  assert.equal(await AuditLogModel.countDocuments({ action: 'newsletter_subscribers.exported' }), before + 2, 'a refused export is not audited as exported');
  // Keyed per user: another permitted user is unaffected.
  assert.equal((await limitedExport('super')).status, 200);
  assert.deepEqual(limiterCalls, ['marketing_admin', 'marketing_admin', 'marketing_admin', 'super_admin']);
});

test('responses carrying subscriber data are not cacheable', async () => {
  const assertNoStore = (res, label) => {
    assert.equal(res.headers.get('cache-control'), 'no-store', label);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', label);
  };
  const listed = await list('marketing');
  assert.equal(listed.status, 200);
  assertNoStore(listed, 'list');
  const out = await optOut('marketing', OPT_OUT);
  assert.equal(out.status, 200);
  assertNoStore(out, 'opt-out');
  const back = await reactivate('marketing', { email: OPT_OUT.email, reason: 'Rejoin request.', confirmReactivation: true });
  assert.equal(back.status, 200);
  assertNoStore(back, 'reactivate');
  assertNoStore(await list('marketing', 'limit=0'), 'validation error');
  assertNoStore(await list('marketingExport'), 'forbidden');
});

// --- Permission matrix ------------------------------------------------------------------------

test('permission matrix: only Marketing (with the specific permission) and core administrators', async () => {
  const expected = {
    super: { read: 200, manage: 200, export: 200 },
    admin: { read: 200, manage: 200, export: 403 },
    adminReadOnly: { read: 200, manage: 403, export: 403 },
    marketing: { read: 200, manage: 200, export: 200 },
    marketingRead: { read: 200, manage: 403, export: 403 },
    marketingManage: { read: 403, manage: 200, export: 403 },
    marketingExport: { read: 403, manage: 403, export: 200 },
    marketingFormsOnly: { read: 403, manage: 403, export: 403 },
    financeWithAll: { read: 403, manage: 403, export: 403 },
    hrWithAll: { read: 403, manage: 403, export: 403 },
    blogWithAll: { read: 403, manage: 403, export: 403 },
    customWithAll: { read: 403, manage: 403, export: 403 },
  };
  for (const [who, want] of Object.entries(expected)) {
    await NewsletterSubscriberStatusModel.deleteMany({});
    assert.equal((await list(who)).status, want.read, `${who} read`);
    assert.equal((await call(who, 'GET', '/export')).status, want.export, `${who} export`);
    const out = await optOut(who, OPT_OUT);
    assert.equal(out.status, want.manage, `${who} opt-out`);
    if (want.manage === 200) {
      assert.equal((await reactivate(who, { email: OPT_OUT.email, reason: 'Rejoin request.', confirmReactivation: true })).status, 200, `${who} reactivate`);
    } else {
      assert.equal(await NewsletterSubscriberStatusModel.countDocuments(), 0, `${who} wrote nothing`);
      await NewsletterSubscriberStatusModel.create({ emailKey: OPT_OUT.email, status: 'unsubscribed', optOut: { at: new Date(), reason: 'x', source: 'administrative' } });
      assert.equal((await reactivate(who, { email: OPT_OUT.email, reason: 'Rejoin request.', confirmReactivation: true })).status, 403, `${who} reactivate`);
      assert.equal((await NewsletterSubscriberStatusModel.findOne({ emailKey: OPT_OUT.email }).lean()).status, 'unsubscribed');
    }
  }
  assert.equal((await list(null)).status, 401);
  assert.equal((await optOut(null, OPT_OUT)).status, 401);
  assert.equal((await call(null, 'GET', '/export')).status, 401);
});

test('access decisions match the convention for each role', () => {
  assert.deepEqual(subscriberAccessFor(USERS.super, 'export'), { kind: 'core', department: null });
  assert.deepEqual(subscriberAccessFor(USERS.marketing, 'manage'), { kind: 'department', department: 'marketing' });
  assert.equal(subscriberAccessFor(USERS.financeWithAll, 'read').kind, 'denied');
  assert.equal(subscriberAccessFor(undefined, 'read').kind, 'denied');
  assert.equal(subscriberAccessFor({ roleKey: 'marketing_admin', permissions: 'newsletter-subscribers:read' }, 'read').kind, 'denied');
});

test('the subscriber permissions are catalogued and none is approved for any role', () => {
  for (const permission of NEWSLETTER_PERMISSIONS) {
    assert.ok(DEPARTMENT_PERMISSION_CATALOGUE[permission], permission);
    for (const roleKey of ['finance_admin', 'marketing_admin', 'hr_admin', 'blog_editor']) {
      assert.ok(!approvedPermissionsFor(roleKey).includes(permission), `${permission} approved for ${roleKey}`);
    }
  }
});

// --- No email ---------------------------------------------------------------------------------

test('no email is sent and the module never imports a mailer', async () => {
  assert.equal((await optOut('super', OPT_OUT)).status, 200);
  assert.equal((await reactivate('super', { email: OPT_OUT.email, reason: 'Rejoin request.', confirmReactivation: true })).status, 200);
  assert.equal((await call('super', 'GET', '/export')).status, 200);
  assert.deepEqual(mailerCalls, []);
  const files = (await readdir(HERE)).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'));
  assert.ok(files.length >= 2);
  for (const file of files) {
    const source = await readFile(path.join(HERE, file), 'utf8');
    assert.ok(!/mailer|nodemailer|gmailApi|whatsapp/i.test(source.replace(/^\s*\/\/.*$/gm, '')), `${file} references a delivery channel`);
  }
});
