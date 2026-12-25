// Log privacy of the password-reset request (forgotPassword in
// auth.controller.js): when the reset email cannot be sent, the server log
// shows only a fixed line with the mailer's reason code, never the account's
// email address, the reset token or any mail error text. The public response
// and the account-enumeration protection are unchanged.
//
// Disposable mongodb-memory-server only. Mail is either unconfigured (the
// mailer refuses before building a transport) or sent through an in-process
// stub of nodemailer.createTransport; no SMTP connection or network request
// is ever made and no real email is sent.
import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

let mem;
let UserModel;
let AuditLogModel;
let hashPassword;
let forgotPassword;
let passwordResetMailReason;

const originalCreateTransport = nodemailer.createTransport;
const originalSmtp = { ...env.smtp };
const originalProvider = env.mailProvider;
const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;
let logLines = [];
let sentMessages = [];

before(async () => {
  mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri());
  ({ UserModel } = await import('./user.model.js'));
  ({ AuditLogModel } = await import('../audit/auditLog.model.js'));
  ({ hashPassword } = await import('./auth.service.js'));
  ({ forgotPassword, passwordResetMailReason } = await import('./auth.controller.js'));
  nodemailer.createTransport = () => ({
    sendMail: async (msg) => {
      sentMessages.push(msg);
      throw Object.assign(new Error(`550 mailbox <${msg.to}> unavailable; subject "${msg.subject}"`), { code: 'EENVELOPE', responseCode: 550 });
    },
  });
});

after(async () => {
  nodemailer.createTransport = originalCreateTransport;
  Object.assign(env.smtp, originalSmtp);
  env.mailProvider = originalProvider;
  await mongoose.disconnect();
  await mem.stop();
});

beforeEach(() => {
  logLines = [];
  sentMessages = [];
  const capture = (...args) => { logLines.push(args.map(String).join(' ')); };
  console.log = capture;
  console.error = capture;
  console.warn = capture;
});

afterEach(() => {
  console.log = originalLog;
  console.error = originalError;
  console.warn = originalWarn;
  Object.assign(env.smtp, originalSmtp);
  env.mailProvider = originalProvider;
});

let counter = 0;
async function createUser() {
  counter += 1;
  return UserModel.create({
    name: 'Reset Privacy User',
    email: `reset-privacy-${counter}@example.test`,
    passwordHash: await hashPassword('OriginalPassw0rd!'),
    roleKey: 'admin',
    status: 'active',
  });
}

function fakeReqRes(body) {
  let statusCode;
  let payload;
  const req = { body };
  const res = {
    status(code) { statusCode = code; return res; },
    json(p) { payload = p; return res; },
  };
  const next = (err) => { if (err) throw err; };
  return { req, res, next, getStatus: () => statusCode, getPayload: () => payload };
}

function assertNoPersonalData(lines, user) {
  const all = lines.join('\n');
  assert.ok(!all.includes(user.email), 'the account email address is never logged');
  assert.ok(!all.includes('@'), 'no email address of any kind is logged');
  assert.ok(!/reset token|<code>/i.test(all), 'no reset token or message body is logged');
  assert.ok(!/550 mailbox|unavailable; subject/.test(all), 'no provider error text is logged');
}

test('mail not configured: a fixed log line with the reason code only, and the same generic response', async () => {
  env.mailProvider = null;
  for (const k of Object.keys(env.smtp)) env.smtp[k] = null;
  const user = await createUser();
  const auditsBefore = await AuditLogModel.countDocuments({ action: 'auth.password_reset_requested' });
  const { req, res, next, getStatus, getPayload } = fakeReqRes({ email: user.email });
  await forgotPassword(req, res, next);

  assert.equal(getStatus(), 200);
  assert.match(getPayload().data.message, /If that email exists/);
  assert.ok(logLines.includes('[auth] password-reset email not sent. reason=smtp_not_configured'), logLines.join('\n'));
  assertNoPersonalData(logLines, user);
  assert.equal(sentMessages.length, 0, 'nothing is handed to a transport when mail is not configured');
  // The reset itself still happened: a token hash was stored and audited.
  const stored = await UserModel.findById(user._id).lean();
  assert.ok(stored.passwordResetTokenHash);
  assert.equal(await AuditLogModel.countDocuments({ action: 'auth.password_reset_requested' }), auditsBefore + 1);
});

test('send failure: the log carries the reason code only, never the address, subject or provider error text', async () => {
  env.mailProvider = 'smtp';
  Object.assign(env.smtp, { host: 'smtp.example.test', port: 587, user: 'smtp-user', pass: 'smtp-pass', from: 'Vyoma <noreply@example.test>' });
  const user = await createUser();
  const { req, res, next, getStatus, getPayload } = fakeReqRes({ email: user.email });
  await forgotPassword(req, res, next);

  assert.equal(getStatus(), 200);
  assert.match(getPayload().data.message, /If that email exists/);
  assert.equal(sentMessages.length, 1, 'the reset email was handed to the (stub) transport');
  assert.equal(sentMessages[0].to, user.email, 'the email itself is still addressed to the account');
  assert.ok(logLines.includes('[auth] password-reset email not sent. reason=send_failed'), logLines.join('\n'));
  assertNoPersonalData(logLines, user);
  assert.ok(!logLines.join('\n').includes('smtp-pass'), 'no mail credential is logged');
});

test('an unknown email still gets the same response and logs nothing about the address', async () => {
  const { req, res, next, getStatus, getPayload } = fakeReqRes({ email: 'nobody-here@example.test' });
  await forgotPassword(req, res, next);
  assert.equal(getStatus(), 200);
  assert.match(getPayload().data.message, /If that email exists/);
  assert.ok(!logLines.join('\n').includes('nobody-here'), 'an unknown address is never logged');
});

test('only code-shaped reasons reach the log', () => {
  assert.equal(passwordResetMailReason('smtp_not_configured'), 'smtp_not_configured');
  assert.equal(passwordResetMailReason('send_failed'), 'send_failed');
  assert.equal(passwordResetMailReason('gmail_api_not_configured'), 'gmail_api_not_configured');
  assert.equal(passwordResetMailReason('mailbox user@example.test rejected'), 'unknown');
  assert.equal(passwordResetMailReason(undefined), 'unknown');
  assert.equal(passwordResetMailReason(''), 'unknown');
  assert.equal(passwordResetMailReason('A'.repeat(50)), 'unknown');
});
