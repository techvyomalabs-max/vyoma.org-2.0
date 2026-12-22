// Log privacy of the shared SMTP mailer (src/services/mailer.js).
//
// Every transport here is an in-process stub: nodemailer.createTransport is
// replaced before the mailer can build a transport, so no SMTP connection,
// DNS lookup or network request is ever made and no real email is sent.
import test, { before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { sendMail } from './mailer.js';

const RECIPIENT = 'private.recipient@example.test';
const SUBJECT = 'Confidential analytics report 2026-Q4';
const BODY_TEXT = 'Report contents: 1234 donors, total INR 98,76,543';
const BODY_HTML = '<p>Report contents: secret-figure-5551</p>';
const ATTACHMENT_NAME = 'analytics-report-private.pdf';
const SMTP_USER = 'smtp-user-name@example.test';
const SMTP_PASS = 'smtp-pass-should-never-be-logged';
const PROVIDER_ERROR_TEXT = `550 5.1.1 <${RECIPIENT}> rejected; auth ${SMTP_USER}:${SMTP_PASS} subject "${SUBJECT}"`;

const SENSITIVE = [RECIPIENT, SUBJECT, BODY_TEXT, BODY_HTML, 'secret-figure-5551', ATTACHMENT_NAME, SMTP_USER, SMTP_PASS, PROVIDER_ERROR_TEXT, '550 5.1.1', 'rejected'];

const message = () => ({
  to: RECIPIENT,
  subject: SUBJECT,
  text: BODY_TEXT,
  html: BODY_HTML,
  replyTo: 'reply.private@example.test',
  attachments: [{ filename: ATTACHMENT_NAME, content: Buffer.from('pdf-bytes') }],
});

const originalCreateTransport = nodemailer.createTransport;
const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;
const originalSmtp = { ...env.smtp };
const originalProvider = env.mailProvider;

let logLines = [];
let transportCalls = [];
let sentMessages = [];
let sendBehaviour = async () => ({ messageId: '<stub-message-id@example.test>' });

before(() => {
  nodemailer.createTransport = (options) => {
    transportCalls.push(options);
    return { sendMail: async (msg) => { sentMessages.push(msg); return sendBehaviour(msg); } };
  };
});

after(() => {
  nodemailer.createTransport = originalCreateTransport;
  Object.assign(env.smtp, originalSmtp);
  env.mailProvider = originalProvider;
});

beforeEach(() => {
  logLines = [];
  sentMessages = [];
  sendBehaviour = async () => ({ messageId: '<stub-message-id@example.test>' });
  const capture = (level) => (...args) => logLines.push({ level, line: args.map(String).join(' ') });
  console.log = capture('log');
  console.error = capture('error');
  console.warn = capture('warn');
  env.mailProvider = null;
});

afterEach(() => {
  console.log = originalLog;
  console.error = originalError;
  console.warn = originalWarn;
});

function configureStubSmtp() {
  Object.assign(env.smtp, { host: 'smtp.stub.invalid', port: 587, user: SMTP_USER, pass: SMTP_PASS, from: 'noreply@example.test' });
}

function clearSmtp() {
  Object.assign(env.smtp, { host: null, port: null, user: null, pass: null, from: null });
}

function assertNoSensitiveContent() {
  const all = logLines.map((l) => l.line).join('\n');
  for (const value of SENSITIVE) {
    assert.ok(!all.includes(value), `log output must not contain ${JSON.stringify(value)}; got:\n${all}`);
  }
  assert.ok(!/@/.test(all), `log output must not contain any email address; got:\n${all}`);
}

test('SMTP not configured: fixed log line only, same return value, no transport built', async () => {
  clearSmtp();
  const result = await sendMail(message());
  assert.deepEqual(result, { sent: false, reason: 'smtp_not_configured' });
  assert.equal(transportCalls.length, 0);
  assert.equal(sentMessages.length, 0);
  assert.deepEqual(logLines, [{ level: 'log', line: '[mailer] SMTP not configured — email not sent. provider=smtp action=send reason=smtp_not_configured' }]);
  assertNoSensitiveContent();
});

test('successful stubbed send: message passed through unchanged, same return value, nothing logged', async () => {
  configureStubSmtp();
  const result = await sendMail(message());
  assert.deepEqual(result, { sent: true, messageId: '<stub-message-id@example.test>' });
  assert.equal(transportCalls.length, 1, 'exactly one stub transport is built');
  assert.equal(transportCalls[0].host, 'smtp.stub.invalid');
  assert.equal(sentMessages.length, 1);
  const sent = sentMessages[0];
  assert.equal(sent.to, RECIPIENT);
  assert.equal(sent.subject, SUBJECT);
  assert.equal(sent.text, BODY_TEXT);
  assert.equal(sent.html, BODY_HTML);
  assert.equal(sent.from, 'noreply@example.test');
  assert.equal(sent.attachments[0].filename, ATTACHMENT_NAME);
  assert.deepEqual(logLines, []);
});

test('send failure: provider error text, address, subject, content and credentials are never logged', async () => {
  configureStubSmtp();
  sendBehaviour = async () => {
    throw Object.assign(new Error(PROVIDER_ERROR_TEXT), { code: 'EENVELOPE', responseCode: 550, response: PROVIDER_ERROR_TEXT, command: 'RCPT TO' });
  };
  const result = await sendMail(message());
  assert.deepEqual(result, { sent: false, reason: 'send_failed' });
  assert.deepEqual(logLines, [{ level: 'error', line: '[mailer] send failed. provider=smtp action=send reason=send_failed code=EENVELOPE status=550' }]);
  assertNoSensitiveContent();
});

test('send failure: an unsafe error code or non-numeric response code is dropped, not logged', async () => {
  configureStubSmtp();
  sendBehaviour = async () => {
    throw Object.assign(new Error(PROVIDER_ERROR_TEXT), { code: `${RECIPIENT} EAUTH`, responseCode: '535 auth failed' });
  };
  const result = await sendMail(message());
  assert.deepEqual(result, { sent: false, reason: 'send_failed' });
  assert.deepEqual(logLines, [{ level: 'error', line: '[mailer] send failed. provider=smtp action=send reason=send_failed' }]);
  assertNoSensitiveContent();
});

test('send failure: a thrown non-Error value is handled without leaking it', async () => {
  configureStubSmtp();
  sendBehaviour = async () => { throw PROVIDER_ERROR_TEXT; }; // eslint-disable-line no-throw-literal
  const result = await sendMail(message());
  assert.deepEqual(result, { sent: false, reason: 'send_failed' });
  assert.equal(logLines.length, 1);
  assertNoSensitiveContent();
});

test('MAIL_PROVIDER=smtp takes the same private path as unset', async () => {
  clearSmtp();
  env.mailProvider = 'smtp';
  const result = await sendMail(message());
  assert.deepEqual(result, { sent: false, reason: 'smtp_not_configured' });
  assertNoSensitiveContent();
});
